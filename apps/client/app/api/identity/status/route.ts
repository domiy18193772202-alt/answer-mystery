import { GrowthApplicationError } from '@answer-mystery/domain/growth';
import type { NextRequest } from 'next/server';
import { growthJson } from '../../../_server/growth-http';
import { GUEST_SESSION_COOKIE, MOCK_AUTH_SESSION_COOKIE } from '../../../_server/http';
import { resolveMockPrincipal, routeErrorResponse } from '../../../_server/route-support';
import { getServerRuntime } from '../../../_server/runtime';
export async function GET(request: NextRequest) {
  try {
    const runtime = getServerRuntime();
    const principal = await resolveMockPrincipal(request, runtime);
    if (principal)
      return growthJson({
        state: 'AUTHENTICATED',
        localAuthAvailable: runtime.mockAuth !== null,
        account: await runtime.mockAuth?.account(principal),
      });
    if (request.cookies.has(MOCK_AUTH_SESSION_COOKIE))
      throw new GrowthApplicationError('AUTH_REQUIRED');
    const guest = request.cookies.get(GUEST_SESSION_COOKIE)?.value;
    if (guest) await runtime.guestSessions.resolve(guest);
    return growthJson({
      state: guest ? 'GUEST' : 'EMPTY',
      localAuthAvailable: runtime.mockAuth !== null,
    });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
