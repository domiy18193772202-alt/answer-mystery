import { type NextRequest } from 'next/server';
import { genderPreferenceSchema } from '@answer-mystery/schemas';
import { GrowthApplicationError } from '@answer-mystery/domain/growth';
import { attemptRecordDto, readOwnedAttempt } from '../../../_server/attempt-record';
import {
  HttpBoundaryError,
  parseExactJsonObject,
  requireSameOriginJsonMutation,
} from '../../../_server/http';
import {
  jsonNoStore,
  resolveAttemptAuthority,
  routeErrorResponse,
} from '../../../_server/route-support';
import { getServerRuntime } from '../../../_server/runtime';

export async function POST(request: NextRequest) {
  const runtime = getServerRuntime();
  try {
    requireSameOriginJsonMutation(request, runtime.config);
    const body = await parseExactJsonObject(request, ['retake', 'testSlug', 'genderPreference']);
    const preference = genderPreferenceSchema.safeParse(body.genderPreference ?? 'unrestricted');
    if (!preference.success) throw new HttpBoundaryError(400, 'invalid_body');
    const resultPreference = 'unrestricted' as const;
    if (body.retake !== undefined && typeof body.retake !== 'boolean') {
      throw new HttpBoundaryError(400, 'invalid_body');
    }
    if (
      body.testSlug !== undefined &&
      (typeof body.testSlug !== 'string' ||
        !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(body.testSlug) ||
        body.testSlug.length > 128)
    ) {
      throw new HttpBoundaryError(400, 'invalid_body');
    }
    const authority = await resolveAttemptAuthority(request, runtime);
    if (runtime.growth && runtime.published) {
      const current = body.retake
        ? null
        : await runtime.attempts.findCurrentAttempt({
            principal: authority.principal,
            testSlug: body.testSlug as string | undefined,
          });
      if (!current) {
        const published = await runtime.published.find(
          (body.testSlug as string | undefined) ?? 'three-kingdoms',
        );
        if (published) {
          const access = await runtime.growth.access.resolve(
            {
              kind: authority.owner.kind === 'guest' ? 'anonymous' : 'user',
              id: authority.owner.id,
            },
            'TEST_ACCESS',
            published.testVersion.snapshot.test.id,
          );
          if (!access.allowed) throw new GrowthApplicationError('ENTITLEMENT_REQUIRED');
        }
      }
    }
    const attempt = body.retake
      ? await runtime.attempts.startAttempt({
          genderPreference: resultPreference,
          principal: authority.principal,
          testSlug: body.testSlug,
        })
      : await runtime.attempts.startOrResumeAttempt({
          genderPreference: resultPreference,
          principal: authority.principal,
          testSlug: body.testSlug,
        });
    const record = await readOwnedAttempt(runtime, authority.owner, attempt.id);
    if (!record) throw new Error('Started attempt was not readable');
    await runtime.growth?.lifecycle.recordAttempt(
      { kind: authority.owner.kind === 'guest' ? 'anonymous' : 'user', id: authority.owner.id },
      attempt.id,
    );
    return jsonNoStore({ attempt: attemptRecordDto(record) });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
