import type { NextRequest } from 'next/server';
import { GrowthApplicationError } from '@answer-mystery/domain/growth';
import { genderPreferenceSchema } from '@answer-mystery/schemas';
import { attemptRecordDto, readOwnedAttempt } from '../../../../_server/attempt-record';
import { HttpBoundaryError, parseExactJsonObject } from '../../../../_server/http';
import { routeErrorResponse } from '../../../../_server/route-support';
import {
  miniappAttemptOwner,
  miniappJson,
  requireMiniappClient,
  resolveMiniappAuthority,
} from '../../_server';

export async function POST(request: NextRequest) {
  try {
    requireMiniappClient(request);
    const body = await parseExactJsonObject(request, ['retake', 'testSlug', 'genderPreference']);
    const preference = genderPreferenceSchema.safeParse(body.genderPreference ?? 'unrestricted');
    if (!preference.success || (body.retake !== undefined && typeof body.retake !== 'boolean')) {
      throw new HttpBoundaryError(400, 'invalid_body');
    }
    if (
      typeof body.testSlug !== 'string' ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(body.testSlug) ||
      body.testSlug.length > 128
    ) {
      throw new HttpBoundaryError(400, 'invalid_body');
    }
    const authority = await resolveMiniappAuthority(request);
    const { runtime } = authority;
    await runtime.rateLimiter.consume('attempt_start', authority.rateSubject);
    if (runtime.growth && runtime.published) {
      const current = body.retake
        ? null
        : await runtime.attempts.findCurrentAttempt({
            principal: authority.principal,
            testSlug: body.testSlug,
          });
      if (!current) {
        const published = await runtime.published.find(body.testSlug);
        if (published) {
          const access = await runtime.growth.access.resolve(
            authority.owner,
            'TEST_ACCESS',
            published.testVersion.snapshot.test.id,
          );
          if (!access.allowed) throw new GrowthApplicationError('ENTITLEMENT_REQUIRED');
        }
      }
    }
    const attempt = body.retake
      ? await runtime.attempts.startAttempt({
          genderPreference: 'unrestricted',
          principal: authority.principal,
          testSlug: body.testSlug,
        })
      : await runtime.attempts.startOrResumeAttempt({
          genderPreference: 'unrestricted',
          principal: authority.principal,
          testSlug: body.testSlug,
        });
    const record = await readOwnedAttempt(runtime, miniappAttemptOwner(authority), attempt.id);
    if (!record) throw new Error('Started miniapp attempt was not readable');
    await runtime.growth?.lifecycle.recordAttempt(authority.owner, attempt.id);
    return miniappJson({ attempt: attemptRecordDto(record) });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
