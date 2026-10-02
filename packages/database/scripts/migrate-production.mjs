import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import {
  migrationPlan,
  productionDatabaseSslOption,
  readMigrationStatus,
  requireProductionMigrationUrl,
  withMigrationLock,
} from './migration-support.mjs';
import { productionMigrationPreflight } from './migration-preflight.mjs';

let client;
try {
  const databaseUrl = requireProductionMigrationUrl();
  const plan = migrationPlan();
  client = postgres(databaseUrl, {
    ssl: productionDatabaseSslOption(),
    max: 1,
    connect_timeout: 5,
    idle_timeout: 5,
  });
  await withMigrationLock(client, async () => {
    const preflight = await productionMigrationPreflight(client);
    if (preflight.status !== 'PASS') {
      throw new Error(`PRODUCTION_MIGRATION_PREFLIGHT_STOP: ${preflight.reasons.join(',')}`);
    }
    const before = await readMigrationStatus(client);
    await migrate(drizzle(client), { migrationsFolder: plan.migrationsFolder });
    const after = await readMigrationStatus(client);
    if (!after.compatible) throw new Error('Production migration completed below required schema');
    process.stdout.write(
      `${JSON.stringify({ mode: 'PRODUCTION_EXPLICIT', preflight, before, after, lock: 'advisory' }, null, 2)}\n`,
    );
  });
} catch (error) {
  const code =
    typeof error?.code === 'string' && /^[A-Z0-9_]{2,64}$/.test(error.code)
      ? error.code
      : 'PRODUCTION_MIGRATION_STOP';
  process.stderr.write(
    `${JSON.stringify({ mode: 'PRODUCTION_EXPLICIT', status: 'STOP', reason: code })}\n`,
  );
  process.exitCode = 2;
} finally {
  if (client) await client.end({ timeout: 5 }).catch(() => {});
}
