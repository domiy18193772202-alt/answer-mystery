import { assertStudioRequest } from '../../../_server/http';
import { privateJson, safeRouteError, STUDIO_SESSION_COOKIE } from '../../../_server/http';
import { getStudioRuntime } from '../../../_server/runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function tokenFrom(request: Request): string | undefined {
  const value = request.headers
    .get('cookie')
    ?.match(new RegExp(`(?:^|; )${STUDIO_SESSION_COOKIE}=([^;]+)`))?.[1];
  return value ? decodeURIComponent(value) : undefined;
}

export async function GET(request: Request) {
  try {
    assertStudioRequest(request);
    const state = getStudioRuntime();
    const actor = await state.auth.authenticate(tokenFrom(request));
    state.auth.requirePermission(actor, 'USER', 'READ', 'SUPPORT');
    const params = new URL(request.url).searchParams;
    const allowed = new Set(['query', 'status', 'limit', 'offset']);
    if ([...params.keys()].some((key) => !allowed.has(key))) {
      return privateJson(
        { ok: false, code: 'VALIDATION_FAILED', message: '用户筛选条件不正确。' },
        { status: 422 },
      );
    }
    const limit = params.has('limit') ? Number(params.get('limit')) : undefined;
    const offset = params.has('offset') ? Number(params.get('offset')) : undefined;
    const status = params.get('status') ?? undefined;
    if (status && !['ALL', 'GUEST', 'REGISTERED'].includes(status)) {
      return privateJson(
        { ok: false, code: 'VALIDATION_FAILED', message: '用户状态筛选不正确。' },
        { status: 422 },
      );
    }
    const result = await state.users.list(actor, {
      query: params.get('query') ?? undefined,
      status:
        status === 'ALL' || status === 'GUEST' || status === 'REGISTERED' ? status : undefined,
      limit,
      offset,
    });
    return privateJson({ ok: true, ...result });
  } catch (error) {
    return safeRouteError(error);
  }
}
