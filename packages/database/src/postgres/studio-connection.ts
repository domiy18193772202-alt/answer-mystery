import type { StudioPersistence, StudioUnitOfWork } from '@answer-mystery/domain/studio-authoring';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres, { type Sql, type TransactionSql } from 'postgres';
import {
  createPostgresStudioRepositories,
  throwStudioPostgresError,
  type StudioPostgresDatabase,
} from './studio-repositories';
import { answerMysterySchema } from './schema';
import { postgresSslOption, type PostgresConnectionTlsMode } from './connection';
import { REQUIRED_SCHEMA_MIGRATION } from './schema-version';

export interface PostgresStudioOptions {
  readonly databaseUrl: string;
  readonly maximumConnections?: number;
  readonly applicationName?: string;
  readonly tlsMode?: PostgresConnectionTlsMode;
}

export function createPostgresStudioPersistence(
  options: PostgresStudioOptions,
): StudioPersistence & {
  assertProductionAdmission(): Promise<void>;
  withContentPublicationTransaction<T>(
    work: (persistence: StudioPersistence, client: TransactionSql) => Promise<T>,
  ): Promise<T>;
} {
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

    async withContentPublicationTransaction(work) {
      // Every nested formal service uses these same repositories and transaction.
      // Existing Studio writers are blocked while the batch precheck and writes run.
      return client.begin(async (transaction) => {
        await transaction`select pg_advisory_xact_lock(hashtext('answer-mystery-production-migrations-v1')::bigint)`;
        await transaction`lock table
          studio_worlds, studio_tests, studio_questions, studio_options,
          studio_global_dimensions, studio_local_dimensions, studio_option_weights,
          studio_test_dimension_weights, studio_characters, studio_test_characters,
          studio_character_vectors, studio_local_character_vectors, studio_result_templates,
          studio_commercial_configs, studio_assets, studio_canonical_imports, studio_content_pack_imports,
          published_test_versions, published_model_versions, published_result_template_versions,
          studio_publications, studio_current_publications, studio_audit_logs
          in share row exclusive mode`;
        await transaction`lock table studio_admin_users, studio_admin_sessions in share mode`;
        // Drizzle needs the parent's parser options; all queries still use this reserved transaction client.
        const scoped = createPostgresStudioRepositories(
          drizzle(Object.assign(transaction, { options: client.options }) as unknown as Sql, {
            schema: answerMysterySchema,
          }),
        );
        return work(
          {
            ...scoped,
            provider: 'postgres',
            unitOfWork: { run: (nested) => nested(scoped) },
            ping: async () => {
              await transaction`select 1`;
            },
            close: async () => {
              throw new Error('CANNOT_CLOSE_BATCH_TRANSACTION');
            },
          },
          transaction,
        );
      }) as Promise<Awaited<ReturnType<typeof work>>>;
    },

    async assertProductionAdmission() {
      try {
        const roles = await client`
          select current_user as name, current_database() as database,
            exists(select 1 from pg_roles where pg_has_role(current_user, oid, 'MEMBER')
              and (rolsuper or rolcreatedb or rolcreaterole or rolreplication or rolbypassrls
                or rolname = 'answer_mystery_migrator')) as privileged
        `;
        if (
          roles[0]?.name !== 'answer_mystery_app' ||
          roles[0]?.database !== 'answer_mystery' ||
          roles[0]?.privileged
        )
          throw new Error('Studio application role is not admitted');
        const rows = await client`select created_at from drizzle.__drizzle_migrations order by id`;
        if (
          rows.length !== REQUIRED_SCHEMA_MIGRATION.requiredMigrationCount ||
          !rows.every(
            (row, index) =>
              Number(row.created_at) ===
              REQUIRED_SCHEMA_MIGRATION.requiredMigrationTimestamps[index],
          )
        )
          throw new Error('Studio schema version is not admitted');
        // Prove that the governance/audit/session fields are accessible before issuing any session.
        await client`select id, role, status from studio_admin_users limit 0`;
        await client`select id, token_hash, revoked_at from studio_admin_sessions limit 0`;
        await client`select role_snapshot, request_id from studio_audit_logs limit 0`;
      } catch (error) {
        return throwStudioPostgresError(error);
      }
    },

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
