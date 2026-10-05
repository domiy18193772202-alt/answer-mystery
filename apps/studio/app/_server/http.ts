import 'server-only';
import { StudioApplicationError } from '@answer-mystery/application';
import { StudioRepositoryError } from '@answer-mystery/domain/studio-authoring';
import type { ZodType } from 'zod';
import { isApplicationJsonContentType } from './content-type';
import { getStudioRuntime } from './runtime';

export const STUDIO_SESSION_COOKIE = 'answer_mystery_studio_session';
// A complete 12Q / 48O / 12C Content Pack is about 130 KiB before the command envelope.
// Keep a finite boundary while allowing one production-grade pack per transaction.
const MAX_BODY_BYTES = 512 * 1024;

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
  assertStudioRequest(request);
  const runtime = getStudioRuntime();
  if (request.headers.get('origin') !== runtime.config.appOrigin) {
    throw new StudioApplicationError('INVALID_ORIGIN', '请求来源校验失败。');
  }
}

export function assertStudioRequest(request: Request): void {
  const config = getStudioRuntime().config;
  if (config.environment !== 'production') return;
  const expected = new URL(config.appOrigin);
  const forwardedProtocol = request.headers.get('x-forwarded-proto');
  if (
    request.headers.get('host') !== expected.host ||
    (expected.protocol === 'https:'
      ? forwardedProtocol !== 'https'
      : forwardedProtocol !== null && forwardedProtocol !== 'http') ||
    (request.headers.has('x-forwarded-host') &&
      request.headers.get('x-forwarded-host') !== expected.host)
  )
    throw new StudioApplicationError('INVALID_ORIGIN', '后台请求来源校验失败。');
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

/**
 * Next.js dev-mode webpack compiles each page/route bundle with its own
 * instantiation of shared workspace packages (@answer-mystery/*, and even zod
 * vendor chunks), so a thrown error may be a different class identity than
 * the one imported by this bundle. Every cross-bundle fallback below requires
 * a credible shape — Error-like object + exact stable name + a `code` from
 * the legitimate code set for that class (or a real Zod `issues` array) —
 * never a bare `name` match alone. Unknown/plain objects stay fail-safe 500.
 */
const STUDIO_APPLICATION_ERROR_CODES: ReadonlySet<string> = new Set([
  'AUTH_REQUIRED',
  'PERMISSION_DENIED',
  'EDIT_CONFLICT',
  'IDEMPOTENCY_CONFLICT',
  'NOT_FOUND',
  'VALIDATION_FAILED',
  'INVALID_ORIGIN',
  'PERSISTENCE_UNAVAILABLE',
]);

const STUDIO_REPOSITORY_ERROR_CODES: ReadonlySet<string> = new Set([
  'CONFLICT',
  'NOT_FOUND',
  'UNAVAILABLE',
]);

interface CrossBundleErrorLike {
  readonly name: string;
  readonly message: string;
  readonly code?: unknown;
  readonly details?: unknown;
}

/** A credible cross-bundle shape is still a real Error with string name/message. */
function isErrorLike(error: unknown): error is CrossBundleErrorLike {
  return (
    error instanceof Error &&
    typeof (error as { readonly name?: unknown }).name === 'string' &&
    typeof (error as { readonly message?: unknown }).message === 'string'
  );
}

function isCrossBundleErrorWithCode(
  error: unknown,
  stableName: string,
  validCodes: ReadonlySet<string>,
): error is CrossBundleErrorLike & { readonly code: string } {
  if (!isErrorLike(error) || error.name !== stableName) return false;
  const code = error.code;
  return typeof code === 'string' && validCodes.has(code);
}

interface ZodIssueLike {
  readonly code: string;
  readonly message: string;
  readonly path: readonly (string | number)[];
}

function isZodIssueLike(issue: unknown): issue is ZodIssueLike {
  return (
    typeof issue === 'object' &&
    issue !== null &&
    typeof (issue as { readonly code?: unknown }).code === 'string' &&
    typeof (issue as { readonly message?: unknown }).message === 'string' &&
    Array.isArray((issue as { readonly path?: unknown }).path) &&
    (issue as { readonly path: readonly unknown[] }).path.every(
      (segment) => typeof segment === 'string' || typeof segment === 'number',
    )
  );
}

/** A credible ZodError has Error identity, exact name, and usable issue records. */
function isZodErrorShape(error: unknown): error is Error & { readonly issues: ZodIssueLike[] } {
  if (
    typeof error !== 'object' ||
    error === null ||
    Object.getPrototypeOf(error) === Object.prototype ||
    Object.getPrototypeOf(error) === null ||
    (error as { readonly name?: unknown }).name !== 'ZodError' ||
    typeof (error as { readonly message?: unknown }).message !== 'string'
  ) {
    return false;
  }
  const issues = (error as { readonly issues?: unknown }).issues;
  return Array.isArray(issues) && issues.length > 0 && issues.every(isZodIssueLike);
}

function isStudioApplicationError(error: unknown): error is StudioApplicationError {
  return isCrossBundleErrorWithCode(
    error,
    'StudioApplicationError',
    STUDIO_APPLICATION_ERROR_CODES,
  );
}

function isStudioRepositoryError(error: unknown): error is StudioRepositoryError {
  return isCrossBundleErrorWithCode(error, 'StudioRepositoryError', STUDIO_REPOSITORY_ERROR_CODES);
}

export function safeRouteError(error: unknown): Response {
  if (
    isCrossBundleErrorWithCode(
      error,
      'StudioOperationsError',
      new Set([...STUDIO_APPLICATION_ERROR_CODES, 'PAYMENT_CHANNEL_DISABLED']),
    )
  ) {
    const status =
      error.code === 'PERMISSION_DENIED'
        ? 403
        : error.code === 'NOT_FOUND'
          ? 404
          : error.code === 'EDIT_CONFLICT' || error.code === 'IDEMPOTENCY_CONFLICT'
            ? 409
            : error.code === 'PAYMENT_CHANNEL_DISABLED'
              ? 503
              : 422;
    return privateJson({ ok: false, code: error.code, message: error.message }, { status });
  }
  if (isZodErrorShape(error)) {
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
  if (isStudioApplicationError(error)) {
    const appError = error as StudioApplicationError;
    const status =
      appError.code === 'AUTH_REQUIRED'
        ? 401
        : appError.code === 'PERMISSION_DENIED' || appError.code === 'INVALID_ORIGIN'
          ? 403
          : appError.code === 'NOT_FOUND'
            ? 404
            : appError.code === 'EDIT_CONFLICT' || appError.code === 'IDEMPOTENCY_CONFLICT'
              ? 409
              : appError.code === 'VALIDATION_FAILED'
                ? 422
                : 503;
    return privateJson(
      { ok: false, code: appError.code, message: appError.message, details: appError.details },
      { status },
    );
  }
  if (isStudioRepositoryError(error)) {
    return privateJson(
      { ok: false, code: 'PERSISTENCE_UNAVAILABLE', message: '后台数据暂时不可用。' },
      { status: 503 },
    );
  }
  console.error('Studio route failed');
  return privateJson(
    { ok: false, code: 'INTERNAL_ERROR', message: '后台暂时无法完成这项操作。' },
    { status: 500 },
  );
}
