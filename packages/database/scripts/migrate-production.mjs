import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import {
  migrationPlan,
  readMigrationStatus,
  requireProductionMigrationUrl,
  withMigrationLock,
} from './migration-support.mjs';

const databaseUrl = requireProductionMigrationUrl();
const plan = migrationPlan();
const client = postgres(databaseUrl, {
  ssl: 'verify-full',
  max: 1,
  connect_timeout: 5,
  idle_timeout: 5,
});
try {
  await withMigrationLock(client, async () => {
    const before = await readMigrationStatus(client);
    await migrate(drizzle(client), { migrationsFolder: plan.migrationsFolder });
    const after = await readMigrationStatus(client);
    if (!after.compatible) throw new Error('Production migration completed below required schema');
    process.stdout.write(
      `${JSON.stringify({ mode: 'PRODUCTION_EXPLICIT', before, after, lock: 'advisory' }, null, 2)}\n`,
    );
  });
} finally {
  await client.end({ timeout: 5 });
}
