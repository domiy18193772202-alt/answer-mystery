import { NextResponse } from 'next/server';
import { StudioRepositoryError } from '@answer-mystery/domain/studio-authoring';
import { getServerRuntime } from '../../../_server/runtime';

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
    if ([...new URL(request.url).searchParams].length > 0) {
      return catalogJson({ ok: false, error: 'unexpected_query_parameter' }, { status: 400 });
    }
    const published = getServerRuntime().published;
    if (!published) {
      return catalogJson({ ok: false, error: 'published_content_unavailable' }, { status: 503 });
    }
    return catalogJson({ ok: true, catalog: await published.catalog() });
  } catch (error) {
    if (error instanceof StudioRepositoryError) {
      return catalogJson({ ok: false, error: 'published_content_unavailable' }, { status: 503 });
    }
    console.error('Published catalog route failed', error);
    return catalogJson({ ok: false, error: 'server_error' }, { status: 500 });
  }
}
