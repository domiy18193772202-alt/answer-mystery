import type {
  AccountLifecyclePersistence,
  CloudIdentityRepositories,
  CloudIdentityUnitOfWork,
  UserDataExportReader,
} from '@answer-mystery/domain/cloud-identity';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres, { type Sql } from 'postgres';
import {
  createPostgresCloudIdentityRepositories,
  throwPostgresPersistenceError,
  type Gate3cPostgresDatabase,
} from './repositories';
import { gate3cSchema } from './schema';
import { createPostgresAccountLifecyclePersistence } from './account-lifecycle-persistence';
import { createPostgresDataExportPersistence } from './data-export-persistence';
import { PostgresRateLimitStore } from './rate-limit-store';
import { REQUIRED_SCHEMA_MIGRATION, type SchemaCompatibilityStatus } from './schema-version';

export interface PostgresCloudIdentityOptions {
  readonly databaseUrl: string;
  readonly maximumConnections?: number;
  readonly applicationName?: string;
  readonly tlsMode?: PostgresConnectionTlsMode;
}

export type PostgresConnectionTlsMode = 'disable' | 'verify-full';

export function postgresSslOption(mode: PostgresConnectionTlsMode = 'disable') {
  return mode === 'verify-full' ? ('verify-full' as const) : false;
}

export interface PostgresCloudIdentityPersistence extends CloudIdentityRepositories {
  readonly accountLifecycle: AccountLifecyclePersistence;
  readonly dataExport: UserDataExportReader;
  readonly rateLimitStore: PostgresRateLimitStore;
  readonly provider: 'postgres';
  readonly unitOfWork: CloudIdentityUnitOfWork;
  ping(): Promise<void>;
  schemaCompatibility(): Promise<SchemaCompatibilityStatus>;
  close(): Promise<void>;
}

export function createPostgresCloudIdentityPersistence(
  options: PostgresCloudIdentityOptions,
): PostgresCloudIdentityPersistence {
  const client: Sql = postgres(options.databaseUrl, {
    ssl: postgresSslOption(options.tlsMode),
    max: options.maximumConnections ?? 10,
    idle_timeout: 20,
    connect_timeout: 5,
    connection: {
      application_name: options.applicationName ?? 'answer-mystery-gate3c',
      statement_timeout: 15_000,
      lock_timeout: 5_000,
      idle_in_transaction_session_timeout: 15_000,
    },
  });
  const database = drizzle(client, { schema: gate3cSchema });
  const repositories = createPostgresCloudIdentityRepositories(database);
  const accountLifecycle = createPostgresAccountLifecyclePersistence(client);
  const dataExport = createPostgresDataExportPersistence(client);
  const rateLimitStore = new PostgresRateLimitStore(client);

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
    accountLifecycle,
    dataExport,
    rateLimitStore,
    provider: 'postgres',
    unitOfWork,

    async ping() {
      try {
        await client`select 1`;
      } catch (error) {
        return throwPostgresPersistenceError(error);
      }
    },

    async schemaCompatibility() {
      try {
        const relation = await client`
          select to_regclass('drizzle.__drizzle_migrations')::text as relation
        `;
        if (!relation[0]?.relation) {
          return {
            compatible: false,
            requiredMigrationTag: REQUIRED_SCHEMA_MIGRATION.requiredMigrationTag,
            requiredMigrationTimestamp: REQUIRED_SCHEMA_MIGRATION.requiredMigrationTimestamp,
            currentMigrationTimestamp: null,
            appliedMigrationCount: 0,
          };
        }
        const rows = await client`
          select created_at as "createdAt"
          from drizzle.__drizzle_migrations
          order by id
        `;
        const timestamps = rows
          .map((row) => Number(row.createdAt))
          .filter((value) => Number.isSafeInteger(value));
        const currentMigrationTimestamp = timestamps.length ? Math.max(...timestamps) : null;
        const migrationSequenceValid =
          timestamps.length === REQUIRED_SCHEMA_MIGRATION.requiredMigrationCount &&
          timestamps.every(
            (timestamp, index) =>
              timestamp === REQUIRED_SCHEMA_MIGRATION.requiredMigrationTimestamps[index],
          );
        return {
          compatible:
            migrationSequenceValid &&
            currentMigrationTimestamp === REQUIRED_SCHEMA_MIGRATION.requiredMigrationTimestamp,
          requiredMigrationTag: REQUIRED_SCHEMA_MIGRATION.requiredMigrationTag,
          requiredMigrationTimestamp: REQUIRED_SCHEMA_MIGRATION.requiredMigrationTimestamp,
          currentMigrationTimestamp,
          appliedMigrationCount: timestamps.length,
        };
      } catch (error) {
        return throwPostgresPersistenceError(error);
      }
    },

    async close() {
      await client.end({ timeout: 5 });
    },
  };
}
