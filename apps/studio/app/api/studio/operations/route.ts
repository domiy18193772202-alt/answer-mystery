import { assertStudioRequest } from '../../../_server/http';
import { GROWTH_ERROR_CODES } from '@answer-mystery/domain/growth';
import { operationsCommandSchema } from '@answer-mystery/schemas';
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
function tokenFrom(request: Request): string | undefined {
  const value = request.headers
    .get('cookie')
    ?.match(new RegExp(`(?:^|; )${STUDIO_SESSION_COOKIE}=([^;]+)`))?.[1];
  return value ? decodeURIComponent(value) : undefined;
}
function operationsError(error: unknown) {
  if (
    error instanceof Error &&
    error.name === 'GrowthApplicationError' &&
    'code' in error &&
    GROWTH_ERROR_CODES.some((code) => code === error.code)
  ) {
    const code = String(error.code);
    return privateJson(
      {
        error: {
          code,
          message:
            code === 'FORBIDDEN'
              ? '当前角色无运营权限。'
              : code === 'IDEMPOTENCY_CONFLICT'
                ? '数据已更新，请重新载入后确认。'
                : '操作未完成，请检查输入后重试。',
        },
      },
      {
        status:
          code === 'FORBIDDEN'
            ? 403
            : code === 'IDEMPOTENCY_CONFLICT'
              ? 409
              : code === 'VALIDATION'
                ? 422
                : 503,
      },
    );
  }
  return safeRouteError(error);
}
export async function GET(request: Request) {
  try {
    assertStudioRequest(request);
    const state = getStudioRuntime();
    const actor = await state.auth.authenticate(tokenFrom(request));
    state.auth.requirePermission(actor, 'GROWTH', 'READ');
    return privateJson({
      ...(await state.growth.snapshot(actor)),
      environment: state.config.environment,
    });
  } catch (error) {
    return operationsError(error);
  }
}
export async function POST(request: Request) {
  try {
    assertExactOrigin(request);
    const state = getStudioRuntime();
    const actor = await state.auth.authenticate(tokenFrom(request));
    const command = await parseStrictJson(request, operationsCommandSchema);
    state.auth.requirePermission(
      actor,
      command.action === 'saveRewardRule' ? 'GROWTH' : 'PRODUCT',
      'UPDATE',
    );
    return privateJson(await state.growth.execute(actor, command));
  } catch (error) {
    return operationsError(error);
  }
}
