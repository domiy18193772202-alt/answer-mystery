import { isSensitiveQueryName } from '@answer-mystery/domain/studio-authoring';

/**
 * Single shared asset-URL security gate reused by Content Pack validation and
 * Studio asset authoring (Gate5 F1 Blocker 2). Unifies the Gate4
 * sensitive-query-name boundary with the existing transport rules:
 *  - only http/https URLs, or local `/assets/...` paths
 *  - no URL userinfo (username/password)
 *  - no sensitive query names (token, access_token, auth, authorization,
 *    credential, signature, sig, key, api_key, api-key, password, secret,
 *    session, ... case-insensitively, plus any name ending in
 *    token/credential/signature)
 *  - local paths must not traverse (`..` / backslash) and must be plain
 *    `/assets/...` paths
 *
 * Unknown/plain values fail closed.
 */
export function isSafeAssetUrl(value: string): boolean {
  if (value.startsWith('/assets/')) {
    return (
      !value.includes('..') && !value.includes('\\') && /^\/assets\/[A-Za-z0-9._/-]+$/.test(value)
    );
  }
  try {
    const url = new URL(value);
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.username || url.password) {
      return false;
    }
    return [...url.searchParams.keys()].every((name) => !isSensitiveQueryName(name));
  } catch {
    return false;
  }
}
