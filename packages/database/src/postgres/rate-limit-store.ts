import { createHash } from 'node:crypto';
import type { Sql } from 'postgres';

export interface PostgresRateLimitStoreOptions {
  readonly namespace?: string;
  readonly maximumRows?: number;
  readonly cleanupBatchSize?: number;
}

export class PostgresRateLimitStore {
  readonly kind = 'shared' as const;
  readonly shared = true;
  private readonly namespace: string;
  private readonly maximumRows: number;
  private readonly cleanupBatchSize: number;

  constructor(
    private readonly client: Sql,
    options: PostgresRateLimitStoreOptions = {},
  ) {
    this.namespace = options.namespace ?? 'answer-mystery-v1';
    this.maximumRows = options.maximumRows ?? 100_000;
    this.cleanupBatchSize = options.cleanupBatchSize ?? 1_000;
    if (!/^[A-Za-z0-9._:-]{1,128}$/.test(this.namespace)) {
      throw new Error('PostgreSQL rate-limit namespace is invalid');
    }
    for (const [label, value] of [
      ['maximumRows', this.maximumRows],
      ['cleanupBatchSize', this.cleanupBatchSize],
    ] as const) {
      if (!Number.isSafeInteger(value) || value < 1 || value > 1_000_000) {
        throw new Error(`PostgreSQL rate-limit ${label} is invalid`);
      }
    }
  }

  async consume(key: string, limit: number, windowMs: number): Promise<boolean> {
    if (
      !key ||
      key.length > 4096 ||
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > 1_000_000 ||
      !Number.isSafeInteger(windowMs) ||
      windowMs < 1 ||
      windowMs > 86_400_000
    ) {
      throw new Error('PostgreSQL rate-limit request is invalid');
    }
    const keyHash = createHash('sha256').update(key).digest('hex');

    // The normal path is one row-scoped atomic update. It deliberately runs before
    // the namespace lock so established buckets across many app instances do not
    // serialize behind unrelated new keys or cleanup work.
    const existingRows = await this.client<{ readonly requestCount: number }[]>`
      update rate_limit_buckets
      set request_count = least(request_count + 1, ${limit + 1})
      where namespace = ${this.namespace}
        and key_hash = ${keyHash}
        and expires_at > now()
      returning request_count as "requestCount"
    `;
    if (existingRows[0]) return existingRows[0].requestCount <= limit;

    return this.client.begin(async (transaction) => {
      // Only an absent or expired bucket takes the namespace lock. This keeps
      // capacity enforcement exact without penalizing the existing-bucket path.
      await transaction`select pg_advisory_xact_lock(hashtext(${this.namespace}))`;
      await transaction`
        delete from rate_limit_buckets
        where ctid in (
          select ctid from rate_limit_buckets
          where namespace = ${this.namespace} and expires_at <= now()
          order by expires_at
          limit ${this.cleanupBatchSize}
        )
      `;

      // A different connection may have created the bucket while this caller
      // waited for the namespace lock, so retry the row-scoped update first.
      const racedRows = await transaction<{ readonly requestCount: number }[]>`
        update rate_limit_buckets
        set request_count = least(request_count + 1, ${limit + 1})
        where namespace = ${this.namespace}
          and key_hash = ${keyHash}
          and expires_at > now()
        returning request_count as "requestCount"
      `;
      if (racedRows[0]) return racedRows[0].requestCount <= limit;

      await transaction`
        delete from rate_limit_buckets
        where namespace = ${this.namespace}
          and key_hash = ${keyHash}
          and expires_at <= now()
      `;
      const totals = await transaction<{ readonly count: number }[]>`
        select count(*)::int as count from rate_limit_buckets
        where namespace = ${this.namespace}
      `;
      if ((totals[0]?.count ?? this.maximumRows) >= this.maximumRows) {
        throw new Error('RATE_LIMIT_STORE_CAPACITY_EXCEEDED');
      }

      const rows = await transaction<{ readonly requestCount: number }[]>`
        insert into rate_limit_buckets (
          namespace, key_hash, window_started_at, expires_at, request_count
        ) values (
          ${this.namespace}, ${keyHash}, now(),
          now() + (${windowMs}::bigint * interval '1 millisecond'), 1
        )
        returning request_count as "requestCount"
      `;
      return (rows[0]?.requestCount ?? limit + 1) <= limit;
    });
  }

  async ping(): Promise<void> {
    await this.client`select namespace from rate_limit_buckets limit 0`;
  }

  async reset(): Promise<void> {
    await this.client`delete from rate_limit_buckets where namespace = ${this.namespace}`;
  }

  /** The owning cloud persistence closes this shared PostgreSQL client exactly once. */
  close(): void {}
}
