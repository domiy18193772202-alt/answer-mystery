import { GrowthApplicationError, type GrowthPersistence } from '@answer-mystery/domain/growth';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import {
  createGrowthRepositories,
  growthDatabaseSchema,
  type GrowthDatabase,
} from './growth-repositories';
import type { PostgresCloudIdentityOptions } from './connection';
import { postgresSslOption } from './connection';

export function createPostgresGrowthPersistence(
  options: PostgresCloudIdentityOptions,
): GrowthPersistence {
  const client = postgres(options.databaseUrl, {
    ssl: postgresSslOption(options.tlsMode),
    max: options.maximumConnections ?? 6,
    idle_timeout: 20,
    connect_timeout: 5,
    connection: {
      application_name: options.applicationName ?? 'answer-mystery-gate6',
      statement_timeout: 15_000,
      lock_timeout: 5_000,
      idle_in_transaction_session_timeout: 15_000,
    },
  });
  const database = drizzle(client, { schema: growthDatabaseSchema });
  return {
    unitOfWork: {
      async run(work) {
        for (let attempt = 0; ; attempt += 1) {
          try {
            return await database.transaction((transaction) =>
              work(createGrowthRepositories(transaction as unknown as GrowthDatabase)),
            );
          } catch (error) {
            const cause = error instanceof Error && error.cause ? error.cause : error;
            const code =
              cause && typeof cause === 'object' && 'code' in cause ? String(cause.code) : '';
            if (['40001', '40P01'].includes(code) && attempt < 2) continue;
            if (code === '23505') throw new GrowthApplicationError('IDEMPOTENCY_CONFLICT');
            if (
              /^(08|53|57|58)/.test(code) ||
              code === 'ECONNREFUSED' ||
              code === 'CONNECT_TIMEOUT'
            )
              throw new GrowthApplicationError('PERSISTENCE_UNAVAILABLE');
            throw error;
          }
        }
      },
    },
    async ping() {
      try {
        await client`select 1`;
      } catch (error) {
        const cause = error instanceof Error && error.cause ? error.cause : error;
        const code =
          cause && typeof cause === 'object' && 'code' in cause ? String(cause.code) : '';
        if (/^(08|53|57|58)/.test(code) || code === 'ECONNREFUSED' || code === 'CONNECT_TIMEOUT') {
          throw new GrowthApplicationError('PERSISTENCE_UNAVAILABLE');
        }
        throw error;
      }
    },
    async close() {
      await client.end({ timeout: 5 });
    },
  };
}
