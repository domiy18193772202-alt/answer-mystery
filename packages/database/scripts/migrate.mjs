import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { requireLocalDatabaseUrl } from './database-url-guard.mjs';
import { migrationPlan, withMigrationLock } from './migration-support.mjs';

const { raw, databaseName } = requireLocalDatabaseUrl({ requireTestName: false });
const client = postgres(raw, { max: 1, connect_timeout: 5 });
const database = drizzle(client);
const migrationsFolder = join(dirname(fileURLToPath(import.meta.url)), '..', 'drizzle');
migrationPlan();

try {
  await withMigrationLock(client, () => migrate(database, { migrationsFolder }));
  process.stdout.write(`MIGRATIONS_APPLIED database=${databaseName} host=loopback\n`);
} finally {
  await client.end({ timeout: 5 });
}
