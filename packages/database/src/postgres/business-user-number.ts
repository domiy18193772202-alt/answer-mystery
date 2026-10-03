import { randomInt } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { Gate3cPostgresDatabase } from './repositories';

export const BUSINESS_NUMBER_MAX_ATTEMPTS = 16;
export interface BusinessNumberStore {
  read(): Promise<string | undefined>;
  tryInsert(number: string): Promise<string | undefined>;
}
/** The caller locks the canonical user row; collisions never abort its transaction. */
export async function allocateBusinessNumber(
  store: BusinessNumberStore,
  random = () => String(randomInt(1_000_000_000, 10_000_000_000)),
): Promise<string> {
  const existing = await store.read();
  if (existing) return existing;
  for (let attempt = 0; attempt < BUSINESS_NUMBER_MAX_ATTEMPTS; attempt += 1) {
    const candidate = random();
    if (!/^[1-9][0-9]{9}$/.test(candidate))
      throw new Error('BUSINESS_NUMBER_RANDOM_SOURCE_INVALID');
    const inserted = await store.tryInsert(candidate);
    if (inserted) return inserted;
    const concurrentlyIssued = await store.read();
    if (concurrentlyIssued) return concurrentlyIssued;
  }
  throw new Error('BUSINESS_NUMBER_ALLOCATION_EXHAUSTED');
}

export async function assignBusinessUserNumber(
  database: Gate3cPostgresDatabase,
  userId: string,
  source: 'NEW_USER' | 'BACKFILL',
  requestId: string,
) {
  const canonical = await database.execute(sql`select id from users where id=${userId} for update`);
  if (!canonical.length) throw new Error('BUSINESS_NUMBER_USER_NOT_FOUND');
  return allocateBusinessNumber({
    async read() {
      const rows = await database.execute(
        sql`select number from business_user_numbers where user_id=${userId}`,
      );
      return rows[0]?.number as string | undefined;
    },
    async tryInsert(number) {
      const rows = await database.execute(
        sql`insert into business_user_numbers(user_id,number,issued_at,source,request_id) values(${userId},${number},now(),${source},${requestId}) on conflict do nothing returning number`,
      );
      return rows[0]?.number as string | undefined;
    },
  });
}
