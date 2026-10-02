import { GrowthApplicationError } from '@answer-mystery/domain/growth';
import type { NextRequest } from 'next/server';
import { growthJson } from '../../../_server/growth-http';
import {
  GUEST_SESSION_COOKIE,
  MOCK_AUTH_SESSION_COOKIE,
  requireCanonicalRequestHost,
  WEB_AUTH_SESSION_COOKIE,
} from '../../../_server/http';
import { resolveBrowserPrincipal, routeErrorResponse } from '../../../_server/route-support';
import { getServerRuntime } from '../../../_server/runtime';
export async function GET(request: NextRequest) {
  try {
    const runtime = getServerRuntime();
    requireCanonicalRequestHost(request, runtime.config);
    const principal = await resolveBrowserPrincipal(request, runtime);
    if (principal)
      return growthJson({
        state: 'AUTHENTICATED',
        localAuthAvailable: runtime.webCredentialAuth !== null || runtime.mockAuth !== null,
        credentialAuthAvailable: runtime.webCredentialAuth !== null || runtime.mockAuth !== null,
        credentialAuthKind:
          principal.provider === 'web_credentials' ? 'web' : ('local_review' as const),
        account:
          principal.provider === 'web_credentials'
            ? await runtime.webCredentialAuth?.account(principal)
            : await runtime.mockAuth?.account(principal),
      });
    if (
      request.cookies.has(WEB_AUTH_SESSION_COOKIE) ||
      request.cookies.has(MOCK_AUTH_SESSION_COOKIE)
    )
      throw new GrowthApplicationError('AUTH_REQUIRED');
    const guest = request.cookies.get(GUEST_SESSION_COOKIE)?.value;
    if (guest) await runtime.guestSessions.resolve(guest);
    return growthJson({
      state: guest ? 'GUEST' : 'EMPTY',
      localAuthAvailable: runtime.webCredentialAuth !== null || runtime.mockAuth !== null,
      credentialAuthAvailable: runtime.webCredentialAuth !== null || runtime.mockAuth !== null,
      credentialAuthKind: runtime.webCredentialAuth
        ? ('web' as const)
        : runtime.mockAuth
          ? ('local_review' as const)
          : null,
    });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
