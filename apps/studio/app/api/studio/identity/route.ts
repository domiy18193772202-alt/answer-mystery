import { randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { StudioApplicationError } from '@answer-mystery/application';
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
const NONCE_COOKIE = 'answer_mystery_studio_login_nonce';
const operationSchema = z.enum(['LOGIN', 'BOOTSTRAP_OWNER']).default('LOGIN');
export async function GET(request: Request) {
  try {
    assertStudioRequest(request);
    const config = getStudioRuntime().config;
    return privateJson({
      ok: true,
      mode: config.identity ? 'identity' : config.mockAdminEnabled ? 'local' : 'disabled',
    });
  } catch (error) {
    return safeRouteError(error);
  }
}
export async function POST(request: Request) {
  const requestId = randomUUID();
  const log = (result: string, actor?: { id: string; role: string }) => {
    process.stderr.write(
      JSON.stringify({
        event: 'studio_identity',
        requestId,
        result,
        timestamp: new Date().toISOString(),
        actorId: actor?.id ?? null,
        roleSnapshot: actor?.role ?? null,
      }) + '\n',
    );
  };
  try {
    assertExactOrigin(request);
    const state = getStudioRuntime();
    if (new URL(request.url).searchParams.get('start') === 'true') {
      const { operation } = await parseStrictJson(
        request,
        z.object({ operation: operationSchema }).strict(),
      );
      const config = state.config;
      if (!config.identity)
        throw new StudioApplicationError('AUTH_REQUIRED', '正式管理员身份入口尚未配置。');
      const nonce = randomBytes(32).toString('base64url');
      const redirect = new URL(config.identity.loginUrl);
      redirect.searchParams.set('nonce', nonce);
      redirect.searchParams.set('audience', config.appOrigin);
      redirect.searchParams.set('return_uri', `${config.appOrigin}/login`);
      redirect.searchParams.set('purpose', operation === 'BOOTSTRAP_OWNER' ? 'bootstrap' : 'login');
      const response = privateJson({ ok: true, redirectUrl: redirect.href });
      response.headers.set(
        'set-cookie',
        `${NONCE_COOKIE}=${nonce}; Path=/api/studio/identity; HttpOnly; SameSite=Strict; Max-Age=300${config.environment === 'production' && config.appOrigin.startsWith('https:') ? '; Secure' : ''}`,
      );
      log('CHALLENGE_CREATED');
      return response;
    }
    const nonce = request.headers
      .get('cookie')
      ?.match(new RegExp(`(?:^|; )${NONCE_COOKIE}=([A-Za-z0-9_-]{43})(?:;|$)`))?.[1];
    if (!nonce) throw new StudioApplicationError('AUTH_REQUIRED', '登录请求已过期，请重新登录。');
    const { assertion, operation } = await parseStrictJson(
      request,
      z.object({ assertion: z.string().min(1).max(4096), operation: operationSchema }).strict(),
    );
    const bootstrap = operation === 'BOOTSTRAP_OWNER';
    const session = bootstrap ? null : await state.auth.createIdentitySession(assertion, nonce);
    const actor = bootstrap
      ? await state.auth.createOwnerBootstrap(assertion, nonce)
      : session!.actor;
    const response = privateJson({ ok: true, actor });
    response.headers.append(
      'set-cookie',
      `${NONCE_COOKIE}=; Path=/api/studio/identity; HttpOnly; SameSite=Strict; Max-Age=0${state.config.environment === 'production' && state.config.appOrigin.startsWith('https:') ? '; Secure' : ''}`,
    );
    if (session)
      response.headers.append(
        'set-cookie',
        `${STUDIO_SESSION_COOKIE}=${session.token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800${state.config.environment === 'production' && state.config.appOrigin.startsWith('https:') ? '; Secure' : ''}`,
      );
    log(bootstrap ? 'BOOTSTRAP_SUCCEEDED' : 'LOGIN_SUCCEEDED', actor);
    return response;
  } catch (error) {
    log('REJECTED');
    return safeRouteError(error);
  }
}
