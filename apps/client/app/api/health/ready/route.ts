import { jsonNoStore } from '../../../_server/route-support';
import { getServerRuntime } from '../../../_server/runtime';

export async function GET() {
  const runtime = getServerRuntime();
  const readiness = await runtime.readiness();
  return jsonNoStore(
    {
      status: readiness.ready ? 'ready' : 'not_ready',
      environment: runtime.config.answerMysteryEnvironment,
      checks: readiness.checks,
    },
    { status: readiness.ready ? 200 : 503 },
  );
}
