import { createPublicKey, verify } from 'node:crypto';
import { z } from 'zod';
import { StudioApplicationError } from './studio-errors';

export interface StudioIdentityTrust {
  readonly issuer: string;
  readonly audience: string;
  readonly publicKey: string;
  readonly keyId: string;
  readonly bootstrapSubject: string | null;
}
export function isNonProductionStudioIdentity(subject: string): boolean {
  return /^studio-(development|preview|mock)/i.test(subject);
}
const claimsSchema = z
  .object({
    iss: z.string(),
    aud: z.string(),
    sub: z.string().regex(/^[A-Za-z0-9._:@-]{1,200}$/),
    nonce: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
    jti: z.string().uuid(),
    iat: z.number().int(),
    exp: z.number().int(),
  })
  .strict();
export function verifyStudioIdentity(
  assertion: string,
  nonce: string,
  trust: StudioIdentityTrust,
  now: Date,
  purpose: 'login' | 'bootstrap' = 'login',
) {
  try {
    if (
      assertion.length > 4096 ||
      !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(assertion)
    )
      throw new Error();
    const [header, payload, signature] = assertion.split('.');
    z.object({
      alg: z.literal('EdDSA'),
      typ: z.literal(purpose === 'bootstrap' ? 'studio-bootstrap+jwt' : 'studio-login+jwt'),
      kid: z.literal(trust.keyId),
    })
      .strict()
      .parse(JSON.parse(Buffer.from(header, 'base64url').toString('utf8')));
    const key = createPublicKey(trust.publicKey);
    if (
      key.asymmetricKeyType !== 'ed25519' ||
      !verify(null, Buffer.from(`${header}.${payload}`), key, Buffer.from(signature, 'base64url'))
    )
      throw new Error();
    const claims = claimsSchema.parse(
      JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')),
    );
    const seconds = Math.floor(now.getTime() / 1000);
    if (
      claims.iss !== trust.issuer ||
      claims.aud !== trust.audience ||
      claims.nonce !== nonce ||
      claims.iat > seconds ||
      claims.exp <= seconds ||
      claims.exp <= claims.iat ||
      claims.exp - claims.iat > 120 ||
      isNonProductionStudioIdentity(claims.sub)
    )
      throw new Error();
    return claims;
  } catch {
    throw new StudioApplicationError('AUTH_REQUIRED', '身份验证未通过，请重新登录。');
  }
}
