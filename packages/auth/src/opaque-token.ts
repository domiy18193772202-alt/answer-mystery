import { createHmac, randomBytes as secureRandomBytes, timingSafeEqual } from 'node:crypto';

export interface OpaqueTokenKey {
  readonly version: string;
  readonly secret: string | Uint8Array;
}

export interface OpaqueTokenDigest {
  readonly keyVersion: string;
  readonly tokenHash: string;
}

export interface OpaqueTokenCodec {
  issue(): string;
  isWellFormed(rawToken: unknown): rawToken is string;
  digest(rawToken: string, keyVersion: string): OpaqueTokenDigest;
  candidateDigests(rawToken: string): readonly OpaqueTokenDigest[];
  safelyMatches(left: string, right: string): boolean;
  readonly activeKeyVersion: string;
}

export interface OpaqueTokenCodecOptions {
  readonly keys: readonly OpaqueTokenKey[];
  readonly activeKeyVersion: string;
  readonly tokenBytes?: number;
  readonly randomBytes?: (size: number) => Uint8Array;
}

function keyBytes(key: OpaqueTokenKey): Uint8Array {
  return typeof key.secret === 'string' ? Buffer.from(key.secret, 'utf8') : key.secret;
}

export function createOpaqueTokenCodec(options: OpaqueTokenCodecOptions): OpaqueTokenCodec {
  const tokenBytes = options.tokenBytes ?? 32;
  if (!Number.isInteger(tokenBytes) || tokenBytes < 32) {
    throw new Error('Opaque bearer tokens require at least 256 bits of entropy');
  }
  if (options.keys.length === 0) throw new Error('At least one opaque-token HMAC key is required');

  const keys = new Map<string, OpaqueTokenKey>();
  for (const key of options.keys) {
    if (!key.version || keys.has(key.version)) {
      throw new Error('Opaque-token HMAC key versions must be unique and non-empty');
    }
    if (keyBytes(key).byteLength < 32) {
      throw new Error('Opaque-token HMAC keys must contain at least 256 bits');
    }
    keys.set(key.version, key);
  }
  if (!keys.has(options.activeKeyVersion)) {
    throw new Error('The active opaque-token HMAC key version is unavailable');
  }

  const randomBytes = options.randomBytes ?? secureRandomBytes;
  const encodedTokenLength = Buffer.alloc(tokenBytes).toString('base64url').length;
  const tokenPattern = new RegExp(`^[A-Za-z0-9_-]{${encodedTokenLength}}$`);

  function digest(rawToken: string, keyVersion: string): OpaqueTokenDigest {
    const key = keys.get(keyVersion);
    if (!key) throw new Error('Opaque-token HMAC key version is unavailable');
    const value = createHmac('sha256', keyBytes(key)).update(rawToken, 'utf8').digest('hex');
    return { keyVersion, tokenHash: `hmac-sha256:${keyVersion}:${value}` };
  }

  return {
    activeKeyVersion: options.activeKeyVersion,

    issue() {
      return Buffer.from(randomBytes(tokenBytes)).toString('base64url');
    },

    isWellFormed(rawToken): rawToken is string {
      if (typeof rawToken !== 'string' || !tokenPattern.test(rawToken)) return false;
      try {
        const decoded = Buffer.from(rawToken, 'base64url');
        return decoded.byteLength === tokenBytes && decoded.toString('base64url') === rawToken;
      } catch {
        return false;
      }
    },

    digest,

    candidateDigests(rawToken) {
      return [...keys.keys()].map((version) => digest(rawToken, version));
    },

    safelyMatches(left, right) {
      const leftBytes = Buffer.from(left, 'utf8');
      const rightBytes = Buffer.from(right, 'utf8');
      return (
        leftBytes.byteLength === rightBytes.byteLength && timingSafeEqual(leftBytes, rightBytes)
      );
    },
  };
}
