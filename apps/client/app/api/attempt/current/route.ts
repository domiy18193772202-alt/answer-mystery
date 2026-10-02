import { type NextRequest } from 'next/server';
import { attemptRecordDto, readCurrentAttempt } from '../../../_server/attempt-record';
import { GUEST_SESSION_COOKIE } from '../../../_server/http';
import {
  jsonNoStore,
  resolveBrowserPrincipal,
  routeErrorResponse,
} from '../../../_server/route-support';
import { getServerRuntime } from '../../../_server/runtime';

export async function GET(request: NextRequest) {
  const runtime = getServerRuntime();
  try {
    const unexpected = [...request.nextUrl.searchParams.keys()].filter((key) => key !== 'testSlug');
    if (unexpected.length > 0) return jsonNoStore({ error: 'invalid_query' }, { status: 400 });
    const testSlug = request.nextUrl.searchParams.get('testSlug') ?? 'three-kingdoms';
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(testSlug) || testSlug.length > 128) {
      return jsonNoStore({ error: 'invalid_query' }, { status: 400 });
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
      if (guestRecord) return jsonNoStore({ attempt: attemptRecordDto(guestRecord) });
    }

    if (principal) {
      const userRecord = await readCurrentAttempt(
        runtime,
        { kind: 'user', id: principal.userId },
        testSlug,
      );
      if (userRecord) return jsonNoStore({ attempt: attemptRecordDto(userRecord) });
    }

    return jsonNoStore({ attempt: null });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
