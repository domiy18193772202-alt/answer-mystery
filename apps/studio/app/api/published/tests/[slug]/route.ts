import {
  publicJson,
  privateJson,
  assertStudioRequest,
  STUDIO_SESSION_COOKIE,
  safeRouteError,
} from '../../../../_server/http';
import { getStudioRuntime } from '../../../../_server/runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  try {
    assertStudioRequest(request);
    const state = getStudioRuntime();
    if (state.config.environment === 'production') {
      const token = request.headers
        .get('cookie')
        ?.match(new RegExp(`(?:^|; )${STUDIO_SESSION_COOKIE}=([^;]+)`))?.[1];
      const actor = await state.auth.authenticate(token ? decodeURIComponent(token) : undefined);
      state.auth.requirePermission(actor, 'TEST', 'READ');
    }
    const { slug } = await context.params;
    const versionText = new URL(request.url).searchParams.get('version');
    const version = versionText === null ? undefined : Number(versionText);
    if (versionText !== null && (!Number.isInteger(version) || version! <= 0)) {
      return publicJson(
        { ok: false, code: 'VALIDATION_FAILED', message: '版本号无效。' },
        { status: 400 },
      );
    }
    const definition = await getStudioRuntime().published.find(slug, version);
    if (!definition)
      return publicJson(
        { ok: false, code: 'NOT_FOUND', message: '找不到已发布测试。' },
        { status: 404 },
      );
    const publicDefinition = {
      publication: definition.publication,
      testVersion: definition.testVersion,
      modelVersion: definition.modelVersion,
      resultTemplateVersion: definition.resultTemplateVersion,
    };
    if (state.config.environment === 'production')
      return privateJson({ ok: true, definition: publicDefinition });
    return publicJson(
      { ok: true, definition: publicDefinition },
      version === undefined
        ? undefined
        : { headers: { 'cache-control': 'public, max-age=31536000, immutable' } },
    );
  } catch (error) {
    return safeRouteError(error);
  }
}
