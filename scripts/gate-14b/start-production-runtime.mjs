import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { productionRuntimeContract } from './production-runtime-contract.mjs';
import {
  migrationPlan,
  readMigrationStatus,
} from '../../packages/database/scripts/migration-support.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
let database;
try {
  if (process.platform !== 'linux' || process.getuid?.() === 0)
    throw new Error('LINUX_NONROOT_RUNTIME_REQUIRED');
  const app = process.argv[2];
  const metadata = JSON.parse(readFileSync(join(root, 'runtime-contract.json'), 'utf8'));
  const contract = productionRuntimeContract(app, metadata.schema, process.env);
  const plan = migrationPlan(join(root, 'packages/database'));
  database = postgres(process.env.DATABASE_URL, {
    max: 1,
    ssl: contract.ssl,
    connect_timeout: 5,
    idle_timeout: 5,
  });
  const status = await database.begin('read only', (transaction) =>
    readMigrationStatus(transaction, plan),
  );
  if (!status.compatible || status.requiredMigrationTag.slice(0, 4) !== metadata.schema)
    throw new Error('RUNTIME_SCHEMA_NOT_READY');
  await database.end({ timeout: 5 });
  database = null;
  const entry = join(root, app, 'apps', app, 'server.js');
  const child = spawn(process.execPath, [entry], {
    cwd: dirname(entry),
    env: process.env,
    stdio: 'inherit',
  });
  child.on('error', () => {
    process.exitCode = 2;
  });
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => child.kill(signal));
  child.on('exit', (code, signal) => {
    process.exitCode = signal ? 0 : (code ?? 2);
  });
  process.stdout.write(
    JSON.stringify({
      state: 'SCHEMA_GATE_PASS',
      app,
      schema: metadata.schema,
      bind: contract.bind,
      port: contract.port,
      adminReadiness: contract.adminReadiness,
      productionMigrationExecuted: false,
    }) + '\n',
  );
} catch (error) {
  const message = String(error?.message ?? 'RUNTIME_NOT_READY');
  const reason = /^[A-Z0-9_:]+$/.test(message) ? message : 'RUNTIME_CONFIG_OR_DATABASE_NOT_READY';
  process.stderr.write(JSON.stringify({ state: 'NOT_READY', reason }) + '\n');
  process.exitCode = 2;
} finally {
  if (database) await database.end({ timeout: 5 }).catch(() => {});
}
