import { NextResponse } from 'next/server';
import { StudioRepositoryError } from '@answer-mystery/domain/studio-authoring';
import { getServerRuntime } from '../../../../_server/runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function publicJson(body: unknown, init?: ResponseInit, immutable = false): NextResponse {
  const response = NextResponse.json(body, init);
  response.headers.set(
    'Cache-Control',
    immutable ? 'public, max-age=31536000, immutable' : 'no-store, max-age=0',
  );
  response.headers.set('X-Content-Type-Options', 'nosniff');
  return response;
}

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  try {
    const url = new URL(request.url);
    if (url.searchParams.has('draft')) {
      return publicJson({ ok: false, error: 'draft_access_denied' }, { status: 403 });
    }
    const versionText = url.searchParams.get('version');
    const version = versionText === null ? undefined : Number(versionText);
    if (versionText !== null && (!Number.isInteger(version) || version! <= 0)) {
      return publicJson({ ok: false, error: 'invalid_version' }, { status: 400 });
    }
    const published = getServerRuntime().published;
    if (!published) {
      return publicJson({ ok: false, error: 'published_content_unavailable' }, { status: 503 });
    }
    const { slug } = await context.params;
    const definition = await published.find(slug, version);
    if (!definition) {
      return publicJson({ ok: false, error: 'published_test_not_found' }, { status: 404 });
    }
    return publicJson(
      {
        ok: true,
        definition: {
          publication: definition.publication,
          testVersion: definition.testVersion,
          modelVersion: definition.modelVersion,
          resultTemplateVersion: definition.resultTemplateVersion,
        },
      },
      undefined,
      version !== undefined,
    );
  } catch (error) {
    if (error instanceof StudioRepositoryError) {
      return publicJson({ ok: false, error: 'published_content_unavailable' }, { status: 503 });
    }
    console.error('Published content route failed', error);
    return publicJson({ ok: false, error: 'server_error' }, { status: 500 });
  }
}
