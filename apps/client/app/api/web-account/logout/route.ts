import type { NextRequest } from 'next/server';
import {
  HttpBoundaryError,
  parseExactJsonObject,
  requireSameOriginJsonMutation,
  WEB_AUTH_SESSION_COOKIE,
} from '../../../_server/http';
import {
  clearWebAuthCookie,
  jsonNoStore,
  routeErrorResponse,
} from '../../../_server/route-support';
import { getServerRuntime } from '../../../_server/runtime';

export async function POST(request: NextRequest) {
  const runtime = getServerRuntime();
  try {
    requireSameOriginJsonMutation(request, runtime.config);
    await parseExactJsonObject(request, [], 64);
    if (!runtime.webCredentialAuth) {
      throw new HttpBoundaryError(503, 'web_credential_auth_unavailable');
    }
    await runtime.webCredentialAuth.revoke(request.cookies.get(WEB_AUTH_SESSION_COOKIE)?.value);
    const response = jsonNoStore({ authenticated: false });
    clearWebAuthCookie(response, request, runtime);
    runtime.logger.record('info', 'logout_completed', { channel: 'web' });
    return response;
  } catch (error) {
    return routeErrorResponse(error);
  }
}
