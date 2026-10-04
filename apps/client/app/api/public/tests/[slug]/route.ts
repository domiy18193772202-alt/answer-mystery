import { NextResponse } from 'next/server';
import { StudioRepositoryError } from '@answer-mystery/domain/studio-authoring';
import { getServerRuntime } from '../../../../_server/runtime';
import { assertPublicEntryRequest } from '../../../../_server/public-entry';
import { HttpBoundaryError } from '../../../../_server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function publicJson(body: unknown, init?: ResponseInit): NextResponse {
  const response = NextResponse.json(body, init);
  response.headers.set('Cache-Control', 'no-store, max-age=0');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  return response;
}

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  try {
    const state = getServerRuntime();
    assertPublicEntryRequest(request.headers, state.config);
    const url = new URL(request.url);
    if (url.searchParams.has('draft')) {
      return publicJson({ ok: false, error: 'draft_access_denied' }, { status: 403 });
    }
    if ([...url.searchParams.keys()].some((key) => key !== 'version'))
      return publicJson({ ok: false, error: 'invalid_query' }, { status: 400 });
    const versionText = url.searchParams.get('version');
    const version = versionText === null ? undefined : Number(versionText);
    if (versionText !== null && (!Number.isInteger(version) || version! <= 0)) {
      return publicJson({ ok: false, error: 'invalid_version' }, { status: 400 });
    }
    const published = state.published;
    if (!published) {
      return publicJson({ ok: false, error: 'published_content_unavailable' }, { status: 503 });
    }
    const { slug } = await context.params;
    const definition = await published.find(slug);
    if (
      !definition ||
      (version !== undefined && version !== definition.publication.versionNumber)
    ) {
      return publicJson({ ok: false, error: 'published_test_not_found' }, { status: 404 });
    }
    return publicJson({
      ok: true,
      definition: {
        publication: definition.publication,
        testVersion: definition.testVersion,
        modelVersion: definition.modelVersion,
        resultTemplateVersion: definition.resultTemplateVersion,
      },
    });
  } catch (error) {
    if (error instanceof HttpBoundaryError)
      return publicJson({ ok: false, error: error.code }, { status: error.status });
    if (error instanceof StudioRepositoryError) {
      return publicJson({ ok: false, error: 'published_content_unavailable' }, { status: 503 });
    }
    console.error('Published content route failed');
    return publicJson({ ok: false, error: 'server_error' }, { status: 500 });
  }
}
