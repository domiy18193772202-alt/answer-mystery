import { type NextRequest } from 'next/server';
import { attemptRecordDto, readCurrentAttempt } from '../../../_server/attempt-record';
import { GUEST_SESSION_COOKIE } from '../../../_server/http';
import {
  jsonNoStore,
  resolveBrowserPrincipal,
  routeErrorResponse,
} from '../../../_server/route-support';
import { getServerRuntime } from '../../../_server/runtime';
import type { RuntimeAttemptRecord } from '../../../_server/attempt-record';
import { assertPublicEntryRequest } from '../../../_server/public-entry';

export async function GET(request: NextRequest) {
  const runtime = getServerRuntime();
  try {
    assertPublicEntryRequest(request.headers, runtime.config);
    const unexpected = [...request.nextUrl.searchParams.keys()].filter(
      (key) => !['testSlug', 'definitionVersion'].includes(key),
    );
    if (unexpected.length > 0) return jsonNoStore({ error: 'invalid_query' }, { status: 400 });
    const testSlug = request.nextUrl.searchParams.get('testSlug') ?? 'three-kingdoms';
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(testSlug) || testSlug.length > 128) {
      return jsonNoStore({ error: 'invalid_query' }, { status: 400 });
    }
    const versionText = request.nextUrl.searchParams.get('definitionVersion');
    const version = versionText === null ? null : Number(versionText);
    if (version !== null && (!Number.isSafeInteger(version) || version < 1))
      return jsonNoStore({ error: 'invalid_query' }, { status: 400 });
    async function responseFor(record: RuntimeAttemptRecord | null) {
      if (version === null)
        return jsonNoStore({ attempt: record ? attemptRecordDto(record) : null });
      if (!record || !runtime.published || record.definition.publicationVersion !== version)
        return jsonNoStore({ error: 'published_test_not_found' }, { status: 404 });
      const definition = await runtime.published.findByBinding({
        testId: record.attempt.testId,
        testVersionId: record.definition.testVersionId,
        modelVersionId: record.definition.modelVersionId,
        resultTemplateVersionId: record.definition.resultTemplateVersionId,
      });
      if (!definition || definition.publication.versionNumber !== version)
        return jsonNoStore({ error: 'published_test_not_found' }, { status: 404 });
      return jsonNoStore({
        ok: true,
        definition: {
          publication: definition.publication,
          testVersion: definition.testVersion,
          modelVersion: definition.modelVersion,
          resultTemplateVersion: definition.resultTemplateVersion,
        },
      });
    }
    const principal = await resolveBrowserPrincipal(request, runtime);
    const rawGuestToken = request.cookies.get(GUEST_SESSION_COOKIE)?.value;
    if (rawGuestToken) {
      const guest = await runtime.guestSessions.resolve(rawGuestToken);
      const guestRecord = await readCurrentAttempt(
        runtime,
        {
          kind: 'guest',
          id: guest.anonymousIdentity.id,
        },
        testSlug,
      );
      if (guestRecord) return responseFor(guestRecord);
    }

    if (principal) {
      const userRecord = await readCurrentAttempt(
        runtime,
        { kind: 'user', id: principal.userId },
        testSlug,
      );
      if (userRecord) return responseFor(userRecord);
    }

    return responseFor(null);
  } catch (error) {
    return routeErrorResponse(error);
  }
}
