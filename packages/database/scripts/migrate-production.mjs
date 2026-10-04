import postgres from 'postgres';
import { fileURLToPath } from 'node:url';
import {
  productionDatabaseSslOption,
  requireProductionMigrationUrl,
  withMigrationLock,
} from './migration-support.mjs';
import {
  executeTargetMigration,
  loadTargetRelease,
  migrationTimeoutContract,
} from './target-migration.mjs';

let client;
let reserved;
try {
  const databaseUrl = requireProductionMigrationUrl();
  const { plan, release } = loadTargetRelease(
    process.env.MIGRATION_RELEASE_MANIFEST ??
      fileURLToPath(new URL('../target-release.json', import.meta.url)),
    process.env.MIGRATION_RELEASE_MANIFEST_SHA256,
    process.env.TARGET_MIGRATION,
  );
  const timeouts = migrationTimeoutContract();
  client = postgres(databaseUrl, {
    ssl: productionDatabaseSslOption(),
    max: 1,
    connect_timeout: 5,
    idle_timeout: 5,
  });
  reserved = await client.reserve();
  await withMigrationLock(reserved, async () => {
    const result = await executeTargetMigration(reserved, plan, release, timeouts);
    process.stdout.write(
      `${JSON.stringify({ mode: 'PRODUCTION_EXPLICIT_TARGET', ...result, lock: 'advisory_reserved_session' }, null, 2)}\n`,
    );
  });
} catch (error) {
  const code =
    typeof error?.code === 'string' && /^[A-Z0-9_]{2,64}$/.test(error.code)
      ? error.code
      : 'PRODUCTION_MIGRATION_STOP';
  process.stderr.write(
    `${JSON.stringify({ mode: 'PRODUCTION_EXPLICIT', status: 'STOP', reason: code, effectiveTimeouts: error?.effectiveTimeouts ?? null })}\n`,
  );
  process.exitCode = 2;
} finally {
  if (reserved) reserved.release();
  if (client) await client.end({ timeout: 5 }).catch(() => {});
}
