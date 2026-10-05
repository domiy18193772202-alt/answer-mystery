import { studioMockLoginSchema } from '@answer-mystery/schemas';
import {
  assertExactOrigin,
  assertStudioRequest,
  parseStrictJson,
  privateJson,
  safeRouteError,
  STUDIO_SESSION_COOKIE,
} from '../../../_server/http';
import { getStudioRuntime } from '../../../_server/runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    assertStudioRequest(request);
    const token = request.headers
      .get('cookie')
      ?.match(new RegExp(`(?:^|; )${STUDIO_SESSION_COOKIE}=([^;]+)`))?.[1];
    const actor = await getStudioRuntime().auth.authenticate(
      token ? decodeURIComponent(token) : undefined,
    );
    return privateJson({ ok: true, actor });
  } catch (error) {
    return safeRouteError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    assertExactOrigin(request);
    const token = request.headers
      .get('cookie')
      ?.match(new RegExp(`(?:^|; )${STUDIO_SESSION_COOKIE}=([^;]+)`))?.[1];
    const state = getStudioRuntime();
    await state.auth.revokeSession(token ? decodeURIComponent(token) : undefined);
    const response = privateJson({ ok: true });
    response.headers.set(
      'set-cookie',
      `${STUDIO_SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${state.config.environment === 'production' && state.config.appOrigin.startsWith('https:') ? '; Secure' : ''}`,
    );
    return response;
  } catch (error) {
    return safeRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    assertExactOrigin(request);
    await parseStrictJson(request, studioMockLoginSchema);
    const session = await getStudioRuntime().auth.createDevelopmentSession();
    const response = privateJson({ ok: true, actor: session.actor });
    response.headers.append(
      'set-cookie',
      `${STUDIO_SESSION_COOKIE}=${encodeURIComponent(session.token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800${getStudioRuntime().config.environment === 'production' ? '; Secure' : ''}`,
    );
    return response;
  } catch (error) {
    return safeRouteError(error);
  }
}
