import postgres from 'postgres';
import { productionMigrationPreflight } from './migration-preflight.mjs';
import { productionDatabaseSslOption, requireProductionStatusUrl } from './migration-support.mjs';

try {
  const databaseUrl = requireProductionStatusUrl();
  const client = postgres(databaseUrl, {
    ssl: productionDatabaseSslOption(),
    max: 1,
    connect_timeout: 5,
    idle_timeout: 5,
  });
  try {
    const preflight = await productionMigrationPreflight(client);
    process.stdout.write(
      `${JSON.stringify({ mode: 'PRODUCTION_READ_ONLY_STATUS', databaseWritePerformed: false, ...preflight }, null, 2)}\n`,
    );
    if (preflight.status !== 'PASS') process.exitCode = 2;
  } finally {
    await client.end({ timeout: 5 });
  }
} catch (error) {
  const code =
    typeof error?.code === 'string' && /^[A-Z0-9_]{2,64}$/.test(error.code)
      ? error.code
      : 'PRODUCTION_STATUS_STOP';
  process.stdout.write(
    `${JSON.stringify({ mode: 'PRODUCTION_READ_ONLY_STATUS', databaseWritePerformed: false, status: 'STOP', reasons: [code] }, null, 2)}\n`,
  );
  process.exitCode = 2;
}
