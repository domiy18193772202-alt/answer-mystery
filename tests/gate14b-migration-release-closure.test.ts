import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  appliedMigrationHashAccepted,
  evaluateMigrationRows,
  migrationPlan,
  normalizedSqlSha256,
  validateHistoricalProvenance,
} from '../packages/database/scripts/migration-support.mjs';
import {
  loadTargetRelease,
  migrationTimeoutContract,
  targetMigrationState,
} from '../packages/database/scripts/target-migration.mjs';

const plan = migrationPlan();
const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
const rows = (count: number) =>
  plan.entries.slice(0, count).map((entry, index) => ({
    id: index + 1,
    createdAt: entry.timestamp,
    hash:
      plan.historicalProvenance?.entries.find((old) => old.migrationId === entry.tag)
        ?.productionHistoricalRawSha256 ?? entry.sha256,
  }));
const release = (target: string) => ({
  schemaVersion: 1,
  target,
  from: target === '0017' ? '0016' : '0017',
  catalogEnd: '0018',
  sourceCommit: 'b23f3814ff8f16b4baf5c1d686e290a8182183d5',
  sourceSnapshotSha256: 'a'.repeat(64),
  historicalProvenanceSha256: hash(
    readFileSync(resolve('packages/database/historical-migration-provenance.json')),
  ),
  migrations: plan.entries.map(({ index, tag, timestamp, sha256 }) => ({
    index,
    tag,
    timestamp,
    sha256,
  })),
});

describe('Gate14B explicit historical migration provenance', () => {
  it('admits the 17 saved production raw hashes against reviewed source bytes', () => {
    expect(evaluateMigrationRows(rows(17), plan)).toMatchObject({
      hashMismatches: [],
      appliedPrefixValid: true,
      appliedMigrationCount: 17,
    });
    const crlf = Buffer.from('select 1;\r\n-- retained comment\r\n');
    expect(normalizedSqlSha256(crlf)).toBe(
      normalizedSqlSha256(Buffer.from('select 1;\n-- retained comment\n')),
    );
  });
  it('rejects unknown hashes, migration substitution and modified SQL including comments', () => {
    const unknown = rows(17);
    unknown[0].hash = 'f'.repeat(64);
    expect(evaluateMigrationRows(unknown, plan)).toMatchObject({
      appliedPrefixValid: false,
      hashMismatches: [{ tag: plan.entries[0].tag, timestamp: plan.entries[0].timestamp }],
    });
    expect(
      appliedMigrationHashAccepted(plan.entries[0], rows(17)[1].hash, plan.historicalProvenance),
    ).toBe(false);
    for (const suffix of ['\nselect 1;', '\n-- changed comment']) {
      const changed = [
        { ...plan.entries[0], normalizedContentSha256: hash(suffix) },
        ...plan.entries.slice(1),
      ];
      expect(() => validateHistoricalProvenance(plan.historicalProvenance!, changed)).toThrow(
        'HISTORICAL_MIGRATION_CONTENT_DIVERGENCE',
      );
    }
  });
  it('forbids wildcard, future exceptions and non-reviewed source bytes', () => {
    const original = JSON.parse(
      readFileSync(resolve('packages/database/historical-migration-provenance.json'), 'utf8'),
    );
    for (const change of [
      { migrationId: '*' },
      { migrationId: plan.entries[18].tag, index: 18 },
      { acceptanceStatus: 'UNKNOWN' },
    ]) {
      expect(() =>
        validateHistoricalProvenance(
          {
            ...original,
            entries: [{ ...original.entries[0], ...change }, ...original.entries.slice(1)],
          },
          plan.entries,
        ),
      ).toThrow();
    }
    expect(appliedMigrationHashAccepted(plan.entries[17], 'a'.repeat(64), original)).toBe(false);
  });
});

describe('Gate14B staged targets and immutable release bytes', () => {
  it('stops target0017 with 0018 pending and safely repeats the completed target', () => {
    expect(
      targetMigrationState(evaluateMigrationRows(rows(17), plan), plan, release('0017')),
    ).toMatchObject({
      CURRENT: '0016',
      TARGET: '0017',
      state: 'READY_TO_APPLY',
      PENDING_AFTER_TARGET: [plan.entries[18].tag],
    });
    expect(
      targetMigrationState(evaluateMigrationRows(rows(18), plan), plan, release('0017')).state,
    ).toBe('ALREADY_REACHED');
    expect(
      targetMigrationState(evaluateMigrationRows(rows(18), plan), plan, release('0018')).state,
    ).toBe('READY_TO_APPLY');
  });
  it('rejects skipping the 0017 stop, lower targets, unknown targets and journal gaps', () => {
    expect(() =>
      targetMigrationState(evaluateMigrationRows(rows(17), plan), plan, release('0018')),
    ).toThrow('TARGET_START_VERSION_MISMATCH');
    expect(() =>
      targetMigrationState(evaluateMigrationRows(rows(19), plan), plan, release('0017')),
    ).toThrow('TARGET_BELOW_CURRENT');
    expect(() =>
      targetMigrationState(evaluateMigrationRows(rows(17), plan), plan, release('0019')),
    ).toThrow('UNKNOWN_OR_NONCONTIGUOUS_TARGET');
    expect(() =>
      targetMigrationState(evaluateMigrationRows(rows(17).slice(1), plan), plan, release('0017')),
    ).toThrow('PREFLIGHT_STOP');
  });
  it('pins every release SQL byte and rejects future drift and target override', () => {
    const root = mkdtempSync(join(tmpdir(), 'gate14b-release-test-'));
    try {
      mkdirSync(join(root, 'drizzle', 'meta'), { recursive: true });
      for (const name of [
        'schema-version.json',
        'historical-migration-provenance.json',
        'drizzle/meta/_journal.json',
        ...plan.entries.map((entry) => `drizzle/${entry.tag}.sql`),
      ])
        writeFileSync(join(root, name), readFileSync(resolve('packages/database', name)));
      const filename = join(root, 'target-release.json');
      const bytes = JSON.stringify(release('0017'));
      writeFileSync(filename, bytes);
      expect(loadTargetRelease(filename, hash(bytes), '0017').release.target).toBe('0017');
      expect(() => loadTargetRelease(filename, hash(bytes), '0018')).toThrow('INVALID_TARGET');
      writeFileSync(join(root, 'drizzle', plan.entries[17].tag + '.sql'), 'select 1;');
      expect(() => loadTargetRelease(filename, hash(bytes), '0017')).toThrow(
        'BYTES_OR_ORDER_MISMATCH',
      );
      writeFileSync(
        join(root, 'drizzle', plan.entries[17].tag + '.sql'),
        readFileSync(resolve('packages/database/drizzle', plan.entries[17].tag + '.sql')),
      );
      writeFileSync(join(root, 'drizzle', '0019_future.sql'), 'select 1;');
      expect(() => loadTargetRelease(filename, hash(bytes), '0017')).toThrow('filesystem mismatch');
      expect(() => loadTargetRelease(filename, '0'.repeat(64), '0017')).toThrow(
        'MANIFEST_HASH_MISMATCH',
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('Gate14B migration timeout contract', () => {
  it('accepts explicit bounded 5s / 30s settings', () => {
    expect(
      migrationTimeoutContract({
        MIGRATION_LOCK_TIMEOUT_MS: '5000',
        MIGRATION_STATEMENT_TIMEOUT_MS: '30000',
      }),
    ).toEqual({ lockTimeoutMs: 5000, statementTimeoutMs: 30000 });
  });
  it.each([
    {},
    { MIGRATION_LOCK_TIMEOUT_MS: '0', MIGRATION_STATEMENT_TIMEOUT_MS: '30000' },
    { MIGRATION_LOCK_TIMEOUT_MS: '5000', MIGRATION_STATEMENT_TIMEOUT_MS: '0' },
    { MIGRATION_LOCK_TIMEOUT_MS: '5000', MIGRATION_STATEMENT_TIMEOUT_MS: '5000' },
    { MIGRATION_LOCK_TIMEOUT_MS: '5s', MIGRATION_STATEMENT_TIMEOUT_MS: '30s' },
  ])('fails closed for missing, unbounded or ambiguous settings %j', (values) => {
    expect(() => migrationTimeoutContract(values)).toThrow();
  });
});
