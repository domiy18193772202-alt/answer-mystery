import { type NextRequest } from 'next/server';
import { attemptRecordDto, readCurrentAttempt } from '../../../_server/attempt-record';
import { GUEST_SESSION_COOKIE } from '../../../_server/http';
import {
  jsonNoStore,
  resolveMockPrincipal,
  routeErrorResponse,
} from '../../../_server/route-support';
import { getServerRuntime } from '../../../_server/runtime';

export async function GET(request: NextRequest) {
  const runtime = getServerRuntime();
  try {
    const principal = await resolveMockPrincipal(request, runtime);
    const rawGuestToken = request.cookies.get(GUEST_SESSION_COOKIE)?.value;
    if (rawGuestToken) {
      const guest = await runtime.guestSessions.resolve(rawGuestToken);
      const guestRecord = await readCurrentAttempt(runtime, {
        kind: 'guest',
        id: guest.anonymousIdentity.id,
      });
      if (guestRecord) return jsonNoStore({ attempt: attemptRecordDto(guestRecord) });
    }

    if (principal) {
      const userRecord = await readCurrentAttempt(runtime, { kind: 'user', id: principal.userId });
      if (userRecord) return jsonNoStore({ attempt: attemptRecordDto(userRecord) });
    }

    return jsonNoStore({ attempt: null });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
