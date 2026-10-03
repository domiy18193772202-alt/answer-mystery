import { assertStudioRequest } from '../../../../../_server/http';
import { privateJson, safeRouteError, STUDIO_SESSION_COOKIE } from '../../../../../_server/http';
import { getStudioRuntime } from '../../../../../_server/runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function tokenFrom(request: Request): string | undefined {
  const value = request.headers
    .get('cookie')
    ?.match(new RegExp(`(?:^|; )${STUDIO_SESSION_COOKIE}=([^;]+)`))?.[1];
  return value ? decodeURIComponent(value) : undefined;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ ownerKind: string; ownerId: string }> },
) {
  try {
    assertStudioRequest(request);
    const state = getStudioRuntime();
    const actor = await state.auth.authenticate(tokenFrom(request));
    state.auth.requirePermission(actor, 'USER', 'READ', 'SUPPORT');
    const { ownerKind, ownerId } = await context.params;
    if (ownerKind !== 'anonymous' && ownerKind !== 'user') {
      return privateJson(
        { ok: false, code: 'VALIDATION_FAILED', message: '用户类型不正确。' },
        { status: 422 },
      );
    }
    return privateJson({ ok: true, detail: await state.users.detail(actor, ownerKind, ownerId) });
  } catch (error) {
    return safeRouteError(error);
  }
}
