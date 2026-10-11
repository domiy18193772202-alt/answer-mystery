import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Sql } from 'postgres';
import {
  ContentPackService,
  PublishedContentService,
  StudioAuthService,
  StudioPublicationService,
  publishedSnapshots,
  testGraphFromSnapshot,
} from '../../packages/application/src';
import { createPostgresStudioPersistence } from '../../packages/database/src/postgres/studio-connection';
import type { StudioAuthoringSnapshot, StudioPersistence } from '../../packages/domain/src';
import type { StudioIdentityTrust } from '../../packages/application/src/studio-identity';
import { productionMigrationPreflight } from '../../packages/database/scripts/migration-preflight.mjs';
import {
  applyGate8F3Calibration,
  type Gate8F3CalibrationBundle,
} from '../gate-8-f3/content-fixtures';
import contract from './f3-input-contract.json';

export const F3_SHA256 = contract.frozenSha256;
export type F3Action = 'precheck' | 'prepare' | 'verify' | 'activate' | 'offline' | 'status';
export type F3Stage =
  'PRECHECK' | 'IMPORT' | 'CALIBRATION' | 'PUBLICATION_CREATE' | 'VERIFY' | 'ACTIVATE' | 'OFFLINE';
export interface F3Approval {
  environment: 'PRODUCTION' | 'DISPOSABLE';
  changeId: string;
  frozenSha256: string;
  candidateCliSha256: string;
  expectedOwnerId: string;
  expiresAt: string;
  authorizedActions: F3Action[];
  target: {
    instanceId: string;
    machineIdSha256: string;
    database: string;
    role: string;
    host: string;
    port: number;
  };
  contentAcceptanceRef: string;
  a3ApprovalRef: string;
  backupSha256: string;
  closedIngressConfirmed: boolean;
}
export interface F3Execution {
  kind: 'PRODUCTION' | 'DISPOSABLE';
  databaseUrl: string;
  environment: string;
  inputRoot: string;
  frozenPath: string;
  token: string;
  identity: StudioIdentityTrust | null;
  approval: F3Approval;
  confirmation: string;
  machineIdSha256: string;
  instanceId: string;
}
export class F3Stop extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'F3Stop';
  }
}
function requireCondition(value: unknown, code: string): asserts value {
  if (!value) throw new F3Stop(code);
}
export function f3Digest(value: unknown): string {
  return createHash('sha256')
    .update(typeof value === 'string' ? value : stable(value))
    .digest('hex');
}
function stable(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  return `{${Object.entries(value)
    .filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, item]) => `${JSON.stringify(key)}:${stable(item)}`)
    .join(',')}}`;
}
// Exactly the frozen comparison policy: reorder only unordered mapping/weight sets.
export function normalizeF3Snapshots(input: ReturnType<typeof publishedSnapshots>) {
  const result = structuredClone(input);
  return {
    ...result,
    model: {
      ...result.model,
      optionWeights: [...result.model.optionWeights].sort((a, b) =>
        `${a.optionId}|${a.dimensionId}`.localeCompare(`${b.optionId}|${b.dimensionId}`),
      ),
    },
    result: {
      ...result.result,
      templates: [...result.result.templates].sort((a, b) =>
        a.characterId.localeCompare(b.characterId),
      ),
    },
  };
}
export function assertF3Target(execution: F3Execution, action: F3Action) {
  const { approval } = execution;
  let url: URL;
  try {
    url = new URL(execution.databaseUrl);
  } catch {
    throw new F3Stop('STOP_TARGET_MISMATCH');
  }
  const isProduction = execution.kind === 'PRODUCTION';
  const database = decodeURIComponent(url.pathname.slice(1));
  const expectedPort = isProduction ? 5432 : 55441;
  const expectedRole = isProduction ? 'answer_mystery_app' : 'gate14c_f3_app';
  requireCondition(
    ['postgres:', 'postgresql:'].includes(url.protocol) &&
      url.hostname === '127.0.0.1' &&
      Number(url.port || 5432) === expectedPort &&
      url.username === expectedRole &&
      (isProduction
        ? database === 'answer_mystery' && !!url.password
        : /^answer_mystery_gate14c_f3_[a-f0-9]{16}$/.test(database)) &&
      !url.hash &&
      url.searchParams.getAll('sslmode').length === 1 &&
      url.searchParams.get('sslmode') === 'disable' &&
      [...url.searchParams.keys()].every((key) => key === 'sslmode') &&
      execution.environment === (isProduction ? 'PRODUCTION' : 'TEST'),
    'STOP_TARGET_MISMATCH',
  );
  requireCondition(
    /^[a-f0-9]{64}$/.test(approval.candidateCliSha256) &&
      approval.environment === execution.kind &&
      approval.frozenSha256 === F3_SHA256 &&
      /^[a-z0-9][a-z0-9-]{7,79}$/.test(approval.changeId) &&
      approval.authorizedActions.includes(action) &&
      Number.isFinite(Date.parse(approval.expiresAt)) &&
      Date.parse(approval.expiresAt) > Date.now() &&
      Date.parse(approval.expiresAt) < Date.now() + 24 * 60 * 60 * 1000 &&
      approval.target.database === database &&
      approval.target.role === expectedRole &&
      approval.target.host === '127.0.0.1' &&
      approval.target.port === expectedPort &&
      approval.target.machineIdSha256 === execution.machineIdSha256 &&
      approval.target.instanceId === execution.instanceId &&
      approval.closedIngressConfirmed === true &&
      /^[a-f0-9]{64}$/.test(approval.backupSha256) &&
      approval.contentAcceptanceRef &&
      approval.a3ApprovalRef,
    'STOP_AUTHORIZATION_MISMATCH',
  );
  if (isProduction)
    requireCondition(
      process.platform === 'linux' &&
        execution.instanceId === 'ins-r77nt8lp' &&
        /^[a-f0-9]{64}$/.test(execution.machineIdSha256) &&
        approval.expectedOwnerId === 'owner-primary' &&
        !!execution.identity &&
        !/DISPOSABLE|SYNTHETIC|PLACEHOLDER|PENDING|UNKNOWN/i.test(
          `${approval.contentAcceptanceRef} ${approval.a3ApprovalRef}`,
        ),
      'STOP_PRODUCTION_IDENTITY_MISMATCH',
    );
  else
    requireCondition(
      execution.instanceId === 'DISPOSABLE-LOCAL-55441' &&
        execution.machineIdSha256 === 'DISPOSABLE-LOCAL-55441' &&
        approval.expectedOwnerId === 'gate14c-f3-validation-owner',
      'STOP_DISPOSABLE_IDENTITY_MISMATCH',
    );
  requireCondition(/^[A-Za-z0-9_-]{43}$/.test(execution.token), 'STOP_SESSION_REQUIRED');
  const confirm = ['prepare', 'activate', 'offline'].includes(action)
    ? `F3_${action.toUpperCase()}:${F3_SHA256}:${approval.changeId}`
    : '';
  requireCondition(execution.confirmation === confirm, 'STOP_EXPLICIT_ACTION_REQUIRED');
}
export function loadFrozenF3(inputRoot: string, frozenPath: string) {
  const lockedFile = (path: string) => {
    try {
      return readFileSync(path);
    } catch {
      throw new F3Stop('STOP_F3_INPUT_DRIFT');
    }
  };
  const frozenBytes = lockedFile(frozenPath);
  requireCondition(
    createHash('sha256').update(frozenBytes).digest('hex') === F3_SHA256,
    'STOP_F3_INPUT_DRIFT',
  );
  const canonical = contract.inputs.map((input) => {
    const bytes = lockedFile(join(inputRoot, input.path)).toString('utf8').replaceAll('\r\n', '\n');
    requireCondition(f3Digest(bytes) === input.sha256, 'STOP_F3_INPUT_DRIFT');
    return JSON.parse(bytes);
  });
  const frozen = JSON.parse(frozenBytes.toString('utf8'));
  requireCondition(
    frozen.publications.length === 6 &&
      frozen.publications.every(
        (item: {
          worldKey: string;
          payloadSha256: string;
          snapshots: ReturnType<typeof publishedSnapshots>;
        }) =>
          contract.publications.some(
            (expected) =>
              expected.worldKey === item.worldKey &&
              expected.payloadSha256 === item.payloadSha256 &&
              f3Digest(normalizeF3Snapshots(item.snapshots)) === expected.payloadSha256,
          ),
      ),
    'STOP_F3_INPUT_DRIFT',
  );
  return { calibration: canonical[0] as Gate8F3CalibrationBundle, packs: canonical.slice(1) };
}
export function f3Counts(snapshot: StudioAuthoringSnapshot) {
  return Object.fromEntries(
    Object.entries(snapshot).map(([key, rows]) => [key, rows.length]),
  ) as Record<string, number>;
}
function notes(changeId: string) {
  return `F3:${F3_SHA256};changeId=${changeId};phase=PREPARED`;
}
function idempotencyKey(changeId: string, worldKey: string) {
  return `f3:${changeId}:${F3_SHA256}:${worldKey}`;
}
function assertCold(snapshot: StudioAuthoringSnapshot) {
  requireCondition(
    Object.values(f3Counts(snapshot)).every((count) => count === 0),
    'STOP_EXISTING_PRODUCTION_CONTENT',
  );
}
function assertPrepared(
  snapshot: StudioAuthoringSnapshot,
  changeId: string,
  ownerId: string,
  state: 'prepared' | 'active' | 'offline',
) {
  const expected = contract.counts;
  for (const [key, count] of Object.entries(expected))
    requireCondition(f3Counts(snapshot)[key] === count, 'STOP_F3_VERIFY_FAILED');
  requireCondition(
    snapshot.contentPackImports.length === 6 &&
      snapshot.canonicalImports.length === 0 &&
      snapshot.currentPublications.length === (state === 'active' ? 6 : 0),
    'STOP_F3_VERIFY_FAILED',
  );
  const actual = contract.publications.map((expected) => {
    const publication = snapshot.publications.find(
      (item) =>
        item.testId === expected.testId &&
        item.idempotencyKey === idempotencyKey(changeId, expected.worldKey),
    );
    const test = snapshot.tests.find((item) => item.id === expected.testId);
    const versions = {
      test: snapshot.testVersions.find((item) => item.id === publication?.testVersionId),
      model: snapshot.modelVersions.find((item) => item.id === publication?.modelVersionId),
      result: snapshot.resultTemplateVersions.find(
        (item) => item.id === publication?.resultTemplateVersionId,
      ),
    };
    requireCondition(
      publication &&
        test &&
        versions.test &&
        versions.model &&
        versions.result &&
        publication.publishedBy === ownerId &&
        publication.notes === notes(changeId) &&
        publication.status === 'published' &&
        [versions.test, versions.model, versions.result].every(
          (version) =>
            version.testId === test.id &&
            version.sourceDraftRevision === versions.test!.sourceDraftRevision,
        ) &&
        test.revision ===
          versions.test.sourceDraftRevision +
            (state === 'prepared' ? 1 : state === 'active' ? 2 : 3) &&
        test.status ===
          (state === 'prepared' ? 'internal' : state === 'active' ? 'published' : 'offline'),
      'STOP_F3_VERIFY_FAILED',
    );
    const payloadSha256 = f3Digest(
      normalizeF3Snapshots({
        test: versions.test.snapshot,
        model: versions.model.snapshot,
        result: versions.result.snapshot,
      }),
    );
    const graph = testGraphFromSnapshot(snapshot, test.id);
    requireCondition(
      graph &&
        payloadSha256 === expected.payloadSha256 &&
        f3Digest(normalizeF3Snapshots(publishedSnapshots(graph))) === payloadSha256 &&
        (state !== 'active' ||
          snapshot.currentPublications.some(
            (pointer) => pointer.testId === test.id && pointer.publicationId === publication.id,
          )),
      'STOP_F3_VERIFY_FAILED',
    );
    return {
      worldKey: expected.worldKey,
      testId: test.id,
      expectedRevision: test.revision,
      publicationId: publication.id,
      idempotencyKey: publication.idempotencyKey,
      versionNumber: publication.versionNumber,
      payloadSha256,
      testVersionId: versions.test.id,
      modelVersionId: versions.model.id,
      resultTemplateVersionId: versions.result.id,
    };
  });
  return actual;
}

/** One execution path for both approved production and strictly isolated validation. */
export async function executeF3(
  execution: F3Execution,
  action: F3Action,
  // Test-only failure injection, deliberately absent from the CLI argument surface.
  checkpoint?: (stage: F3Stage, persistence: StudioPersistence) => Promise<void>,
) {
  assertF3Target(execution, action);
  const input = loadFrozenF3(execution.inputRoot, execution.frozenPath); // Before opening any connection.
  const persistence = createPostgresStudioPersistence({
    databaseUrl: execution.databaseUrl,
    maximumConnections: 2,
    tlsMode: 'disable',
    applicationName: 'answer-mystery-gate14c-f3',
  });
  try {
    return await persistence.withContentPublicationTransaction(async (scoped, client) => {
      const identity =
        await client`select current_user as role, current_database() as database, inet_server_port() as port,
        host(inet_server_addr()) as host, exists(select 1 from pg_roles where pg_has_role(current_user, oid, 'MEMBER')
          and (rolsuper or rolcreatedb or rolcreaterole or rolreplication or rolbypassrls or rolname='answer_mystery_migrator')) as privileged`;
      requireCondition(
        identity[0]?.role === execution.approval.target.role &&
          identity[0]?.database === execution.approval.target.database &&
          identity[0]?.port === execution.approval.target.port &&
          identity[0]?.host === '127.0.0.1' &&
          !identity[0]?.privileged,
        'STOP_TARGET_MISMATCH',
      );
      const schema = await productionMigrationPreflight(client as unknown as Sql);
      requireCondition(
        schema.status === 'PASS' &&
          schema.current &&
          schema.CURRENT === '0018' &&
          schema.appliedMigrationCount === 19 &&
          schema.pendingCount === 0,
        'STOP_SCHEMA_MISMATCH',
      );
      const authenticated = await new StudioAuthService({
        persistence: scoped,
        environment: execution.kind === 'PRODUCTION' ? 'production' : 'test',
        mockAdminEnabled: false,
        ownerBootstrapEnabled: false,
        identity: execution.identity,
        productionAdmission: () => persistence.assertProductionAdmission(),
      }).authenticate(execution.token);
      requireCondition(
        authenticated.id === execution.approval.expectedOwnerId && authenticated.role === 'owner',
        'STOP_OWNER_SESSION_MISMATCH',
      );
      const actor = {
        ...authenticated,
        requestId: `f3:${execution.approval.changeId}:${randomUUID()}`,
      };
      const publication = new StudioPublicationService({ persistence: scoped });
      const stages: F3Stage[] = ['PRECHECK'];
      let snapshot = await scoped.readSnapshot();
      if (action === 'precheck' || action === 'prepare') assertCold(snapshot);
      await checkpoint?.('PRECHECK', scoped);
      if (action === 'prepare') {
        const importer = new ContentPackService({ persistence: scoped });
        for (const pack of input.packs)
          await importer.import(actor, pack, { createMissingWorld: true });
        stages.push('IMPORT');
        await checkpoint?.('IMPORT', scoped);
        await applyGate8F3Calibration(scoped, actor, input.calibration);
        stages.push('CALIBRATION');
        await checkpoint?.('CALIBRATION', scoped);
        snapshot = await scoped.readSnapshot();
        for (const expected of contract.publications) {
          const test = snapshot.tests.find((item) => item.id === expected.testId)!;
          await publication.publish(actor, {
            testId: test.id,
            expectedRevision: test.revision,
            idempotencyKey: idempotencyKey(execution.approval.changeId, expected.worldKey),
            notes: notes(execution.approval.changeId),
            status: 'published',
            deferActivation: true,
          });
        }
        stages.push('PUBLICATION_CREATE');
        await checkpoint?.('PUBLICATION_CREATE', scoped);
      }
      snapshot = await scoped.readSnapshot();
      const state = snapshot.currentPublications.length
        ? 'active'
        : snapshot.tests.every((test) => test.status === 'offline') && snapshot.tests.length
          ? 'offline'
          : 'prepared';
      if (action === 'precheck')
        return {
          action,
          status: 'COLD_READY',
          schema,
          counts: f3Counts(snapshot),
          stages,
          databaseWritePerformed: false,
        };
      if (action === 'status' && snapshot.tests.length === 0) {
        assertCold(snapshot);
        return {
          action,
          status: 'NONE',
          schema,
          counts: f3Counts(snapshot),
          stages,
          databaseWritePerformed: false,
        };
      }
      if (['prepare', 'verify', 'activate'].includes(action))
        requireCondition(state === 'prepared', 'STOP_EXISTING_PRODUCTION_CONTENT');
      if (action === 'offline')
        requireCondition(state === 'active', 'STOP_EXISTING_PRODUCTION_CONTENT');
      let publications = assertPrepared(snapshot, execution.approval.changeId, actor.id, state);
      stages.push('VERIFY');
      await checkpoint?.('VERIFY', scoped);
      if (action === 'activate') {
        for (const item of publications)
          await publication.activatePrepared(actor, {
            ...item,
            reason: `F3:${F3_SHA256};changeId=${execution.approval.changeId};phase=ACTIVATE`,
          });
        stages.push('ACTIVATE');
        await checkpoint?.('ACTIVATE', scoped);
      }
      if (action === 'offline') {
        for (const item of publications)
          await publication.offline(actor, {
            testId: item.testId,
            expectedRevision: item.expectedRevision,
            reason: `F3:${F3_SHA256};changeId=${execution.approval.changeId};phase=OFFLINE`,
          });
        stages.push('OFFLINE');
        await checkpoint?.('OFFLINE', scoped);
      }
      snapshot = await scoped.readSnapshot();
      const finalState =
        action === 'activate' ? 'active' : action === 'offline' ? 'offline' : state;
      publications = assertPrepared(snapshot, execution.approval.changeId, actor.id, finalState);
      const published = new PublishedContentService(scoped);
      const catalog = await published.catalog();
      requireCondition(
        catalog.length === (finalState === 'active' ? 6 : 0),
        'STOP_F3_VERIFY_FAILED',
      );
      for (const expected of contract.publications) {
        const definition = await published.find(expected.testSlug);
        requireCondition(
          finalState === 'active'
            ? definition &&
                f3Digest(
                  normalizeF3Snapshots({
                    test: definition.testVersion.snapshot,
                    model: definition.modelVersion.snapshot,
                    result: definition.resultTemplateVersion.snapshot,
                  }),
                ) === expected.payloadSha256
            : !definition,
          'STOP_F3_VERIFY_FAILED',
        );
      }
      return {
        action,
        status: finalState.toUpperCase(),
        schema,
        frozenSha256: F3_SHA256,
        changeId: execution.approval.changeId,
        actorId: actor.id,
        counts: f3Counts(snapshot),
        activeF3BatchCount: finalState === 'active' ? 1 : 0,
        currentPublicationPointerCount: snapshot.currentPublications.length,
        publications,
        catalogCount: catalog.length,
        stages,
        databaseWritePerformed: ['prepare', 'activate', 'offline'].includes(action),
      };
    });
  } finally {
    await persistence.close();
  }
}
