import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import postgres, { type Sql } from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ContentPackService,
  PublishedContentService,
  StudioAuthoringService,
} from '../../packages/application/src';
import { createPostgresStudioPersistence } from '../../packages/database/src/postgres/studio-connection';
import { studioCommandSchema } from '../../packages/schemas/src';
import {
  F3_SHA256,
  f3Digest,
  normalizeF3Snapshots,
  type F3Action,
  type F3Execution,
} from '../../scripts/gate-14c/f3-publication';
import contract from '../../scripts/gate-14c/f3-input-contract.json';

const enabled = process.env.GATE14C_F3_VALIDATION === 'DISPOSABLE_LOCAL_55441_ONLY';
const suite = enabled ? describe : describe.skip;
const evidence = resolve(
  process.env.GATE14C_F3_EVIDENCE_DIR ?? '../.gate14c-f3-production-candidate-phase1a-20261006',
);
const runtime = resolve(
  process.env.GATE14C_F3_RUNTIME_DIR ?? join(evidence, 'candidate-runtime-v2'),
);
const initializer = join(dirname(runtime), `disposable-schema-initializer-${basename(runtime)}`);
const validations = join(
  evidence,
  `validation/results-${process.env.GATE14C_F3_RUN_TAG ?? 'final'}`,
);
const token = randomBytes(32).toString('base64url');
const ownerId = 'gate14c-f3-validation-owner';
const actor = {
  id: ownerId,
  displayName: 'Disposable F3 validation owner',
  role: 'owner' as const,
  permissions: [],
};
const rootUrl = 'postgres://gate14c_f3_root@127.0.0.1:55441/postgres?sslmode=disable';
const report: Record<string, unknown> = {
  kind: 'DISPOSABLE_ONLY',
  productionDatabaseConnected: false,
  cases: [],
};
const cases = report.cases as unknown[];
let executeF3: typeof import('../../scripts/gate-14c/f3-publication').executeF3;
let root: Sql;
let base: string;
let prepared: string;
let active: string;
const clients: Sql[] = [];
const databaseNames: string[] = [];

function appUrl(name: string) {
  return `postgres://gate14c_f3_app@127.0.0.1:55441/${name}?sslmode=disable`;
}
function adminUrl(name: string) {
  return `postgres://gate14c_f3_root@127.0.0.1:55441/${name}?sslmode=disable`;
}
function sqlFor(name: string) {
  const sql = postgres(adminUrl(name), { max: 1 });
  clients.push(sql);
  return sql;
}
async function close(sql: Sql) {
  await sql.end({ timeout: 5 });
}
async function clone(template: string) {
  const name = `answer_mystery_gate14c_f3_${randomBytes(8).toString('hex')}`;
  await root.unsafe(`create database "${name}" template "${template}"`);
  databaseNames.push(name);
  return name;
}
function execution(name: string, action: F3Action): F3Execution {
  return {
    kind: 'DISPOSABLE',
    databaseUrl: appUrl(name),
    environment: 'TEST',
    inputRoot: runtime,
    frozenPath: join(runtime, 'F3_PLANNED_PUBLICATION_SNAPSHOT.json'),
    token,
    identity: null,
    machineIdSha256: 'DISPOSABLE-LOCAL-55441',
    instanceId: 'DISPOSABLE-LOCAL-55441',
    approval: {
      environment: 'DISPOSABLE',
      changeId: 'gate14c-f3-disposable-20261006',
      frozenSha256: F3_SHA256,
      candidateCliSha256: createHash('sha256')
        .update(readFileSync(join(runtime, 'scripts/gate-14c/f3-publication.mjs')))
        .digest('hex'),
      expectedOwnerId: ownerId,
      expiresAt: new Date(Date.now() + 3600000).toISOString(),
      authorizedActions: ['precheck', 'prepare', 'verify', 'activate', 'offline', 'status'],
      target: {
        instanceId: 'DISPOSABLE-LOCAL-55441',
        machineIdSha256: 'DISPOSABLE-LOCAL-55441',
        database: name,
        role: 'gate14c_f3_app',
        host: '127.0.0.1',
        port: 55441,
      },
      contentAcceptanceRef: 'DISPOSABLE_TEST_ONLY',
      a3ApprovalRef: 'DISPOSABLE_TEST_ONLY',
      backupSha256: '0'.repeat(64),
      closedIngressConfirmed: true,
    },
    confirmation: ['prepare', 'activate', 'offline'].includes(action)
      ? `F3_${action.toUpperCase()}:${F3_SHA256}:gate14c-f3-disposable-20261006`
      : '',
  };
}
function child(
  command: string,
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
): Promise<{ code: number; output: string }> {
  return new Promise((done, reject) => {
    const processChild = spawn(command, args, { env, cwd: process.cwd(), windowsHide: true });
    let output = '';
    processChild.stdout.on('data', (chunk) => {
      output += chunk;
    });
    processChild.stderr.on('data', (chunk) => {
      output += chunk;
    });
    processChild.on('error', reject);
    processChild.on('close', (code) => done({ code: code ?? -1, output }));
  });
}
async function cli(name: string, action: F3Action, label: string) {
  const task = execution(name, action);
  const approvalPath = join(validations, `${label}.approval.json`);
  const tokenPath = join(validations, 'DISPOSABLE-session.private');
  const receiptPath = join(validations, `${label}.receipt.json`);
  writeFileSync(approvalPath, JSON.stringify(task.approval));
  const args = [
    join(runtime, 'scripts/gate-14c/f3-publication.mjs'),
    '--kind',
    'DISPOSABLE',
    '--action',
    action,
    '--input-root',
    runtime,
    '--frozen',
    task.frozenPath,
    '--approval',
    approvalPath,
    '--token-file',
    tokenPath,
    '--receipt',
    receiptPath,
  ];
  if (task.confirmation) args.push('--confirm', task.confirmation);
  const result = await child(process.execPath, args, {
    ...process.env,
    DATABASE_URL: appUrl(name),
    ANSWER_MYSTERY_ENV: 'TEST',
  });
  return { ...result, receipt: JSON.parse(readFileSync(receiptPath, 'utf8')) };
}
async function state(name: string) {
  const persistence = createPostgresStudioPersistence({
    databaseUrl: appUrl(name),
    maximumConnections: 1,
  });
  try {
    const snapshot = await persistence.readSnapshot();
    const audits = await persistence.listAudit(undefined, 2000);
    return {
      counts: Object.fromEntries(Object.entries(snapshot).map(([key, rows]) => [key, rows.length])),
      contentHash: f3Digest(snapshot),
      auditHash: f3Digest(audits),
      snapshot,
      auditCount: audits.length,
    };
  } finally {
    await persistence.close();
  }
}
async function assertUnchanged(name: string, before: Awaited<ReturnType<typeof state>>) {
  const after = await state(name);
  expect(after.contentHash).toBe(before.contentHash);
  expect(after.auditHash).toBe(before.auditHash);
  return after;
}
async function injectedFailure(name: string, triggerSql: string, code = 'PERSISTENCE_UNAVAILABLE') {
  const sql = sqlFor(name);
  await sql`create sequence f3_failure_reached`;
  await sql`grant usage,select on sequence f3_failure_reached to gate14c_f3_app`;
  await sql.unsafe(triggerSql.replace(/then /, "then perform nextval('f3_failure_reached'); "));
  await close(sql);
  const before = await state(name);
  await expect(executeF3(execution(name, 'prepare'), 'prepare')).rejects.toMatchObject({ code });
  const marker = sqlFor(name);
  expect((await marker`select is_called from f3_failure_reached`)[0].is_called).toBe(true);
  await close(marker);
  const after = await assertUnchanged(name, before);
  expect(Object.values(after.counts).every((count) => count === 0)).toBe(true);
  expect(after.auditCount).toBe(0);
  return after.counts;
}

suite.sequential('Gate14C F3 current production-contract candidate', () => {
  beforeAll(async () => {
    if (process.env.ANSWER_MYSTERY_ENV === 'PRODUCTION')
      throw Error('DISPOSABLE_TEST_REFUSES_PRODUCTION_ENV');
    executeF3 = (
      await import(
        /* @vite-ignore */ pathToFileURL(join(runtime, 'scripts/gate-14c/f3-publication.mjs')).href
      )
    ).executeF3;
    mkdirSync(validations, { recursive: true });
    writeFileSync(join(validations, 'DISPOSABLE-session.private'), token, {
      mode: 0o600,
      flag: 'wx',
    });
    root = postgres(rootUrl, { max: 1 });
    const version = await root`select version() as value`;
    expect(version[0].value).toContain('PostgreSQL 16.15');
    const priorRole =
      await root`select rolsuper,rolcreatedb,rolcreaterole,rolreplication,rolbypassrls from pg_roles where rolname='gate14c_f3_app'`;
    if (priorRole.length === 0)
      await root`create role gate14c_f3_app login nosuperuser nocreatedb nocreaterole noreplication nobypassrls`;
    else expect(Object.values(priorRole[0]).every((value) => value === false)).toBe(true);
    base = `answer_mystery_gate14c_f3_${randomBytes(8).toString('hex')}`;
    await root.unsafe(`create database "${base}"`);
    databaseNames.push(base);
    const migration = await child(process.execPath, [join(initializer, 'guarded-init.mjs')], {
      ...process.env,
      DATABASE_URL: adminUrl(base),
      TEST_DATABASE_URL: adminUrl(base),
      ANSWER_MYSTERY_ENV: 'TEST',
    });
    expect(migration.code, migration.output).toBe(0);
    writeFileSync(join(validations, 'DISPOSABLE_SCHEMA_INITIALIZATION.log'), migration.output);
    const sql = sqlFor(base);
    // Minimal isolated actor/session fixture only. No bootstrap or identity-provider flow is invoked.
    await sql`insert into studio_admin_users(id,display_name,role,status,created_at,updated_at) values(${ownerId},'Disposable F3 validation owner','owner','active',now(),now())`;
    await sql`insert into studio_admin_sessions(id,admin_user_id,token_hash,created_at,expires_at,revoked_at) values('gate14c-f3-validation-session',${ownerId},${createHash('sha256').update(token).digest('hex')},now(),${new Date(Date.now() + 3600000)},null)`;
    await sql`grant usage on schema public,drizzle to gate14c_f3_app`;
    await sql`grant select,insert,update,delete on all tables in schema public to gate14c_f3_app`;
    await sql`grant usage,select on all sequences in schema public to gate14c_f3_app`;
    await sql`grant select on drizzle.__drizzle_migrations to gate14c_f3_app`;
    const journal = await sql`select hash,created_at from drizzle.__drizzle_migrations order by id`;
    expect(journal).toHaveLength(19);
    report.schema = {
      version: '0018',
      journalCount: journal.length,
      rows: journal,
      formalRunner: 'packages/database/scripts/migrate.mjs',
      productionMigrationRun: false,
    };
    await close(sql);
    const cold = await state(base);
    expect(Object.values(cold.counts).every((count) => count === 0)).toBe(true);
    report.initialContent = cold.counts;
  }, 120000);

  afterAll(async () => {
    for (const sql of clients) await close(sql);
    if (root) await close(root);
    report.databaseNames = databaseNames;
    report.completedAt = new Date().toISOString();
    writeFileSync(
      join(evidence, 'F3_DISPOSABLE_VALIDATION.json'),
      JSON.stringify(report, null, 2) + '\n',
    );
  });

  it('runs the bundled CLI cold precheck, atomic prepare, explicit activation and formal Web service reading', async () => {
    const happy = await clone(base);
    expect((await cli(happy, 'precheck', 'happy-precheck')).code).toBe(0);
    const prepareResult = await cli(happy, 'prepare', 'happy-prepare');
    expect(prepareResult.code, prepareResult.output).toBe(0);
    expect(prepareResult.receipt.result.currentPublicationPointerCount).toBe(0);
    const before = await state(happy);
    for (const [key, count] of Object.entries(contract.counts))
      expect(before.counts[key]).toBe(count);
    expect((await cli(happy, 'verify', 'happy-verify')).code).toBe(0);
    prepared = await clone(happy);
    const activated = await cli(happy, 'activate', 'happy-activate');
    expect(activated.code, activated.output).toBe(0);
    expect(activated.receipt.result.activeF3BatchCount).toBe(1);
    expect(activated.receipt.result.currentPublicationPointerCount).toBe(6);
    expect(
      activated.receipt.result.publications.map(
        (item: { payloadSha256: string }) => item.payloadSha256,
      ),
    ).toEqual(contract.publications.map((item) => item.payloadSha256));
    active = await clone(happy);
    const persistence = createPostgresStudioPersistence({
      databaseUrl: appUrl(happy),
      maximumConnections: 1,
    });
    try {
      const publicService = new PublishedContentService(persistence);
      expect(await publicService.catalog()).toHaveLength(6);
      for (const expected of contract.publications) {
        const definition = (await publicService.find(expected.testSlug))!;
        expect(
          f3Digest(
            normalizeF3Snapshots({
              test: definition.testVersion.snapshot,
              model: definition.modelVersion.snapshot,
              result: definition.resultTemplateVersion.snapshot,
            }),
          ),
        ).toBe(expected.payloadSha256);
        expect(definition.engineModel.characters.length).toBe(
          definition.modelVersion.snapshot.characters.length,
        );
      }
    } finally {
      await persistence.close();
    }
    cases.push({
      name: 'happy_path',
      pass: true,
      preparePointerCount: 0,
      activatePointerCount: 6,
      activeFrozenBatchCount: 1,
      publicCatalogCount: 6,
      sixPayloadHashesMatch: true,
    });
  }, 180000);

  it('rejects frozen snapshot and canonical input hash drift before a connection or write', async () => {
    const name = await clone(base);
    const task = execution(name, 'prepare');
    const drift = join(validations, 'drift-snapshot.json');
    writeFileSync(drift, readFileSync(task.frozenPath, 'utf8') + '\n', { flag: 'wx' });
    const before = await state(name);
    await expect(executeF3({ ...task, frozenPath: drift }, 'prepare')).rejects.toMatchObject({
      code: 'STOP_F3_INPUT_DRIFT',
    });
    const driftRoot = join(validations, 'drift-inputs');
    for (const input of contract.inputs) {
      const dest = join(driftRoot, input.path);
      mkdirSync(resolve(dest, '..'), { recursive: true });
      writeFileSync(dest, readFileSync(join(runtime, input.path)), { flag: 'wx' });
    }
    writeFileSync(join(driftRoot, contract.inputs[1].path), '{}');
    await expect(executeF3({ ...task, inputRoot: driftRoot }, 'prepare')).rejects.toMatchObject({
      code: 'STOP_F3_INPUT_DRIFT',
    });
    await assertUnchanged(name, before);
    cases.push({ name: 'frozen_and_canonical_hash_mismatch', pass: true, writes: 0 });
  });

  it('rejects production/local/test/other target confusion and missing explicit action without writes', async () => {
    const name = await clone(base);
    const task = execution(name, 'prepare');
    const before = await state(name);
    for (const url of [
      'postgres://gate14c_f3_app@127.0.0.1:5432/answer_mystery?sslmode=disable',
      'postgres://gate14c_f3_app@127.0.0.1:55441/other?sslmode=disable',
      'postgres://gate14c_f3_app@101.42.65.207:55441/answer_mystery?sslmode=disable',
    ])
      await expect(executeF3({ ...task, databaseUrl: url }, 'prepare')).rejects.toMatchObject({
        code: 'STOP_TARGET_MISMATCH',
      });
    await expect(executeF3({ ...task, kind: 'PRODUCTION' }, 'prepare')).rejects.toBeDefined();
    await expect(executeF3({ ...task, confirmation: '' }, 'prepare')).rejects.toMatchObject({
      code: 'STOP_EXPLICIT_ACTION_REQUIRED',
    });
    await assertUnchanged(name, before);
    cases.push({
      name: 'target_confusion_and_explicit_action',
      pass: true,
      writes: 0,
      productionConnectionAttempted: false,
    });
  });

  it('rejects wrong schema and pending migrations with zero content/audit writes', async () => {
    const name = await clone(base);
    const sql = sqlFor(name);
    await sql`delete from drizzle.__drizzle_migrations where created_at=1790985600000`;
    await close(sql);
    const before = await state(name);
    await expect(executeF3(execution(name, 'prepare'), 'prepare')).rejects.toMatchObject({
      code: 'STOP_SCHEMA_MISMATCH',
    });
    await assertUnchanged(name, before);
    cases.push({ name: 'wrong_schema_pending_migration', pass: true, writes: 0 });
  });

  it('rejects existing content and existing active publication with zero new writes', async () => {
    const name = await clone(base);
    const persistence = createPostgresStudioPersistence({ databaseUrl: appUrl(name) });
    try {
      await new ContentPackService({ persistence }).import(
        actor,
        JSON.parse(readFileSync(join(runtime, contract.inputs[1].path), 'utf8')),
        { createMissingWorld: true },
      );
    } finally {
      await persistence.close();
    }
    const before = await state(name);
    await expect(executeF3(execution(name, 'prepare'), 'prepare')).rejects.toMatchObject({
      code: 'STOP_EXISTING_PRODUCTION_CONTENT',
    });
    await assertUnchanged(name, before);
    const existing = await clone(active);
    const activeBefore = await state(existing);
    await expect(executeF3(execution(existing, 'prepare'), 'prepare')).rejects.toMatchObject({
      code: 'STOP_EXISTING_PRODUCTION_CONTENT',
    });
    await assertUnchanged(existing, activeBefore);
    cases.push({ name: 'existing_content_and_active_publication', pass: true, writes: 0 });
  });

  it('rolls back real partial import writes in the third world', async () => {
    const name = await clone(base);
    const counts = await injectedFailure(
      name,
      `create function f3_inject_import() returns trigger language plpgsql as $$begin if NEW.test_id='test.gate7.journey-west.main' then raise exception 'ISOLATED_IMPORT_FAILURE'; end if; return NEW; end$$; create trigger f3_inject_import before insert on studio_questions for each row execute function f3_inject_import()`,
      'UNAVAILABLE',
    );
    cases.push({
      name: 'partial_import_failure',
      pass: true,
      injectedAfterCompletedWorlds: 2,
      finalCounts: counts,
      auditCount: 0,
    });
  }, 180000);

  it('rolls back real partial calibration updates in the third world', async () => {
    const name = await clone(base);
    const counts = await injectedFailure(
      name,
      `create function f3_inject_calibration() returns trigger language plpgsql as $$begin if NEW.test_id='test.gate7.journey-west.main' then raise exception 'ISOLATED_CALIBRATION_FAILURE'; end if; return NEW; end$$; create trigger f3_inject_calibration before update on studio_questions for each row execute function f3_inject_calibration()`,
    );
    cases.push({
      name: 'partial_calibration_failure',
      pass: true,
      injectedAfterCalibratedWorlds: 2,
      finalCounts: counts,
      auditCount: 0,
    });
  }, 180000);

  it('rolls back prior created snapshots/publications on a fourth-world publication failure', async () => {
    const name = await clone(base);
    const counts = await injectedFailure(
      name,
      `create function f3_inject_publication() returns trigger language plpgsql as $$begin if NEW.test_id='test.gate7.honor-of-kings.main' then raise exception 'ISOLATED_PUBLICATION_FAILURE'; end if; return NEW; end$$; create trigger f3_inject_publication before insert on studio_publications for each row execute function f3_inject_publication()`,
    );
    cases.push({
      name: 'partial_publication_create_failure',
      pass: true,
      injectedAfterPreparedPublications: 3,
      finalCounts: counts,
      auditCount: 0,
    });
  }, 180000);

  it('rolls back all preparation when final immutable publication verification fails', async () => {
    const name = await clone(base);
    const counts = await injectedFailure(
      name,
      `create function f3_inject_verify() returns trigger language plpgsql as $$begin if NEW.test_id='test.gate7.honor-of-kings.main' then NEW.notes='ISOLATED_INVALID_BINDING'; end if; return NEW; end$$; create trigger f3_inject_verify before insert on studio_publications for each row execute function f3_inject_verify()`,
      'STOP_F3_VERIFY_FAILED',
    );
    cases.push({
      name: 'preparation_verify_failure',
      pass: true,
      finalCounts: counts,
      activePointers: 0,
    });
  }, 180000);

  it('rejects pre-activation draft drift and preserves the resulting state without any activation writes', async () => {
    const name = await clone(prepared);
    const persistence = createPostgresStudioPersistence({ databaseUrl: appUrl(name) });
    try {
      const question = (await persistence.readSnapshot()).questions[0];
      await new StudioAuthoringService({ persistence }).execute(
        actor,
        studioCommandSchema.parse({
          action: 'updateQuestion',
          id: question.id,
          expectedRevision: question.revision,
          value: {
            stableKey: question.stableKey,
            sortOrder: question.sortOrder,
            type: question.type,
            prompt: question.prompt + ' disposable drift',
            context: question.context,
            helperText: question.helperText,
            required: question.required,
            questionWeight: question.questionWeight,
            presentation: question.presentation,
          },
        }),
      );
    } finally {
      await persistence.close();
    }
    const before = await state(name);
    await expect(executeF3(execution(name, 'activate'), 'activate')).rejects.toMatchObject({
      code: 'STOP_F3_VERIFY_FAILED',
    });
    const after = await assertUnchanged(name, before);
    expect(after.counts.currentPublications).toBe(0);
    cases.push({ name: 'pre_activation_verify_failure', pass: true, writes: 0, activePointers: 0 });
  });

  it('rolls back a real fourth-pointer activation failure; a fresh status proves the final zero state', async () => {
    const name = await clone(prepared);
    const sql = sqlFor(name);
    await sql`create sequence f3_activation_reached`;
    await sql`grant usage,select on sequence f3_activation_reached to gate14c_f3_app`;
    await sql.unsafe(
      `create function f3_inject_activation() returns trigger language plpgsql as $$begin if NEW.test_id='test.gate7.honor-of-kings.main' then if (select count(*) from studio_current_publications) != 3 then raise exception 'BAD_FAILURE_LOCATION'; end if; perform nextval('f3_activation_reached'); raise exception 'ISOLATED_ACTIVATION_FAILURE'; end if; return NEW; end$$; create trigger f3_inject_activation before insert on studio_current_publications for each row execute function f3_inject_activation()`,
    );
    await close(sql);
    const before = await state(name);
    const result = await cli(name, 'activate', 'activation-failure');
    expect(result.code).toBe(2);
    expect(result.receipt.observed.status).toBe('PREPARED');
    expect(result.receipt.observed.currentPublicationPointerCount).toBe(0);
    await assertUnchanged(name, before);
    const repair = sqlFor(name);
    expect((await repair`select is_called from f3_activation_reached`)[0].is_called).toBe(true);
    await repair`drop trigger f3_inject_activation on studio_current_publications`;
    await close(repair);
    const retry = await cli(name, 'activate', 'activation-retry');
    expect(retry.code, retry.output).toBe(0);
    expect(retry.receipt.result.currentPublicationPointerCount).toBe(6);
    expect(retry.receipt.result.counts.publications).toBe(6);
    cases.push({
      name: 'partial_activation_failure',
      pass: true,
      injectedAfterPointers: 3,
      finalPointers: 0,
      freshConnectionStatus: 'PREPARED',
      retryAfterKnownRollback: 'ACTIVE_SAME_SIX_PUBLICATIONS',
    });
  }, 120000);

  it('keeps external readers at zero through all six uncommitted activations and rejects a competing writer', async () => {
    const name = await clone(prepared);
    const observer = sqlFor(name);
    await executeF3(execution(name, 'activate'), 'activate', async (stage) => {
      if (stage === 'VERIFY') {
        await observer`set lock_timeout='250ms'`;
        await expect(
          observer`update studio_tests set subtitle='ISOLATED_RACE' where id='test.gate7.three-kingdoms.main'`,
        ).rejects.toMatchObject({ code: '55P03' });
      }
      if (stage === 'ACTIVATE')
        expect(
          Number((await observer`select count(*) from studio_current_publications`)[0].count),
        ).toBe(0);
    });
    expect(
      Number((await observer`select count(*) from studio_current_publications`)[0].count),
    ).toBe(6);
    await close(observer);
    cases.push({
      name: 'atomic_visibility_and_competing_writer',
      pass: true,
      visibleBeforeCommit: 0,
      visibleAfterCommit: 6,
      concurrentWriteBlocked: true,
    });
  }, 180000);

  it('safely rejects repeated identical input without creating duplicate content, versions or publications', async () => {
    const name = await clone(active);
    const before = await state(name);
    expect((await cli(name, 'prepare', 'repeat-prepare')).code).toBe(2);
    expect((await cli(name, 'activate', 'repeat-activate')).code).toBe(2);
    await assertUnchanged(name, before);
    const preparedName = await clone(prepared);
    const preparedBefore = await state(preparedName);
    await expect(executeF3(execution(preparedName, 'prepare'), 'prepare')).rejects.toMatchObject({
      code: 'STOP_EXISTING_PRODUCTION_CONTENT',
    });
    await assertUnchanged(preparedName, preparedBefore);
    cases.push({
      name: 'idempotency_safe_reject',
      pass: true,
      duplicateRows: 0,
      duplicateVersions: 0,
      duplicatePublications: 0,
      writes: 0,
    });
  }, 120000);

  it('uses the formal offline service atomically, preserves immutable history and closes the public catalog', async () => {
    const name = await clone(active);
    const before = await state(name);
    const result = await cli(name, 'offline', 'offline-success');
    expect(result.code, result.output).toBe(0);
    const after = await state(name);
    expect(after.counts.currentPublications).toBe(0);
    for (const key of [
      'publications',
      'testVersions',
      'modelVersions',
      'resultTemplateVersions',
    ] as const)
      expect(f3Digest(after.snapshot[key])).toBe(f3Digest(before.snapshot[key]));
    expect(result.receipt.result.catalogCount).toBe(0);
    cases.push({
      name: 'formal_offline_recovery',
      pass: true,
      activePointers: 0,
      catalogCount: 0,
      immutableHistoryUnchanged: true,
    });
  });

  it('rolls back a real partial offline failure and retains all six active pointers', async () => {
    const name = await clone(active);
    const sql = sqlFor(name);
    await sql`create sequence f3_offline_reached`;
    await sql`grant usage,select on sequence f3_offline_reached to gate14c_f3_app`;
    await sql.unsafe(
      `create function f3_inject_offline() returns trigger language plpgsql as $$begin if NEW.id='test.gate7.honor-of-kings.main' and NEW.status='offline' then perform nextval('f3_offline_reached'); raise exception 'ISOLATED_OFFLINE_FAILURE'; end if; return NEW; end$$; create trigger f3_inject_offline before update on studio_tests for each row execute function f3_inject_offline()`,
    );
    await close(sql);
    const before = await state(name);
    const result = await cli(name, 'offline', 'offline-failure');
    expect(result.code).toBe(2);
    expect(result.receipt.observed.status).toBe('ACTIVE');
    expect(result.receipt.observed.currentPublicationPointerCount).toBe(6);
    await assertUnchanged(name, before);
    const marker = sqlFor(name);
    expect((await marker`select is_called from f3_offline_reached`)[0].is_called).toBe(true);
    await close(marker);
    cases.push({
      name: 'partial_offline_failure',
      pass: true,
      finalPointers: 6,
      freshConnectionStatus: 'ACTIVE',
      immutableHistoryUnchanged: true,
    });
  });
});

// Packaging-only tests reuse the accepted publication proof without opening PostgreSQL.
const buildContractModule = import(
  pathToFileURL(resolve('scripts/gate-14c/build-f3-candidate.mjs')).href
);
const sourceFixtureFile = process.env.GATE14C_BUILD_SOURCE_FIXTURE;
const sourceSuite = sourceFixtureFile ? describe : describe.skip;
sourceSuite('Gate14C versioned build source contract', () => {
  let packaging: Awaited<typeof buildContractModule>;
  let fixture: {
    repository: string;
    sourceCommit: string;
    driftCommit: string;
    extraCommit: string;
    sourceManifest: string;
    sourceSha256: string;
    frozenFile: string;
    candidateRuntime: string;
    formalRoot: string;
  };
  let temporary: string;
  beforeAll(async () => {
    expect(enabled).toBe(false);
    fixture = JSON.parse(readFileSync(sourceFixtureFile!, 'utf8'));
    packaging = await buildContractModule;
    temporary = mkdtempSync(join(dirname(sourceFixtureFile!), 'contract-tests-'));
  });
  const options = () => ({ ...fixture, sourceKind: 'COMMIT' });

  it('admits the exact committed Git objects against the independently pinned content manifest', () => {
    const result = packaging.verifyF3BuildSource(options());
    expect(result.sourceCommit).toBe(fixture.sourceCommit);
    expect(result.sourceKind).toBe('COMMIT');
    expect(result.files.size).toBe(result.manifest.files.length);
  });
  it('admits the explicitly identified precommit review candidate without calling it a formal commit', () => {
    const result = packaging.verifyF3BuildSource({
      ...options(),
      repository: fixture.formalRoot,
      sourceKind: 'REVIEW_CANDIDATE',
      sourceCommit: packaging.F3_BUILD_BASE,
    });
    expect(result.sourceKind).toBe('REVIEW_CANDIDATE');
  });
  it('requires a full explicit commit instead of HEAD or a branch selector', () => {
    expect(() => packaging.verifyF3BuildSource({ ...options(), sourceCommit: 'HEAD' })).toThrow(
      'STOP_EXPLICIT_SOURCE_COMMIT_REQUIRED',
    );
  });
  it('rejects an unknown commit', () => {
    expect(() =>
      packaging.verifyF3BuildSource({ ...options(), sourceCommit: 'f'.repeat(40) }),
    ).toThrow('STOP_SOURCE_COMMIT_UNAVAILABLE');
  });
  it('rejects the baseline commit that has not adopted the reviewed files', () => {
    expect(() =>
      packaging.verifyF3BuildSource({ ...options(), sourceCommit: packaging.F3_BUILD_BASE }),
    ).toThrow('STOP_VERSIONED_SOURCE_CONTENT_MISMATCH');
  });
  it('rejects a manifest whose hash differs from the explicit review identity', () => {
    expect(() =>
      packaging.verifyF3BuildSource({ ...options(), sourceSha256: '0'.repeat(64) }),
    ).toThrow('STOP_SOURCE_MANIFEST_HASH_MISMATCH');
  });
  it('rejects committed source drift inside the nine-path adoption scope', () => {
    expect(() =>
      packaging.verifyF3BuildSource({ ...options(), sourceCommit: fixture.driftCommit }),
    ).toThrow('STOP_VERSIONED_SOURCE_CONTENT_MISMATCH');
  });
  it('rejects unknown committed changes outside the nine-path adoption scope', () => {
    expect(() =>
      packaging.verifyF3BuildSource({ ...options(), sourceCommit: fixture.extraCommit }),
    ).toThrow('STOP_UNREVIEWED_COMMIT_CHANGE');
  });
  it('rejects frozen snapshot drift', () => {
    const altered = join(temporary, 'altered-frozen.json');
    writeFileSync(altered, Buffer.concat([readFileSync(fixture.frozenFile), Buffer.from('\n')]), {
      flag: 'wx',
    });
    expect(() => packaging.verifyF3BuildSource({ ...options(), frozenFile: altered })).toThrow(
      'STOP_F3_INPUT_DRIFT',
    );
  });
  it('checks all seven canonical hashes and rejects a real canonical byte drift', () => {
    const result = packaging.verifyF3BuildSource(options());
    const frozenContract = packaging.verifyF3FrozenInputs(result.files, fixture.frozenFile);
    expect(frozenContract.inputs).toHaveLength(7);
    expect(frozenContract.counts).toMatchObject({
      worlds: 6,
      questions: 100,
      options: 325,
      characters: 136,
      resultTemplates: 136,
      globalDimensions: 8,
    });
    const changed = new Map<string, { mode: string; bytes: Buffer }>(result.files);
    const name = frozenContract.inputs[0].path;
    changed.set(name, { ...changed.get(name)!, bytes: Buffer.from('canonical drift') });
    expect(() => packaging.verifyF3FrozenInputs(changed, fixture.frozenFile)).toThrow(
      'STOP_F3_INPUT_DRIFT',
    );
  });
  it('rejects a modified frozen-input contract rather than trusting replacement hashes', () => {
    const result = packaging.verifyF3BuildSource(options());
    const changed = new Map<string, { mode: string; bytes: Buffer }>(result.files);
    const name = 'scripts/gate-14c/f3-input-contract.json';
    changed.set(name, { ...changed.get(name)!, bytes: Buffer.from('{}') });
    expect(() => packaging.verifyF3FrozenInputs(changed, fixture.frozenFile)).toThrow(
      'STOP_F3_INPUT_CONTRACT_DRIFT',
    );
  });
  it('has a complete runtime manifest and refuses both changed and undeclared files', () => {
    const manifest = packaging.verifyF3Runtime(fixture.candidateRuntime);
    expect(manifest.sourceKind).toBe('REVIEW_CANDIDATE');
    expect(manifest.sourceSha256).toBe(fixture.sourceSha256);
    const copied = join(temporary, 'tampered-runtime');
    cpSync(fixture.candidateRuntime, copied, { recursive: true, errorOnExist: true });
    writeFileSync(join(copied, 'unexpected.txt'), 'unapproved', { flag: 'wx' });
    expect(() => packaging.verifyF3Runtime(copied)).toThrow('STOP_RUNTIME_MANIFEST_MISMATCH');
    const changedCli = join(temporary, 'changed-cli-runtime');
    cpSync(fixture.candidateRuntime, changedCli, { recursive: true, errorOnExist: true });
    writeFileSync(join(changedCli, 'scripts/gate-14c/f3-publication.mjs'), 'changed');
    expect(() => packaging.verifyF3Runtime(changedCli)).toThrow('STOP_RUNTIME_MANIFEST_MISMATCH');
  });
  it('refuses to overwrite an existing runtime output', async () => {
    await expect(
      packaging.buildF3Candidate({ ...options(), output: fixture.candidateRuntime }),
    ).rejects.toThrow('STOP_OUTPUT_EXISTS');
  });
});
