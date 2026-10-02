import { type NextRequest } from 'next/server';
import {
  GUEST_SESSION_COOKIE,
  parseExactJsonObject,
  requestRateSubject,
  requireSameOriginJsonMutation,
} from '../../../_server/http';
import {
  clearGuestCookie,
  isGuestSessionError,
  jsonNoStore,
  routeErrorResponse,
  setProtectedCookie,
} from '../../../_server/route-support';
import { getServerRuntime } from '../../../_server/runtime';

export async function POST(request: NextRequest) {
  const runtime = getServerRuntime();
  try {
    requireSameOriginJsonMutation(request, runtime.config);
    await parseExactJsonObject(request, []);
    const currentToken = request.cookies.get(GUEST_SESSION_COOKIE)?.value;
    if (currentToken) {
      try {
        await runtime.guestSessions.resolve(currentToken);
        return jsonNoStore({ session: 'ready' });
      } catch (error) {
        if (!isGuestSessionError(error)) {
          throw error;
        }
        const response = routeErrorResponse(error);
        clearGuestCookie(response, request, runtime);
        return response;
      }
    }

    await runtime.rateLimiter.consume(
      'guest_session_issuance',
      requestRateSubject(request, runtime.config),
    );
    const issued = await runtime.guestSessions.issue();
    const response = jsonNoStore({ session: 'created' }, { status: 201 });
    setProtectedCookie(
      response,
      request,
      runtime,
      GUEST_SESSION_COOKIE,
      issued.rawToken,
      30 * 24 * 60 * 60,
    );
    return response;
  } catch (error) {
    return routeErrorResponse(error);
  }
}
