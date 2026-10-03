import { privateJson } from '../../../_server/http';
import { getStudioRuntime } from '../../../_server/runtime';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    return privateJson({
      ok: true,
      studioReady: true,
      supportWorkspaceReady: true,
      ...(await getStudioRuntime().operationsV2.health()),
    });
  } catch {
    return privateJson(
      {
        ok: false,
        studioReady: false,
        supportWorkspaceReady: false,
        code: 'SCHEMA_OR_DATABASE_NOT_READY',
      },
      { status: 503 },
    );
  }
}
