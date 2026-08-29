import type {
  CloudIdentityRepositories,
  CloudIdentityUnitOfWork,
} from '@answer-mystery/domain/cloud-identity';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres, { type Sql } from 'postgres';
import {
  createPostgresCloudIdentityRepositories,
  throwPostgresPersistenceError,
  type Gate3cPostgresDatabase,
} from './repositories';
import { gate3cSchema } from './schema';

export interface PostgresCloudIdentityOptions {
  readonly databaseUrl: string;
  readonly maximumConnections?: number;
  readonly applicationName?: string;
}

export interface PostgresCloudIdentityPersistence extends CloudIdentityRepositories {
  readonly provider: 'postgres';
  readonly unitOfWork: CloudIdentityUnitOfWork;
  ping(): Promise<void>;
  close(): Promise<void>;
}

export function createPostgresCloudIdentityPersistence(
  options: PostgresCloudIdentityOptions,
): PostgresCloudIdentityPersistence {
  const client: Sql = postgres(options.databaseUrl, {
    max: options.maximumConnections ?? 10,
    idle_timeout: 20,
    connect_timeout: 5,
    connection: {
      application_name: options.applicationName ?? 'answer-mystery-gate3c',
    },
  });
  const database = drizzle(client, { schema: gate3cSchema });
  const repositories = createPostgresCloudIdentityRepositories(database);

  const unitOfWork: CloudIdentityUnitOfWork = {
    async run(work) {
      try {
        return await database.transaction(async (transaction) => {
          // Drizzle's transaction and database expose the same query-builder surface used here.
          const transactionRepositories = createPostgresCloudIdentityRepositories(
            transaction as unknown as Gate3cPostgresDatabase,
          );
          return work(transactionRepositories);
        });
      } catch (error) {
        return throwPostgresPersistenceError(error);
      }
    },
  };

  return {
    ...repositories,
    provider: 'postgres',
    unitOfWork,

    async ping() {
      try {
        await client`select 1`;
      } catch (error) {
        return throwPostgresPersistenceError(error);
      }
    },

    async close() {
      await client.end({ timeout: 5 });
    },
  };
}
