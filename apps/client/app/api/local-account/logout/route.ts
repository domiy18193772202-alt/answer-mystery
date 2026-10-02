import { type NextRequest } from 'next/server';
import {
  HttpBoundaryError,
  MOCK_AUTH_SESSION_COOKIE,
  parseExactJsonObject,
  requireSameOriginJsonMutation,
} from '../../../_server/http';
import {
  clearMockAuthCookie,
  jsonNoStore,
  routeErrorResponse,
} from '../../../_server/route-support';
import { getServerRuntime } from '../../../_server/runtime';

export async function POST(request: NextRequest) {
  const runtime = getServerRuntime();
  try {
    requireSameOriginJsonMutation(request, runtime.config);
    await parseExactJsonObject(request, []);
    if (!runtime.mockAuth) throw new HttpBoundaryError(404, 'local_account_unavailable');
    await runtime.mockAuth.revoke(request.cookies.get(MOCK_AUTH_SESSION_COOKIE)?.value);
    const response = jsonNoStore({ authenticated: false });
    clearMockAuthCookie(response, request, runtime);
    return response;
  } catch (error) {
    return routeErrorResponse(error);
  }
}
