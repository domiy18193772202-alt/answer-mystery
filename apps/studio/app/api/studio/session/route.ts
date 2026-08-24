import { studioMockLoginSchema } from '@answer-mystery/schemas';
import {
  assertExactOrigin,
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
