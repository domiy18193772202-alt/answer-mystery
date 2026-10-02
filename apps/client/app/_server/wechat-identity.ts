import type { AuthPrincipal, OpaqueTokenCodec } from '@answer-mystery/auth';
import {
  CloudIdentityContractError,
  CloudIdentityRepositoryError,
  type AccountDeletionAuthority,
  type AuthSessionCredential,
  type CloudIdentityRepositories,
  type CloudIdentityUnitOfWork,
  type Instant,
} from '@answer-mystery/domain/cloud-identity';

const WECHAT_CODE_PATTERN = /^[A-Za-z0-9_-]{8,256}$/;
const MAX_WECHAT_RESPONSE_BYTES = 8 * 1024;

export type WeChatIdentityErrorCode =
  | 'NOT_CONFIGURED'
  | 'INVALID_CODE'
  | 'EXCHANGE_TIMEOUT'
  | 'UPSTREAM_UNAVAILABLE'
  | 'UPSTREAM_REJECTED'
  | 'INVALID_RESPONSE'
  | 'MISSING_OPENID'
  | 'IDENTITY_UNAVAILABLE'
  | 'PERSISTENCE_UNAVAILABLE';

export class WeChatIdentityError extends Error {
  readonly retryable: boolean;

  constructor(
    readonly code: WeChatIdentityErrorCode,
    retryable = false,
  ) {
    super('WeChat identity is unavailable');
    this.name = 'WeChatIdentityError';
    this.retryable = retryable;
  }
}

export interface VerifiedWeChatIdentity {
  /** App-scoped provider subject; never expose this as the Answer Mystery UI user id. */
  readonly openId: string;
  /** Present only when WeChat supplies it. It is not sent to the Mini Program client. */
  readonly unionId: string | null;
}

export interface WeChatIdentityProvider {
  readonly kind: 'disabled' | 'real' | 'test';
  exchangeCode(code: string): Promise<VerifiedWeChatIdentity>;
}

export class DisabledWeChatIdentityProvider implements WeChatIdentityProvider {
  readonly kind = 'disabled' as const;

  async exchangeCode(): Promise<VerifiedWeChatIdentity> {
    throw new WeChatIdentityError('NOT_CONFIGURED');
  }
}

export class TestWeChatIdentityProvider implements WeChatIdentityProvider {
  readonly kind = 'test' as const;

  constructor(private readonly handler: (code: string) => Promise<VerifiedWeChatIdentity>) {}

  exchangeCode(code: string): Promise<VerifiedWeChatIdentity> {
    return this.handler(code);
  }
}

export interface RealWeChatIdentityProviderOptions {
  readonly appId: string;
  readonly appSecret: string;
  readonly fetchImplementation?: typeof fetch;
  readonly timeoutMs?: number;
}

function providerText(value: unknown, maximum: number): string | null {
  if (typeof value !== 'string' || value.length === 0 || value.length > maximum) return null;
  if (/\p{C}|\s/u.test(value)) return null;
  return value;
}

async function readBoundedProviderBody(response: Response, signal: AbortSignal): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let byteLength = 0;
  try {
    while (true) {
      let next: ReadableStreamReadResult<Uint8Array>;
      try {
        next = await reader.read();
      } catch {
        throw new WeChatIdentityError(
          signal.aborted ? 'EXCHANGE_TIMEOUT' : 'UPSTREAM_UNAVAILABLE',
          true,
        );
      }
      if (next.done) break;
      byteLength += next.value.byteLength;
      if (byteLength > MAX_WECHAT_RESPONSE_BYTES) {
        void reader.cancel().catch(() => {});
        throw new WeChatIdentityError('INVALID_RESPONSE');
      }
      chunks.push(next.value);
    }
  } finally {
    reader.releaseLock();
  }
  if (signal.aborted) throw new WeChatIdentityError('EXCHANGE_TIMEOUT', true);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
  } catch {
    throw new WeChatIdentityError('INVALID_RESPONSE');
  }
}

export class RealWeChatIdentityProvider implements WeChatIdentityProvider {
  readonly kind = 'real' as const;
  private readonly fetchImplementation: typeof fetch;
  private readonly timeoutMs: number;

  constructor(private readonly options: RealWeChatIdentityProviderOptions) {
    if (!/^wx[a-f0-9]{16}$/i.test(options.appId)) {
      throw new Error('RealWeChatIdentityProvider requires a valid AppID');
    }
    if (
      Buffer.byteLength(options.appSecret, 'utf8') < 16 ||
      Buffer.byteLength(options.appSecret, 'utf8') > 256
    ) {
      throw new Error('RealWeChatIdentityProvider requires a server-side AppSecret');
    }
    this.fetchImplementation = options.fetchImplementation ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 5_000;
    if (!Number.isInteger(this.timeoutMs) || this.timeoutMs < 100 || this.timeoutMs > 30_000) {
      throw new Error('WeChat exchange timeout must be between 100ms and 30s');
    }
  }

  async exchangeCode(code: string): Promise<VerifiedWeChatIdentity> {
    if (!WECHAT_CODE_PATTERN.test(code)) throw new WeChatIdentityError('INVALID_CODE');

    const endpoint = new URL('https://api.weixin.qq.com/sns/jscode2session');
    endpoint.searchParams.set('appid', this.options.appId);
    endpoint.searchParams.set('secret', this.options.appSecret);
    endpoint.searchParams.set('js_code', code);
    endpoint.searchParams.set('grant_type', 'authorization_code');

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      let response: Response;
      try {
        // A wx.login code is single-use. This boundary deliberately performs no automatic retry.
        response = await this.fetchImplementation(endpoint, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });
      } catch {
        throw new WeChatIdentityError(
          controller.signal.aborted ? 'EXCHANGE_TIMEOUT' : 'UPSTREAM_UNAVAILABLE',
          true,
        );
      }

      if (!response.ok) throw new WeChatIdentityError('UPSTREAM_UNAVAILABLE', true);
      const declaredLength = response.headers.get('content-length');
      if (declaredLength !== null) {
        const parsedLength = Number(declaredLength);
        if (!Number.isSafeInteger(parsedLength) || parsedLength < 0) {
          throw new WeChatIdentityError('INVALID_RESPONSE');
        }
        if (parsedLength > MAX_WECHAT_RESPONSE_BYTES) {
          throw new WeChatIdentityError('INVALID_RESPONSE');
        }
      }
      const raw = await readBoundedProviderBody(response, controller.signal);

      let body: unknown;
      try {
        body = JSON.parse(raw) as unknown;
      } catch {
        throw new WeChatIdentityError('INVALID_RESPONSE');
      }
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        throw new WeChatIdentityError('INVALID_RESPONSE');
      }
      const record = body as Record<string, unknown>;
      if (typeof record.errcode === 'number' && record.errcode !== 0) {
        throw new WeChatIdentityError('UPSTREAM_REJECTED');
      }
      const openId = providerText(record.openid, 128);
      if (!openId) throw new WeChatIdentityError('MISSING_OPENID');
      const unionId = record.unionid === undefined ? null : providerText(record.unionid, 128);
      if (record.unionid !== undefined && !unionId) {
        throw new WeChatIdentityError('INVALID_RESPONSE');
      }

      // session_key is intentionally consumed by neither this result nor any client response.
      return { openId, unionId };
    } finally {
      clearTimeout(timeout);
    }
  }
}

export interface WeChatIdentityServiceDependencies {
  readonly provider: WeChatIdentityProvider;
  readonly unitOfWork: CloudIdentityUnitOfWork;
  readonly tokenCodec: OpaqueTokenCodec;
  readonly now: () => Instant;
  readonly sessionExpiresAt: (createdAt: Instant) => Instant;
  readonly nextId: (kind: 'user' | 'authIdentity' | 'authSession') => string;
}

export interface WeChatAuthentication {
  readonly principal: AuthPrincipal & { readonly provider: 'wechat' };
  readonly rawSessionToken: string;
}

export interface WeChatIdentityService {
  readonly providerKind: WeChatIdentityProvider['kind'];
  authenticate(code: string): Promise<WeChatAuthentication>;
  resolveSession(rawSessionToken: string | undefined): Promise<AuthPrincipal | null>;
  candidateAuthorityTokenHashes(rawSessionToken: string | undefined): readonly string[];
  resolveAccountAuthority(
    rawSessionToken: string | undefined,
  ): Promise<AccountDeletionAuthority | null>;
  revokeSession(rawSessionToken: string): Promise<void>;
}

function persistenceFailure(error: unknown): never {
  if (
    error instanceof CloudIdentityRepositoryError ||
    (error instanceof Error && error.name === 'CloudIdentityRepositoryError')
  ) {
    throw new WeChatIdentityError('PERSISTENCE_UNAVAILABLE', true);
  }
  throw error;
}

export function createWeChatIdentityService(
  dependencies: WeChatIdentityServiceDependencies,
): WeChatIdentityService {
  const persistSession = async (
    repositories: CloudIdentityRepositories,
    principal: AuthPrincipal,
    rawSessionToken: string,
    createdAt: Instant,
  ) => {
    const digest = dependencies.tokenCodec.digest(
      rawSessionToken,
      dependencies.tokenCodec.activeKeyVersion,
    );
    await repositories.authSessionCredentials.create({
      id: dependencies.nextId('authSession'),
      userId: principal.userId,
      authIdentityId: principal.authIdentityId,
      tokenHash: digest.tokenHash,
      tokenHashKeyVersion: digest.keyVersion,
      createdAt,
      expiresAt: dependencies.sessionExpiresAt(createdAt),
      revokedAt: null,
    });
  };

  const resolveStoredSession = async (rawSessionToken: string | undefined) => {
    if (!dependencies.tokenCodec.isWellFormed(rawSessionToken)) return null;
    return dependencies.unitOfWork.run(async (repositories) => {
      const matches = (
        await Promise.all(
          dependencies.tokenCodec
            .candidateDigests(rawSessionToken)
            .map(({ tokenHash }) => repositories.authSessionCredentials.findByTokenHash(tokenHash)),
        )
      ).filter((session): session is AuthSessionCredential => session !== undefined);
      const session = matches.find((candidate) => {
        const expected = dependencies.tokenCodec.digest(
          rawSessionToken,
          candidate.tokenHashKeyVersion,
        );
        return dependencies.tokenCodec.safelyMatches(candidate.tokenHash, expected.tokenHash);
      });
      if (
        !session ||
        session.revokedAt !== null ||
        Date.parse(session.expiresAt) <= Date.parse(dependencies.now())
      ) {
        return null;
      }
      const [user, identity] = await Promise.all([
        repositories.users.findById(session.userId),
        repositories.authIdentities.findById(session.authIdentityId),
      ]);
      if (
        user?.status !== 'active' ||
        !identity ||
        identity.userId !== user.id ||
        identity.provider !== 'wechat' ||
        identity.disabledAt !== null
      ) {
        return null;
      }
      return {
        principal: { userId: user.id, authIdentityId: identity.id, provider: 'wechat' as const },
        authorityTokenHash: session.tokenHash,
      };
    });
  };

  return {
    providerKind: dependencies.provider.kind,

    async authenticate(code) {
      const verified = await dependencies.provider.exchangeCode(code);
      const createdAt = dependencies.now();
      const rawSessionToken = dependencies.tokenCodec.issue();

      const persistAuthentication = () =>
        dependencies.unitOfWork.run(async (repositories) => {
          let identity = await repositories.authIdentities.findByProviderSubject(
            'wechat',
            verified.openId,
          );
          if (!identity) {
            const user = await repositories.users.create({
              id: dependencies.nextId('user'),
              status: 'active',
              createdAt,
            });
            identity = await repositories.authIdentities.create({
              id: dependencies.nextId('authIdentity'),
              userId: user.id,
              provider: 'wechat',
              providerSubject: verified.openId,
              verifiedAt: createdAt,
              createdAt,
              disabledAt: null,
            });
          }
          const user = await repositories.users.findById(identity.userId);
          if (user?.status !== 'active' || identity.disabledAt !== null) {
            throw new WeChatIdentityError('IDENTITY_UNAVAILABLE');
          }
          const principal = {
            userId: user.id,
            authIdentityId: identity.id,
            provider: 'wechat' as const,
          };
          await persistSession(repositories, principal, rawSessionToken, createdAt);
          return principal;
        });

      try {
        let principal: WeChatAuthentication['principal'];
        try {
          principal = await persistAuthentication();
        } catch (error) {
          if (
            !(error instanceof CloudIdentityContractError) ||
            error.code !== 'DUPLICATE_AUTH_SUBJECT'
          ) {
            throw error;
          }
          principal = await persistAuthentication();
        }
        return { principal, rawSessionToken };
      } catch (error) {
        return persistenceFailure(error);
      }
    },

    async resolveSession(rawSessionToken) {
      try {
        return (await resolveStoredSession(rawSessionToken))?.principal ?? null;
      } catch (error) {
        return persistenceFailure(error);
      }
    },

    candidateAuthorityTokenHashes(rawSessionToken) {
      if (!dependencies.tokenCodec.isWellFormed(rawSessionToken)) return [];
      return dependencies.tokenCodec
        .candidateDigests(rawSessionToken)
        .map(({ tokenHash }) => tokenHash);
    },

    async resolveAccountAuthority(rawSessionToken) {
      try {
        const resolved = await resolveStoredSession(rawSessionToken);
        return resolved
          ? {
              userId: resolved.principal.userId,
              authIdentityId: resolved.principal.authIdentityId,
              provider: 'wechat',
              authorityTokenHash: resolved.authorityTokenHash,
            }
          : null;
      } catch (error) {
        return persistenceFailure(error);
      }
    },

    async revokeSession(rawSessionToken) {
      if (!dependencies.tokenCodec.isWellFormed(rawSessionToken)) return;
      try {
        await dependencies.unitOfWork.run(async (repositories) => {
          for (const { keyVersion, tokenHash } of dependencies.tokenCodec.candidateDigests(
            rawSessionToken,
          )) {
            const session = await repositories.authSessionCredentials.findByTokenHash(tokenHash);
            if (
              !session ||
              session.tokenHashKeyVersion !== keyVersion ||
              session.revokedAt !== null
            ) {
              continue;
            }
            const expected = dependencies.tokenCodec.digest(rawSessionToken, keyVersion);
            if (!dependencies.tokenCodec.safelyMatches(session.tokenHash, expected.tokenHash)) {
              continue;
            }
            await repositories.authSessionCredentials.revoke(session.id, dependencies.now());
            return;
          }
        });
      } catch (error) {
        return persistenceFailure(error);
      }
    },
  };
}
