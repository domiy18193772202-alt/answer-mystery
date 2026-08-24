import 'server-only';
import { StudioApplicationError } from '@answer-mystery/application';
import { StudioRepositoryError } from '@answer-mystery/domain/studio-authoring';
import { ZodError, type ZodType } from 'zod';
import { isApplicationJsonContentType } from './content-type';
import { getStudioRuntime } from './runtime';

export const STUDIO_SESSION_COOKIE = 'answer_mystery_studio_session';
const MAX_BODY_BYTES = 128 * 1024;

export function privateJson(value: unknown, init?: ResponseInit): Response {
  const headers = new Headers(init?.headers);
  headers.set('cache-control', 'private, no-store, max-age=0');
  headers.set('content-type', 'application/json; charset=utf-8');
  headers.set('x-content-type-options', 'nosniff');
  return new Response(JSON.stringify(value), { ...init, headers });
}

export function publicJson(value: unknown, init?: ResponseInit): Response {
  const headers = new Headers(init?.headers);
  if (!headers.has('cache-control')) headers.set('cache-control', 'no-store, max-age=0');
  headers.set('content-type', 'application/json; charset=utf-8');
  headers.set('x-content-type-options', 'nosniff');
  return new Response(JSON.stringify(value), { ...init, headers });
}

export function assertExactOrigin(request: Request): void {
  const runtime = getStudioRuntime();
  if (request.headers.get('origin') !== runtime.config.appOrigin) {
    throw new StudioApplicationError('INVALID_ORIGIN', '请求来源校验失败。');
  }
}

export async function parseStrictJson<T>(request: Request, schema: ZodType<T>): Promise<T> {
  if (!isApplicationJsonContentType(request.headers.get('content-type'))) {
    throw new StudioApplicationError('VALIDATION_FAILED', '请求必须使用 application/json。');
  }
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    throw new StudioApplicationError('VALIDATION_FAILED', '请求内容过大。');
  }
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) {
    throw new StudioApplicationError('VALIDATION_FAILED', '请求内容过大。');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text || '{}');
  } catch {
    throw new StudioApplicationError('VALIDATION_FAILED', '请求 JSON 格式无效。');
  }
  return schema.parse(parsed);
}

export function safeRouteError(error: unknown): Response {
  if (error instanceof ZodError) {
    return privateJson(
      {
        ok: false,
        code: 'VALIDATION_FAILED',
        message: '提交内容格式不正确。',
        issues: error.issues,
      },
      { status: 400 },
    );
  }
  if (error instanceof StudioApplicationError) {
    const status =
      error.code === 'AUTH_REQUIRED'
        ? 401
        : error.code === 'PERMISSION_DENIED' || error.code === 'INVALID_ORIGIN'
          ? 403
          : error.code === 'NOT_FOUND'
            ? 404
            : error.code === 'EDIT_CONFLICT' || error.code === 'IDEMPOTENCY_CONFLICT'
              ? 409
              : error.code === 'VALIDATION_FAILED'
                ? 422
                : 503;
    return privateJson(
      { ok: false, code: error.code, message: error.message, details: error.details },
      { status },
    );
  }
  if (error instanceof StudioRepositoryError) {
    return privateJson(
      { ok: false, code: 'PERSISTENCE_UNAVAILABLE', message: 'Studio 数据服务暂时不可用。' },
      { status: 503 },
    );
  }
  console.error('Studio route failed', error);
  return privateJson(
    { ok: false, code: 'INTERNAL_ERROR', message: 'Studio 暂时无法完成这项操作。' },
    { status: 500 },
  );
}
