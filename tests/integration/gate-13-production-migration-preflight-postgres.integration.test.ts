import postgres from 'postgres';
import { afterAll, describe, expect, it } from 'vitest';
import { productionMigrationPreflight } from '../../packages/database/scripts/migration-preflight.mjs';
import { migrationPlan } from '../../packages/database/scripts/migration-support.mjs';

const databaseUrl = process.env.GATE13_PREFLIGHT_TEST_DATABASE_URL;
const suite = databaseUrl ? describe : describe.skip;
const plan = migrationPlan();
const client = databaseUrl ? postgres(databaseUrl, { max: 1 }) : null;

suite('Gate 13 production preflight against disposable PostgreSQL', () => {
  afterAll(async () => {
    await client?.end({ timeout: 5 });
  });

  it('reads a database without a migration schema and does not create it', async () => {
    const before =
      await client!`select to_regclass('drizzle.__drizzle_migrations')::text as relation`;
    expect(before[0]?.relation).toBeNull();
    expect(await productionMigrationPreflight(client!)).toMatchObject({
      status: 'PASS',
      appliedMigrationCount: 0,
      pendingMigrations: plan.entries.map((entry) => entry.tag),
    });
    const after =
      await client!`select to_regclass('drizzle.__drizzle_migrations')::text as relation`;
    expect(after[0]?.relation).toBeNull();
  });

  it('accepts a valid applied prefix and stops before writes for a tampered hash', async () => {
    await client!`create schema drizzle`;
    await client!`create table drizzle.__drizzle_migrations (id serial primary key, hash text not null, created_at bigint)`;
    const first = plan.entries[0];
    await client!`insert into drizzle.__drizzle_migrations (hash, created_at) values (${first.sha256}, ${first.timestamp})`;
    expect(await productionMigrationPreflight(client!)).toMatchObject({
      status: 'PASS',
      appliedMigrationCount: 1,
    });
    await client!`update drizzle.__drizzle_migrations set hash = ${'0'.repeat(64)} where created_at = ${first.timestamp}`;
    expect(await productionMigrationPreflight(client!)).toMatchObject({
      status: 'STOP',
      reasons: expect.arrayContaining(['APPLIED_HASH_MISMATCH']),
    });
  });

  it('stops for duplicate and unexpected rows', async () => {
    await client!`truncate drizzle.__drizzle_migrations`;
    const first = plan.entries[0];
    await client!`insert into drizzle.__drizzle_migrations (hash, created_at) values (${first.sha256}, ${first.timestamp}), (${first.sha256}, ${first.timestamp})`;
    expect(await productionMigrationPreflight(client!)).toMatchObject({
      status: 'STOP',
      reasons: expect.arrayContaining(['DUPLICATE_MIGRATION']),
    });
    await client!`truncate drizzle.__drizzle_migrations`;
    await client!`insert into drizzle.__drizzle_migrations (hash, created_at) values (${'0'.repeat(64)}, ${9999999999999})`;
    expect(await productionMigrationPreflight(client!)).toMatchObject({
      status: 'STOP',
      reasons: expect.arrayContaining(['UNEXPECTED_MIGRATION']),
    });
  });
});
