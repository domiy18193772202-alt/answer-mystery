import { X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { resolve } from 'node:path';
import { evaluateProductionMigrationPreflight } from '../packages/database/scripts/migration-preflight.mjs';
import {
  assertMigrationSqlFileSet,
  assertNoDestructiveMigrationSql,
  migrationPlan,
  productionDatabaseSslOption,
  requireProductionMigrationUrl,
  requireProductionStatusUrl,
} from '../packages/database/scripts/migration-support.mjs';

const plan = migrationPlan();
const baseStatus = {
  compatible: false,
  requiredMigrationTag: plan.required.requiredMigrationTag,
  requiredMigrationTimestamp: plan.required.requiredMigrationTimestamp,
  currentMigrationTimestamp: null,
  appliedMigrationCount: 0,
  pendingMigrations: plan.entries.map((entry) => entry.tag),
  unexpectedMigrationTimestamps: [],
  duplicateMigrationTimestamps: [],
  hashMismatches: [],
  invalidMigrationRowCount: 0,
  appliedPrefixValid: true,
};
const url =
  'postgresql://answer_mystery_migrator:Q5m8T1v4x7z2@db.internal/answer_mystery?sslmode=verify-full';
const productionValues = {
  ANSWER_MYSTERY_ENV: 'PRODUCTION',
  ANSWER_MYSTERY_DATABASE_HOSTING: 'MANAGED_REMOTE',
  DATABASE_URL: url,
  NODE_EXTRA_CA_CERTS: resolve('tests/fixtures/production-ca.pem'),
};

describe('Gate 13 production migration preflight', () => {
  it('keeps application startup on the read-only schema compatibility path', () => {
    const runtime = readFileSync(resolve('apps/client/app/_server/runtime.ts'), 'utf8');
    expect(runtime).toContain('repositories.schemaCompatibility()');
    expect(runtime).not.toMatch(/\bmigrate\s*\(|from ['"][^'"]*\/migrator['"]/);
  });

  it('keeps the public test-only CA fixture valid for at least three more years', () => {
    const pem = readFileSync(productionValues.NODE_EXTRA_CA_CERTS, 'utf8');
    expect(pem).not.toContain('PRIVATE KEY');
    const certificate = new X509Certificate(pem);
    const minimumValidTo = new Date();
    minimumValidTo.setUTCFullYear(minimumValidTo.getUTCFullYear() + 3);

    expect(certificate.ca).toBe(true);
    expect(certificate.subject).toContain('CN=ISRG Root X2');
    expect(certificate.issuer).toBe(certificate.subject);
    expect(Date.parse(certificate.validFrom)).toBeLessThanOrEqual(Date.now());
    expect(Date.parse(certificate.validTo)).toBeGreaterThan(minimumValidTo.getTime());
  });

  it('allows only an intact ordered prefix plus its pending suffix', () => {
    expect(evaluateProductionMigrationPreflight(baseStatus, plan)).toMatchObject({
      status: 'PASS',
      appliedMigrationCount: 0,
    });
    const one = {
      ...baseStatus,
      appliedMigrationCount: 1,
      currentMigrationTimestamp: plan.entries[0].timestamp,
      pendingMigrations: plan.entries.slice(1).map((entry) => entry.tag),
    };
    expect(evaluateProductionMigrationPreflight(one, plan).status).toBe('PASS');
  });

  it.each([
    [
      'hash mismatch',
      { hashMismatches: [{ tag: plan.entries[0].tag, timestamp: plan.entries[0].timestamp }] },
    ],
    ['duplicate', { duplicateMigrationTimestamps: [plan.entries[0].timestamp] }],
    ['unexpected', { unexpectedMigrationTimestamps: [999] }],
    ['invalid prefix', { appliedPrefixValid: false }],
    ['invalid row', { invalidMigrationRowCount: 1 }],
    ['migration gap', { pendingMigrations: plan.entries.slice(1).map((entry) => entry.tag) }],
    ['schema target mismatch', { requiredMigrationTag: 'wrong' }],
  ])('stops for %s', (_label, changes) => {
    expect(evaluateProductionMigrationPreflight({ ...baseStatus, ...changes }, plan).status).toBe(
      'STOP',
    );
  });

  it('shares strict URL validation while reserving confirmation for the write entry', () => {
    expect(requireProductionStatusUrl(productionValues)).toBe(url);
    expect(productionDatabaseSslOption(productionValues)).toBe('verify-full');
    expect(() =>
      requireProductionStatusUrl({
        ...productionValues,
        DATABASE_URL: url.replace('db.internal', '127.0.0.1'),
      }),
    ).toThrow(/loopback/);
    expect(() =>
      requireProductionStatusUrl({
        ...productionValues,
        DATABASE_URL: url.replace('db.internal', '127.12.3.4'),
      }),
    ).toThrow(/loopback/);
    expect(() =>
      requireProductionStatusUrl({
        ...productionValues,
        DATABASE_URL: url.replace('verify-full', 'require'),
      }),
    ).toThrow(/verify-full/);
    expect(() => requireProductionMigrationUrl(productionValues)).toThrow(/CONFIRM/);
    expect(() =>
      requireProductionMigrationUrl({
        ...productionValues,
        ANSWER_MYSTERY_PRODUCTION_MIGRATION_CONFIRM: 'APPLY_ORDERED_MIGRATIONS',
      }),
    ).toThrow(/CHANGE_ID/);
    expect(
      requireProductionMigrationUrl({
        ...productionValues,
        ANSWER_MYSTERY_PRODUCTION_MIGRATION_CONFIRM: 'APPLY_ORDERED_MIGRATIONS',
        ANSWER_MYSTERY_PRODUCTION_MIGRATION_CHANGE_ID: 'CHG-TEST-001',
      }),
    ).toBe(url);
  });

  it('validates the explicit same-host mode for read-only status and separately gated migration', () => {
    const localUrl =
      'postgresql://answer_mystery_migrator:Q5m8T1v4x7z2@127.0.0.1:5432/answer_mystery?sslmode=disable';
    const local = {
      ...productionValues,
      ANSWER_MYSTERY_DATABASE_HOSTING: 'SELF_HOSTED_SAME_HOST',
      DATABASE_URL: localUrl,
      NODE_EXTRA_CA_CERTS: undefined,
    };
    expect(requireProductionStatusUrl(local)).toBe(localUrl);
    expect(productionDatabaseSslOption(local)).toBe(false);
    expect(() => requireProductionMigrationUrl(local)).toThrow(/CONFIRM/);
    expect(() =>
      requireProductionMigrationUrl({
        ...local,
        ANSWER_MYSTERY_PRODUCTION_MIGRATION_CONFIRM: 'APPLY_ORDERED_MIGRATIONS',
        ANSWER_MYSTERY_PRODUCTION_MIGRATION_CHANGE_ID: 'CHG-TEST-001',
      }),
    ).not.toThrow();
    expect(() =>
      requireProductionStatusUrl({ ...local, ANSWER_MYSTERY_DATABASE_HOSTING: undefined }),
    ).toThrow(/explicit ANSWER_MYSTERY_DATABASE_HOSTING/);
    for (const host of [
      'localhost',
      '[::1]',
      '127.0.0.2',
      '10.0.0.8',
      '192.168.1.8',
      '8.8.8.8',
      'db.internal',
    ]) {
      expect(() =>
        requireProductionStatusUrl({
          ...local,
          DATABASE_URL: localUrl.replace('127.0.0.1', host),
        }),
      ).toThrow(/SELF_HOSTED_SAME_HOST/);
    }
    expect(() =>
      requireProductionStatusUrl({
        ...local,
        DATABASE_URL: localUrl.replace(':5432/', ':55433/'),
      }),
    ).toThrow(/127\.0\.0\.1:5432/);
    expect(() =>
      requireProductionStatusUrl({
        ...local,
        DATABASE_URL: localUrl.replace('sslmode=disable', 'sslmode=verify-full'),
      }),
    ).toThrow(/sslmode=disable/);
    expect(() =>
      requireProductionStatusUrl({ ...local, NODE_TLS_REJECT_UNAUTHORIZED: '0' }),
    ).toThrow(/verify TLS/);
  });

  it.each([
    ['duplicate TLS mode', `${url}&sslmode=disable`, /sslmode=verify-full/],
    ['conflicting TLS option', `${url}&ssl=require`, /permits only/],
    ['copied local host', url.replace('db.internal', 'postgres'), /non-local host/],
    ['wrong role', url.replace('answer_mystery_migrator', 'answer_mystery_app'), /migrator role/],
    [
      'development database',
      url.replace('/answer_mystery?', '/answer_mystery_test?'),
      /migrator role/,
    ],
    ['public database IP', url.replace('db.internal', '8.8.8.8'), /non-local host/],
    ['placeholder password', url.replace('Q5m8T1v4x7z2', 'password'), /migrator role/],
  ])('rejects %s before any connection', (_label, candidate, reason) => {
    expect(() =>
      requireProductionStatusUrl({ ...productionValues, DATABASE_URL: candidate }),
    ).toThrow(reason);
  });

  it('requires a valid CA and rejects global certificate bypass', () => {
    expect(() =>
      requireProductionStatusUrl({ ...productionValues, NODE_EXTRA_CA_CERTS: '' }),
    ).toThrow(/NODE_EXTRA_CA_CERTS/);
    expect(() =>
      requireProductionStatusUrl({
        ...productionValues,
        NODE_EXTRA_CA_CERTS: resolve('package.json'),
      }),
    ).toThrow(/valid CA PEM/);
    expect(() =>
      requireProductionStatusUrl({ ...productionValues, NODE_TLS_REJECT_UNAUTHORIZED: '0' }),
    ).toThrow(/verify TLS/);
  });

  it('rejects a journal with duplicate tags, missing SQL, or unlisted SQL', () => {
    expect(() => assertMigrationSqlFileSet(['0000_first'], ['0000_first.sql'])).not.toThrow();
    expect(() => assertMigrationSqlFileSet(['0000_first'], [])).toThrow(/filesystem mismatch/);
    expect(() =>
      assertMigrationSqlFileSet(['0000_first'], ['0000_first.sql', '0001_unlisted.sql']),
    ).toThrow(/filesystem mismatch/);
    expect(() =>
      assertMigrationSqlFileSet(['0000_first', '0000_first'], ['0000_first.sql']),
    ).toThrow(/filesystem mismatch/);
  });

  it('blocks data-destructive migration statements before an approved production window', () => {
    for (const sql of [
      'DROP TABLE users;',
      'ALTER TABLE users DROP COLUMN name;',
      'TRUNCATE users;',
      'DELETE FROM users;',
    ]) {
      expect(() => assertNoDestructiveMigrationSql('pending.sql', sql)).toThrow(/Destructive SQL/);
    }
    expect(() =>
      assertNoDestructiveMigrationSql(
        'reviewed.sql',
        'ALTER TABLE users DROP CONSTRAINT old_check;',
      ),
    ).not.toThrow();
  });
});
