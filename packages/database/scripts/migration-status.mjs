import postgres from 'postgres';
import { requireLocalDatabaseUrl } from './database-url-guard.mjs';
import { readMigrationStatus } from './migration-support.mjs';

const { raw, databaseName } = requireLocalDatabaseUrl({ requireTestName: false });
const client = postgres(raw, { max: 1, connect_timeout: 5 });
try {
  const status = await readMigrationStatus(client);
  process.stdout.write(
    `${JSON.stringify({ databaseName, host: 'loopback', ...status }, null, 2)}\n`,
  );
  if (process.argv.includes('--require-current') && !status.compatible) process.exitCode = 2;
} finally {
  await client.end({ timeout: 5 });
}
