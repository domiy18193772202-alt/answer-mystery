import { type NextRequest } from 'next/server';
import {
  HttpBoundaryError,
  MOCK_AUTH_SESSION_COOKIE,
  parseExactJsonObject,
  requireSameOriginJsonMutation,
} from '../../../_server/http';
import {
  jsonNoStore,
  resolveMockPrincipal,
  routeErrorResponse,
  setProtectedCookie,
} from '../../../_server/route-support';
import { getServerRuntime } from '../../../_server/runtime';

export async function POST(request: NextRequest) {
  const runtime = getServerRuntime();
  try {
    requireSameOriginJsonMutation(request, runtime.config);
    await parseExactJsonObject(request, []);
    if (!runtime.mockAuth) throw new HttpBoundaryError(404, 'mock_auth_unavailable');

    const existing = await resolveMockPrincipal(request, runtime);
    if (existing) return jsonNoStore({ authenticated: true, provider: 'mock' });

    const registration = await runtime.mockAuth.register();
    const response = jsonNoStore(
      { authenticated: true, provider: 'mock', developmentOnly: true },
      { status: 201 },
    );
    setProtectedCookie(
      response,
      request,
      runtime,
      MOCK_AUTH_SESSION_COOKIE,
      registration.rawSessionToken,
      24 * 60 * 60,
    );
    return response;
  } catch (error) {
    return routeErrorResponse(error);
  }
}
