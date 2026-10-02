import type { WebCredentialAuthErrorCode } from '@answer-mystery/auth';

const WEB_CREDENTIAL_ERROR_CODES: ReadonlySet<string> = new Set([
  'INVALID_REGISTRATION',
  'USERNAME_UNAVAILABLE',
  'INVALID_CREDENTIALS',
  'INVALID_RECOVERY',
]);

export function webCredentialErrorCode(error: unknown): WebCredentialAuthErrorCode | null {
  if (!(error instanceof Error) || error.name !== 'WebCredentialAuthError' || !('code' in error)) {
    return null;
  }
  const code = error.code;
  return typeof code === 'string' && WEB_CREDENTIAL_ERROR_CODES.has(code)
    ? (code as WebCredentialAuthErrorCode)
    : null;
}
