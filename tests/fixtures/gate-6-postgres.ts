import { randomUUID } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { loadGate6BaselineAdapter } from './gate-7-baseline-adapter';
import {
  createPostgresCloudIdentityPersistence,
  createPostgresGrowthPersistence,
  createPostgresStudioPersistence,
} from '../../packages/database/src';

export const GATE6_MIGRATIONS = resolve('packages/database/drizzle');
export const GATE6_ROOT_DATABASE_URL = process.env.TEST_DATABASE_URL;

/** Every database created here is a uniquely named, loopback-only, disposable test database. */
export async function openGate6Database(baselineOnly: boolean | 'gate6' = false) {
  if (!GATE6_ROOT_DATABASE_URL)
    throw new Error('TEST_DATABASE_URL is required for real PostgreSQL verification');
  const root = new URL(GATE6_ROOT_DATABASE_URL);
  if (
    !['127.0.0.1', 'localhost', '[::1]'].includes(root.hostname) ||
    !/answer_mystery.*test/.test(root.pathname)
  )
    throw new Error('Gate 6 requires a loopback answer_mystery test database');
  const name = `answer_mystery_gate6_test_${randomUUID().replaceAll('-', '')}`;
  const controlUrl = new URL(root);
  controlUrl.pathname = '/postgres';
  const url = new URL(root);
  url.pathname = `/${name}`;
  const admin = postgres(controlUrl.toString(), { max: 1, onnotice: () => {} });
  await admin.unsafe(`create database "${name}"`);
  const sql = postgres(url.toString(), { max: 8, onnotice: () => {} });
  const tempRoot = resolve('review/gate-6-growth-commerce-mega');
  const folder = resolve(tempRoot, `temporary-baseline-migrations-${name}`);
  if (baselineOnly) {
    if (!folder.startsWith(tempRoot + sep)) throw new Error('Unsafe migration fixture directory');
    mkdirSync(resolve(folder, 'meta'), { recursive: true });
    const journal = JSON.parse(
      readFileSync(resolve(GATE6_MIGRATIONS, 'meta/_journal.json'), 'utf8'),
    ) as { entries: { idx: number; tag: string }[] };
    const entries = journal.entries.filter(
      (entry) => entry.idx <= (baselineOnly === 'gate6' ? 8 : 6),
    );
    for (const entry of entries)
      copyFileSync(
        resolve(GATE6_MIGRATIONS, entry.tag + '.sql'),
        resolve(folder, entry.tag + '.sql'),
      );
    writeFileSync(resolve(folder, 'meta/_journal.json'), JSON.stringify({ ...journal, entries }));
  }
  try {
    await migrate(drizzle(sql), { migrationsFolder: baselineOnly ? folder : GATE6_MIGRATIONS });
  } finally {
    if (baselineOnly && folder.startsWith(tempRoot + sep))
      rmSync(folder, { recursive: true, force: true });
  }
  const options = { databaseUrl: url.toString(), maximumConnections: 8 };
  const legacy = baselineOnly ? await loadGate6BaselineAdapter() : undefined;
  const cloud = (
    legacy?.createPostgresCloudIdentityPersistence ?? createPostgresCloudIdentityPersistence
  )(options);
  const studio = (legacy?.createPostgresStudioPersistence ?? createPostgresStudioPersistence)(
    options,
  );
  const growth = (legacy?.createPostgresGrowthPersistence ?? createPostgresGrowthPersistence)(
    options,
  );
  return {
    name,
    url: url.toString(),
    sql,
    cloud,
    studio,
    growth,
    async upgrade() {
      await migrate(drizzle(sql), { migrationsFolder: GATE6_MIGRATIONS });
    },
    async close() {
      await Promise.all([cloud.close(), studio.close(), growth.close()]);
      await sql.end({ timeout: 5 });
      if (!/^answer_mystery_gate6_test_[a-f0-9]{32}$/.test(name))
        throw new Error('Unsafe disposable database name');
      await admin.unsafe(`drop database "${name}" with (force)`);
      await admin.end({ timeout: 5 });
    },
  };
}
export type Gate6Database = Awaited<ReturnType<typeof openGate6Database>>;
