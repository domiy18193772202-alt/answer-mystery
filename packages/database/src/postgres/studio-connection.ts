import type { StudioPersistence, StudioUnitOfWork } from '@answer-mystery/domain/studio-authoring';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres, { type Sql } from 'postgres';
import {
  createPostgresStudioRepositories,
  throwStudioPostgresError,
  type StudioPostgresDatabase,
} from './studio-repositories';
import { answerMysterySchema } from './schema';
import { postgresSslOption, type PostgresConnectionTlsMode } from './connection';

export interface PostgresStudioOptions {
  readonly databaseUrl: string;
  readonly maximumConnections?: number;
  readonly applicationName?: string;
  readonly tlsMode?: PostgresConnectionTlsMode;
}

export function createPostgresStudioPersistence(options: PostgresStudioOptions): StudioPersistence {
  const client: Sql = postgres(options.databaseUrl, {
    ssl: postgresSslOption(options.tlsMode),
    max: options.maximumConnections ?? 10,
    idle_timeout: 20,
    connect_timeout: 5,
    connection: {
      application_name: options.applicationName ?? 'answer-mystery-gate4-studio',
      statement_timeout: 15_000,
      lock_timeout: 5_000,
      idle_in_transaction_session_timeout: 15_000,
    },
  });
  const database = drizzle(client, { schema: answerMysterySchema });
  const repositories = createPostgresStudioRepositories(database);

  const unitOfWork: StudioUnitOfWork = {
    async run(work) {
      try {
        return await database.transaction(async (transaction) =>
          work(createPostgresStudioRepositories(transaction as unknown as StudioPostgresDatabase)),
        );
      } catch (error) {
        return throwStudioPostgresError(error);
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
        return throwStudioPostgresError(error);
      }
    },

    async close() {
      await client.end({ timeout: 5 });
    },
  };
}
