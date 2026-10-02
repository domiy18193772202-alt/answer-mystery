import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import type { NextRequest } from 'next/server';
import type { ServerRuntimeConfig } from './config';

export const GUEST_SESSION_COOKIE = 'answer_mystery_guest';
export const MOCK_AUTH_SESSION_COOKIE = 'answer_mystery_mock_auth';
export const WEB_AUTH_SESSION_COOKIE = 'answer_mystery_web_auth';

export class HttpBoundaryError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string) {
    super(code);
    this.name = 'HttpBoundaryError';
    this.status = status;
    this.code = code;
  }
}

export interface CookieSecurityOptions {
  readonly httpOnly: true;
  readonly secure: boolean;
  readonly sameSite: 'lax';
  readonly path: '/';
}

function isLoopback(hostname: string): boolean {
  const normalized = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  return normalized === 'localhost' || normalized === '127.0.0.1' || normalized === '::1';
}

export function cookieSecurityOptions(
  environment: 'development' | 'test' | 'production',
  hostname: string,
): CookieSecurityOptions {
  return {
    httpOnly: true,
    secure: environment === 'production' || !isLoopback(hostname),
    sameSite: 'lax',
    path: '/',
  };
}

export function requireCanonicalRequestHost(
  request: NextRequest,
  config: Pick<ServerRuntimeConfig, 'applicationOrigin' | 'trustedProxy'>,
): void {
  const expected = new URL(config.applicationOrigin);
  const rawHost = (request.headers.get('host') ?? request.nextUrl.host).trim().toLowerCase();
  const forwardedHost = request.headers.get('x-forwarded-host')?.trim().toLowerCase() ?? '';
  const forwardedProto = request.headers.get('x-forwarded-proto')?.trim().toLowerCase() ?? '';

  if (config.trustedProxy) {
    if (
      !forwardedHost ||
      forwardedHost.includes(',') ||
      forwardedHost !== expected.host.toLowerCase() ||
      !forwardedProto ||
      forwardedProto.includes(',') ||
      `${forwardedProto}:` !== expected.protocol
    ) {
      throw new HttpBoundaryError(400, 'host_rejected');
    }
    return;
  }

  if (forwardedHost || forwardedProto || rawHost !== expected.host.toLowerCase()) {
    throw new HttpBoundaryError(400, 'host_rejected');
  }
}

export function requireSameOriginJsonMutation(
  request: NextRequest,
  config: Pick<ServerRuntimeConfig, 'applicationOrigin' | 'trustedProxy'>,
): void {
  requireCanonicalRequestHost(request, config);
  const originHeader = request.headers.get('origin');
  if (!originHeader) throw new HttpBoundaryError(403, 'origin_required');

  let suppliedOrigin: string;
  try {
    suppliedOrigin = new URL(originHeader).origin;
  } catch {
    throw new HttpBoundaryError(403, 'origin_rejected');
  }
  if (originHeader !== suppliedOrigin || suppliedOrigin !== config.applicationOrigin) {
    throw new HttpBoundaryError(403, 'origin_rejected');
  }

  const contentType = request.headers.get('content-type')?.toLowerCase() ?? '';
  const [mediaType, ...parameters] = contentType.split(';').map((part) => part.trim());
  if (
    mediaType !== 'application/json' ||
    parameters.some((parameter) => !/^[a-z0-9!#$%&'*+.^_`|~-]+\s*=\s*[^;\s]+$/i.test(parameter))
  ) {
    throw new HttpBoundaryError(415, 'json_required');
  }
}

export async function parseExactJsonObject(
  request: NextRequest,
  allowedKeys: readonly string[],
  maximumBytes = 4096,
): Promise<Record<string, unknown>> {
  const declaredLength = request.headers.get('content-length');
  if (declaredLength !== null) {
    const length = Number(declaredLength);
    if (!Number.isSafeInteger(length) || length < 0) {
      throw new HttpBoundaryError(400, 'invalid_content_length');
    }
    if (length > maximumBytes) throw new HttpBoundaryError(413, 'request_too_large');
  }

  let body: unknown;
  try {
    const rawBody = await request.text();
    if (Buffer.byteLength(rawBody, 'utf8') > maximumBytes) {
      throw new HttpBoundaryError(413, 'request_too_large');
    }
    body = JSON.parse(rawBody) as unknown;
  } catch (error) {
    if (error instanceof HttpBoundaryError) throw error;
    throw new HttpBoundaryError(400, 'invalid_json');
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new HttpBoundaryError(400, 'invalid_body');
  }
  const record = body as Record<string, unknown>;
  if (Object.keys(record).some((key) => !allowedKeys.includes(key))) {
    throw new HttpBoundaryError(400, 'unexpected_body_field');
  }
  return record;
}

function derivedRateSubject(
  key: Uint8Array,
  sourceKind: 'network' | 'non-production-client',
  source: string,
): string {
  return `rate-hmac-sha256:${createHmac('sha256', key)
    .update(sourceKind)
    .update('\0')
    .update(source)
    .digest('hex')}`;
}

export function requestRateSubject(
  request: NextRequest,
  config: Pick<ServerRuntimeConfig, 'environment' | 'rateLimitSubjectHmacKey' | 'trustedProxy'>,
): string {
  if (config.trustedProxy) {
    const clientIp = request.headers.get('x-real-ip')?.trim() ?? '';
    if (!clientIp || clientIp.includes(',') || isIP(clientIp) === 0) {
      throw new HttpBoundaryError(503, 'rate_limit_subject_unavailable');
    }
    return derivedRateSubject(config.rateLimitSubjectHmacKey, 'network', clientIp);
  }

  if (config.environment === 'production') {
    throw new HttpBoundaryError(503, 'rate_limit_subject_unavailable');
  }

  const localClientId = request.headers.get('x-answer-mystery-client-subject')?.trim() ?? '';
  if (!/^[A-Za-z0-9._:-]{16,128}$/.test(localClientId)) {
    throw new HttpBoundaryError(400, 'rate_limit_subject_required');
  }
  return derivedRateSubject(config.rateLimitSubjectHmacKey, 'non-production-client', localClientId);
}
