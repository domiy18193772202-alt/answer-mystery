import { NO_OP_SECURITY_EVENT_SINK, type SecurityEventSink } from './security-event';

export type RateLimitedOperation =
  | 'guest_session_issuance'
  | 'attempt_start'
  | 'answer_mutation'
  | 'attempt_complete'
  | 'claim_attempt'
  | 'wechat_exchange'
  | 'share_create'
  | 'local_auth_register'
  | 'local_auth_login';

export interface ApplicationRateLimiter {
  consume(operation: RateLimitedOperation, subject: string): void;
  reset(): void;
}

export class ApplicationRateLimitError extends Error {
  readonly code = 'RATE_LIMITED' as const;

  constructor() {
    super('The operation is temporarily rate limited');
    this.name = 'ApplicationRateLimitError';
  }
}

export interface InMemoryRateLimiterOptions {
  readonly nowMs?: () => number;
  readonly windowMs?: number;
  readonly limits?: Readonly<Partial<Record<RateLimitedOperation, number>>>;
  readonly securityEvents?: SecurityEventSink;
}

interface Bucket {
  count: number;
  windowStartedAt: number;
}

export function createInMemoryApplicationRateLimiter(
  options: InMemoryRateLimiterOptions = {},
): ApplicationRateLimiter {
  const nowMs = options.nowMs ?? Date.now;
  const windowMs = options.windowMs ?? 60_000;
  const limits: Readonly<Record<RateLimitedOperation, number>> = {
    guest_session_issuance: 20,
    attempt_start: 30,
    answer_mutation: 120,
    attempt_complete: 30,
    claim_attempt: 20,
    wechat_exchange: 10,
    share_create: 20,
    local_auth_register: 5,
    local_auth_login: 10,
    ...options.limits,
  };
  const buckets = new Map<string, Bucket>();
  const securityEvents = options.securityEvents ?? NO_OP_SECURITY_EVENT_SINK;

  return {
    consume(operation, subject) {
      const key = `${operation}\u0000${subject}`;
      const now = nowMs();
      const current = buckets.get(key);
      const bucket =
        !current || now - current.windowStartedAt >= windowMs
          ? { count: 0, windowStartedAt: now }
          : current;
      if (bucket.count >= limits[operation]) {
        securityEvents.record({ type: 'rate_limit', operation });
        throw new ApplicationRateLimitError();
      }
      bucket.count += 1;
      buckets.set(key, bucket);
    },

    reset() {
      buckets.clear();
    },
  };
}
