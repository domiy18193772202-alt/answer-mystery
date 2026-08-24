import { z } from 'zod';
import { STUDIO_SESSION_COOKIE, privateJson, safeRouteError } from '../../../_server/http';
import { getStudioRuntime } from '../../../_server/runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const auditQuerySchema = z
  .object({
    before: z.iso.datetime({ offset: true }).optional(),
    limit: z.coerce.number().int().min(1).max(50).default(50),
  })
  .strict();

function tokenFrom(request: Request): string | undefined {
  const value = request.headers
    .get('cookie')
    ?.match(new RegExp(`(?:^|; )${STUDIO_SESSION_COOKIE}=([^;]+)`))?.[1];
  return value ? decodeURIComponent(value) : undefined;
}

export async function GET(request: Request) {
  try {
    const runtimeState = getStudioRuntime();
    const actor = await runtimeState.auth.authenticate(tokenFrom(request));
    runtimeState.auth.require(actor, 'VIEW_AUDIT');
    const query = auditQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams));
    const rows = await runtimeState.persistence.listAudit(query.before, query.limit);
    return privateJson({
      ok: true,
      rows,
      nextCursor: rows.length === query.limit ? (rows.at(-1)?.createdAt ?? null) : null,
    });
  } catch (error) {
    return safeRouteError(error);
  }
}
