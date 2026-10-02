import { NO_OP_SECURITY_EVENT_SINK, type SecurityEventSink } from './security-event';

export type RateLimitedOperation =
  | 'guest_session_issuance'
  | 'attempt_start'
  | 'answer_mutation'
  | 'attempt_complete'
  | 'claim_attempt'
  | 'wechat_exchange'
  | 'share_create'
  | 'account_delete'
  | 'data_export'
  | 'identity_unlink'
  | 'local_auth_register'
  | 'local_auth_login'
  | 'web_credential_register'
  | 'web_credential_login'
  | 'web_credential_recovery';

export type RateLimitStoreKind = 'memory' | 'test' | 'shared' | 'unavailable';

export interface RateLimitStore {
  readonly kind: RateLimitStoreKind;
  readonly shared: boolean;
  /** Must atomically increment the bucket and return whether this request is allowed. */
  consume(key: string, limit: number, windowMs: number): boolean | Promise<boolean>;
  ping(): void | Promise<void>;
  reset(): void | Promise<void>;
  close(): void | Promise<void>;
}

export interface RateLimitStoreReadiness {
  readonly ready: boolean;
  readonly kind: RateLimitStoreKind;
  readonly shared: boolean;
}

export interface ApplicationRateLimiter {
  consume(operation: RateLimitedOperation, subject: string): void | Promise<void>;
  readiness(): Promise<RateLimitStoreReadiness>;
  reset(): void | Promise<void>;
  close(): void | Promise<void>;
}

export type ApplicationRateLimitErrorCode = 'RATE_LIMITED' | 'RATE_LIMIT_STORE_UNAVAILABLE';

export class ApplicationRateLimitError extends Error {
  readonly retryable = true;

  constructor(readonly code: ApplicationRateLimitErrorCode = 'RATE_LIMITED') {
    super(
      code === 'RATE_LIMITED'
        ? 'The operation is temporarily rate limited'
        : 'The rate-limit store is unavailable',
    );
    this.name = 'ApplicationRateLimitError';
  }
}

interface Bucket {
  count: number;
  windowStartedAt: number;
}

export interface InMemoryRateLimitStoreOptions {
  readonly nowMs?: () => number;
}

export class InMemoryRateLimitStore implements RateLimitStore {
  readonly kind: RateLimitStoreKind = 'memory';
  readonly shared: boolean = false;
  private readonly buckets = new Map<string, Bucket>();
  private readonly nowMs: () => number;

  constructor(options: InMemoryRateLimitStoreOptions = {}) {
    this.nowMs = options.nowMs ?? Date.now;
  }

  consume(key: string, limit: number, windowMs: number): boolean {
    const now = this.nowMs();
    const current = this.buckets.get(key);
    const bucket =
      !current || now - current.windowStartedAt >= windowMs
        ? { count: 0, windowStartedAt: now }
        : current;
    const allowed = bucket.count < limit;
    if (allowed) bucket.count += 1;
    this.buckets.set(key, bucket);
    return allowed;
  }

  ping(): void {}

  reset(): void {
    this.buckets.clear();
  }

  close(): void {
    this.buckets.clear();
  }
}

export interface TestRateLimitStoreOptions extends InMemoryRateLimitStoreOptions {
  readonly shared?: boolean;
  readonly available?: boolean;
}

export class TestRateLimitStore extends InMemoryRateLimitStore {
  override readonly kind = 'test' as const;
  override readonly shared: boolean;
  private available: boolean;

  constructor(options: TestRateLimitStoreOptions = {}) {
    super(options);
    this.shared = options.shared ?? false;
    this.available = options.available ?? true;
  }

  setAvailable(available: boolean): void {
    this.available = available;
  }

  override consume(key: string, limit: number, windowMs: number): boolean {
    this.assertAvailable();
    return super.consume(key, limit, windowMs);
  }

  override ping(): void {
    this.assertAvailable();
  }

  private assertAvailable(): void {
    if (!this.available) throw new Error('Test rate-limit store unavailable');
  }
}

export class UnavailableSharedRateLimitStore implements RateLimitStore {
  readonly kind = 'unavailable' as const;
  readonly shared = true;

  consume(): never {
    throw new Error('Shared rate-limit store is not configured');
  }

  ping(): never {
    throw new Error('Shared rate-limit store is not configured');
  }

  reset(): void {}
  close(): void {}
}

export interface ApplicationRateLimiterOptions {
  readonly store: RateLimitStore;
  readonly windowMs?: number;
  readonly limits?: Readonly<Partial<Record<RateLimitedOperation, number>>>;
  readonly securityEvents?: SecurityEventSink;
}

function promiseLike(value: unknown): value is PromiseLike<boolean> {
  return Boolean(value && typeof value === 'object' && 'then' in value);
}

export function createApplicationRateLimiter(
  options: ApplicationRateLimiterOptions,
): ApplicationRateLimiter {
  const windowMs = options.windowMs ?? 60_000;
  const limits: Readonly<Record<RateLimitedOperation, number>> = {
    guest_session_issuance: 20,
    attempt_start: 30,
    answer_mutation: 120,
    attempt_complete: 30,
    claim_attempt: 20,
    wechat_exchange: 10,
    share_create: 20,
    account_delete: 3,
    data_export: 3,
    identity_unlink: 5,
    local_auth_register: 5,
    local_auth_login: 10,
    web_credential_register: 5,
    web_credential_login: 10,
    web_credential_recovery: 5,
    ...options.limits,
  };
  const securityEvents = options.securityEvents ?? NO_OP_SECURITY_EVENT_SINK;

  const enforce = (operation: RateLimitedOperation, allowed: boolean): void => {
    if (allowed) return;
    securityEvents.record({ type: 'rate_limit', operation });
    throw new ApplicationRateLimitError();
  };

  return {
    consume(operation, subject) {
      let consumed: boolean | Promise<boolean>;
      try {
        consumed = options.store.consume(
          `${operation}\u0000${subject}`,
          limits[operation],
          windowMs,
        );
      } catch {
        throw new ApplicationRateLimitError('RATE_LIMIT_STORE_UNAVAILABLE');
      }
      if (promiseLike(consumed)) {
        return Promise.resolve(consumed)
          .then((allowed) => enforce(operation, allowed))
          .catch((error: unknown) => {
            if (error instanceof ApplicationRateLimitError) throw error;
            throw new ApplicationRateLimitError('RATE_LIMIT_STORE_UNAVAILABLE');
          });
      }
      enforce(operation, consumed);
    },

    async readiness() {
      try {
        await options.store.ping();
        return { ready: true, kind: options.store.kind, shared: options.store.shared };
      } catch {
        return { ready: false, kind: options.store.kind, shared: options.store.shared };
      }
    },

    reset() {
      return options.store.reset();
    },

    close() {
      return options.store.close();
    },
  };
}

export interface InMemoryRateLimiterOptions {
  readonly nowMs?: () => number;
  readonly windowMs?: number;
  readonly limits?: Readonly<Partial<Record<RateLimitedOperation, number>>>;
  readonly securityEvents?: SecurityEventSink;
}

export function createInMemoryApplicationRateLimiter(
  options: InMemoryRateLimiterOptions = {},
): ApplicationRateLimiter {
  return createApplicationRateLimiter({
    store: new InMemoryRateLimitStore({ nowMs: options.nowMs }),
    windowMs: options.windowMs,
    limits: options.limits,
    securityEvents: options.securityEvents,
  });
}
