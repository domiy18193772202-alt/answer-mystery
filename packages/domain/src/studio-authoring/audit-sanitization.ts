const REDACTED = '[REDACTED]';

const SENSITIVE_FIELD_FRAGMENT =
  /(token|credential|password|secret|auth|cookie|session|digest|databaseurl)/i;
const SENSITIVE_QUERY_NAMES = new Set([
  'token',
  'accesstoken',
  'auth',
  'authorization',
  'credential',
  'signature',
  'sig',
  'key',
  'apikey',
  'password',
  'secret',
  'session',
  'digest',
]);

function normalizedName(value: string): string {
  return value.toLowerCase().replaceAll(/[^a-z0-9]/g, '');
}

function sensitiveFieldName(value: string): boolean {
  return SENSITIVE_FIELD_FRAGMENT.test(normalizedName(value));
}

/**
 * Shared Gate4 security rule: a query-parameter name is sensitive when it
 * carries credentials/tokens. Normalization strips separators, so
 * `access_token`, `access-token`, `api_key` and `api-key` all match their
 * canonical entry, and any name that *ends* in token/credential/signature is
 * treated as sensitive as well.
 */
export function isSensitiveQueryName(value: string): boolean {
  const normalized = normalizedName(value);
  return (
    SENSITIVE_QUERY_NAMES.has(normalized) ||
    normalized.endsWith('token') ||
    normalized.endsWith('credential') ||
    normalized.endsWith('signature')
  );
}

function sanitizeUrl(candidate: string): string {
  try {
    const url = new URL(candidate);
    if (!url.protocol || !url.hostname) return candidate;
    url.username = '';
    url.password = '';
    for (const name of [...url.searchParams.keys()]) {
      if (isSensitiveQueryName(name)) url.searchParams.set(name, REDACTED);
    }
    return url.toString();
  } catch {
    return candidate;
  }
}

export function sanitizeAuditText(value: string): string {
  return value
    .replace(
      /\b(?:https?|postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/[^\s"'<>]+/gi,
      sanitizeUrl,
    )
    .replace(/\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, REDACTED)
    .replace(
      /(^|[?&;\s])([A-Za-z][A-Za-z0-9_-]*)\s*=\s*([^&;\s]+)/g,
      (match, prefix: string, name: string) =>
        isSensitiveQueryName(name) ? `${prefix}${name}=${REDACTED}` : match,
    )
    .replace(
      /("([A-Za-z][A-Za-z0-9_-]*)"\s*:\s*")([^"]*)(")/g,
      (match, prefix: string, name: string, _secret: string, suffix: string) =>
        sensitiveFieldName(name) ? `${prefix}${REDACTED}${suffix}` : match,
    );
}

export function sanitizeAuditValue(value: unknown): unknown {
  if (typeof value === 'string') return sanitizeAuditText(value);
  if (Array.isArray(value)) return value.map(sanitizeAuditValue);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, child]) => [
      key,
      sensitiveFieldName(key) ? REDACTED : sanitizeAuditValue(child),
    ]),
  );
}
