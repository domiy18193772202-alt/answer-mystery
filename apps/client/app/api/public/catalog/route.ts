import { NextResponse } from 'next/server';
import { StudioRepositoryError } from '@answer-mystery/domain/studio-authoring';
import { getServerRuntime } from '../../../_server/runtime';
import { assertPublicEntryRequest } from '../../../_server/public-entry';
import { HttpBoundaryError } from '../../../_server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function catalogJson(body: unknown, init?: ResponseInit): NextResponse {
  const response = NextResponse.json(body, init);
  response.headers.set('Cache-Control', 'no-store, max-age=0');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  return response;
}

export async function GET(request: Request) {
  try {
    const state = getServerRuntime();
    assertPublicEntryRequest(request.headers, state.config);
    if ([...new URL(request.url).searchParams].length > 0) {
      return catalogJson({ ok: false, error: 'unexpected_query_parameter' }, { status: 400 });
    }
    const published = state.published;
    if (!published) {
      return catalogJson({ ok: false, error: 'published_content_unavailable' }, { status: 503 });
    }
    return catalogJson({ ok: true, catalog: await published.catalog() });
  } catch (error) {
    if (error instanceof HttpBoundaryError)
      return catalogJson({ ok: false, error: error.code }, { status: error.status });
    if (error instanceof StudioRepositoryError) {
      return catalogJson({ ok: false, error: 'published_content_unavailable' }, { status: 503 });
    }
    console.error('Published catalog route failed');
    return catalogJson({ ok: false, error: 'server_error' }, { status: 500 });
  }
}
