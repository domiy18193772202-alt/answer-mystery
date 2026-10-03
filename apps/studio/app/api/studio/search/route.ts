import { hasPermission } from '@answer-mystery/domain/studio-authoring';
import { privateJson, safeRouteError, assertStudioRequest } from '../../../_server/http';
import { studioToken } from '../../../_server/operations-v2';
import { getStudioRuntime } from '../../../_server/runtime';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  try {
    assertStudioRequest(request);
    const backend = getStudioRuntime();
    const actor = await backend.auth.authenticate(studioToken(request));
    const q = (new URL(request.url).searchParams.get('q') ?? '').trim();
    const results = await backend.operationsV2.search(actor, q);
    if (q && hasPermission(actor, 'PUBLICATION', 'READ')) {
      const snapshot = await backend.authoring.snapshot();
      for (const p of snapshot.publications)
        if (p.id.toLowerCase().includes(q.toLowerCase()) || String(p.versionNumber) === q)
          results.push({
            category: '发布版本',
            label: '版本 ' + p.versionNumber,
            number: p.id,
            href:
              '/publications?testId=' +
              encodeURIComponent(p.testId) +
              '&version=' +
              encodeURIComponent(p.id),
            previewOnly: false,
          });
    }
    return privateJson({ ok: true, results });
  } catch (error) {
    return safeRouteError(error);
  }
}
