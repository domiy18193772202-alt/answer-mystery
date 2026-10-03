import { assertStudioRequest } from '../../../_server/http';
import { adminGovernanceCommandSchema } from '@answer-mystery/application';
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
function tokenFrom(request: Request) {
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
    state.auth.requirePermission(actor, 'ADMIN', 'READ');
    state.auth.requirePermission(actor, 'ROLE', 'READ');
    return privateJson({ ok: true, ...(await state.governance.list(actor)) });
  } catch (error) {
    return safeRouteError(error);
  }
}
export async function POST(request: Request) {
  try {
    assertExactOrigin(request);
    const state = getStudioRuntime();
    const actor = await state.auth.authenticate(tokenFrom(request));
    const command = await parseStrictJson(request, adminGovernanceCommandSchema);
    state.auth.requirePermission(
      actor,
      'ADMIN',
      command.action === 'create' ? 'CREATE' : command.action === 'disable' ? 'DISABLE' : 'ASSIGN',
    );
    return privateJson({ ok: true, admin: await state.governance.execute(actor, command) });
  } catch (error) {
    return safeRouteError(error);
  }
}
