import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import {
  createMockAuthAdapter,
  createOpaqueTokenCodec,
  createWebCredentialAuthAdapter,
} from '@answer-mystery/auth';
import {
  createAnonymousAttemptService,
  createAnonymousRetentionService,
  createAccountLifecycleService,
  createGuestSessionService,
  createGrowthServices,
  createIdentityClaimService,
  createUserDataExportService,
  createApplicationRateLimiter,
  GATE12_PRODUCTION_ANONYMOUS_RETENTION_POLICY,
  InMemoryRateLimitStore,
  PublishedContentService,
  createUserArchiveService,
  NON_PRODUCTION_ANONYMOUS_RETENTION_POLICY,
  type RateLimitStore,
  UnavailableSharedRateLimitStore,
} from '@answer-mystery/application';
import {
  createInMemoryCloudIdentityRepositories,
  createPostgresCloudIdentityPersistence,
  createPostgresStudioPersistence,
  createPostgresGrowthPersistence,
  REQUIRED_SCHEMA_MIGRATION,
  PostgresStudioOperations,
} from '@answer-mystery/database';
import { loadServerRuntimeConfig, type ServerRuntimeConfig } from './config';
import { createProductionLogger } from './production-logging';
import {
  createWeChatIdentityService,
  DisabledWeChatIdentityProvider,
  RealWeChatIdentityProvider,
  type WeChatIdentityProvider,
} from './wechat-identity';
import productionAssets from '../../config/production-assets.json';

const DAY_MS = 24 * 60 * 60 * 1000;

function afterDays(instant: string, days: number): string {
  return new Date(Date.parse(instant) + days * DAY_MS).toISOString();
}

async function probe(work: () => void | Promise<void>): Promise<boolean> {
  try {
    await work();
    return true;
  } catch {
    return false;
  }
}

function productionAssetConfiguration(assetBaseUrl: string) {
  const entries = productionAssets as readonly unknown[];
  let expectedOrigin: string;
  try {
    expectedOrigin = new URL(assetBaseUrl).origin;
  } catch {
    return { ready: false, approvedAssetCount: 0 };
  }
  const ready = entries.every((candidate) => {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return false;
    const entry = candidate as Record<string, unknown>;
    if (
      entry.reviewStatus !== 'approved' ||
      entry.commercialUseApproved !== true ||
      typeof entry.approvalId !== 'string' ||
      typeof entry.sourceReference !== 'string' ||
      typeof entry.approvedAt !== 'string' ||
      typeof entry.approvedByReference !== 'string' ||
      typeof entry.licenseProofReference !== 'string' ||
      typeof entry.contentHash !== 'string' ||
      !/^sha256:[a-f0-9]{64}$/.test(entry.contentHash) ||
      typeof entry.remoteUrl !== 'string'
    ) {
      return false;
    }
    try {
      const remote = new URL(entry.remoteUrl);
      return remote.protocol === 'https:' && remote.origin === expectedOrigin;
    } catch {
      return false;
    }
  });
  return { ready, approvedAssetCount: ready ? entries.length : 0 };
}

export interface ServerRuntimeOverrides {
  readonly published?: PublishedContentService | null;
  readonly growth?: ReturnType<typeof createGrowthServices> | null;
  readonly wechatIdentityProvider?: WeChatIdentityProvider;
  readonly rateLimitStore?: RateLimitStore;
}

export function createServerRuntime(
  config: ServerRuntimeConfig = loadServerRuntimeConfig(),
  now: () => string = () => new Date().toISOString(),
  overrides: ServerRuntimeOverrides = {},
) {
  const repositories =
    config.persistenceProvider === 'postgres'
      ? createPostgresCloudIdentityPersistence({
          databaseUrl: config.databaseUrl!,
          tlsMode: config.databaseTlsMode,
          maximumConnections: 10,
          applicationName: 'answer-mystery-client-identity',
        })
      : createInMemoryCloudIdentityRepositories();
  const guestTokenCodec = createOpaqueTokenCodec({
    keys: config.guestTokenKeys,
    activeKeyVersion: config.guestTokenCurrentVersion,
  });
  const authTokenCodec = createOpaqueTokenCodec({
    keys: config.authTokenKeys,
    activeKeyVersion: config.authTokenCurrentVersion,
  });
  const guestSessions = createGuestSessionService({
    unitOfWork: repositories.unitOfWork,
    tokenCodec: guestTokenCodec,
    now,
    anonymousIdentityExpiresAt: (createdAt) => afterDays(createdAt, 30),
    credentialExpiresAt: (createdAt) => afterDays(createdAt, 30),
    nextId: (kind) => `${kind}-${randomUUID()}`,
  });
  const publishedPersistence =
    overrides.published === undefined && config.persistenceProvider === 'postgres'
      ? createPostgresStudioPersistence({
          databaseUrl: config.databaseUrl!,
          tlsMode: config.databaseTlsMode,
          maximumConnections: 4,
          applicationName: 'answer-mystery-client-published-content',
        })
      : null;
  const published =
    overrides.published === undefined
      ? publishedPersistence
        ? new PublishedContentService(publishedPersistence)
        : null
      : overrides.published;
  const growthPersistence =
    overrides.growth === undefined && config.persistenceProvider === 'postgres'
      ? createPostgresGrowthPersistence({
          databaseUrl: config.databaseUrl!,
          tlsMode: config.databaseTlsMode,
          maximumConnections: 6,
          applicationName: 'answer-mystery-client-growth',
        })
      : null;
  const growth =
    overrides.growth === undefined
      ? growthPersistence && published
        ? createGrowthServices({
            unitOfWork: growthPersistence.unitOfWork,
            published,
            environment: config.environment,
            now,
            paymentSecret:
              config.paymentProvider === 'mock' && config.mockAuthTokenKey
                ? createHmac('sha256', config.mockAuthTokenKey)
                    .update('gate6:mock-payment')
                    .digest()
                : null,
          })
        : null
      : overrides.growth;
  const attempts = createAnonymousAttemptService({
    unitOfWork: repositories.unitOfWork,
    now,
    anonymousIdentityExpiresAt: (createdAt) => afterDays(createdAt, 30),
    nextId: (kind) => `${kind}-${randomUUID()}`,
    publishedContent: published ?? undefined,
  });
  const mockAuth = config.mockAuthTokenKey
    ? createMockAuthAdapter({
        environment: config.environment,
        unitOfWork: repositories.unitOfWork,
        tokenCodec: createOpaqueTokenCodec({
          keys: [{ version: 'mock-auth-session-v1', secret: config.mockAuthTokenKey }],
          activeKeyVersion: 'mock-auth-session-v1',
          randomBytes,
        }),
        now,
        sessionExpiresAt: (createdAt) => afterDays(createdAt, 1),
        nextId: (kind) => `${kind}-${randomUUID()}`,
      })
    : null;
  const webCredentialAuth =
    config.webCredentialAuthEnabled && config.webCredentialPepper
      ? createWebCredentialAuthAdapter({
          unitOfWork: repositories.unitOfWork,
          tokenCodec: authTokenCodec,
          credentialPepper: config.webCredentialPepper,
          now,
          sessionExpiresAt: (createdAt) => afterDays(createdAt, 30),
          nextId: (kind) => `${kind}-${randomUUID()}`,
        })
      : null;
  const claims = createIdentityClaimService({
    unitOfWork: repositories.unitOfWork,
    guestSessions,
    now,
    nextId: (kind) => `${kind}-${randomUUID()}`,
  });
  const wechatIdentityProvider =
    overrides.wechatIdentityProvider ??
    (config.wechatLoginEnabled
      ? new RealWeChatIdentityProvider({
          appId: config.wechatAppId!,
          appSecret: config.wechatAppSecret!,
        })
      : new DisabledWeChatIdentityProvider());
  const wechatIdentity = createWeChatIdentityService({
    provider: wechatIdentityProvider,
    unitOfWork: repositories.unitOfWork,
    tokenCodec: authTokenCodec,
    now,
    sessionExpiresAt: (createdAt) => afterDays(createdAt, 30),
    nextId: (kind) => `${kind}-${randomUUID()}`,
  });
  const accountLifecycle = createAccountLifecycleService({
    persistence: repositories.accountLifecycle,
    authority: wechatIdentity,
    now,
  });
  const webAccountLifecycle = webCredentialAuth
    ? createAccountLifecycleService({
        persistence: repositories.accountLifecycle,
        authority: webCredentialAuth,
        now,
      })
    : null;
  const retentionPolicy =
    config.answerMysteryEnvironment === 'PRODUCTION'
      ? GATE12_PRODUCTION_ANONYMOUS_RETENTION_POLICY
      : NON_PRODUCTION_ANONYMOUS_RETENTION_POLICY;
  const retention = createAnonymousRetentionService({
    unitOfWork: repositories.unitOfWork,
    policy: retentionPolicy,
    now,
  });
  const archive = createUserArchiveService(repositories.unitOfWork);
  const dataExport = createUserDataExportService({ reader: repositories.dataExport, now });
  const rateLimitStore =
    overrides.rateLimitStore ??
    (config.rateLimitStoreProvider === 'postgres'
      ? 'rateLimitStore' in repositories
        ? repositories.rateLimitStore
        : new UnavailableSharedRateLimitStore()
      : config.rateLimitStoreProvider === 'shared'
        ? new UnavailableSharedRateLimitStore()
        : new InMemoryRateLimitStore());
  const rateLimiter = createApplicationRateLimiter({ store: rateLimitStore });
  const logger = createProductionLogger(config.logLevel);
  return {
    config,
    repositories,
    guestSessions,
    attempts,
    mockAuth,
    webCredentialAuth,
    claims,
    wechatIdentity,
    accountLifecycle,
    webAccountLifecycle,
    retention,
    archive,
    dataExport,
    rateLimiter,
    logger,
    published,
    growth,
    operationsV2:
      config.persistenceProvider === 'postgres'
        ? new PostgresStudioOperations({
            databaseUrl: config.databaseUrl!,
            tlsMode: config.databaseTlsMode,
          })
        : null,
    async readiness() {
      const releaseEnvironment =
        config.answerMysteryEnvironment === 'STAGING_FUTURE' ||
        config.answerMysteryEnvironment === 'PRODUCTION_FUTURE' ||
        config.answerMysteryEnvironment === 'PRODUCTION';
      const corePersistenceReady = await probe(async () => {
        if ('ping' in repositories) await repositories.ping();
      });
      const schemaCompatibility =
        'schemaCompatibility' in repositories
          ? await repositories.schemaCompatibility().catch(() => ({
              compatible: false,
              requiredMigrationTag: REQUIRED_SCHEMA_MIGRATION.requiredMigrationTag,
              requiredMigrationTimestamp: REQUIRED_SCHEMA_MIGRATION.requiredMigrationTimestamp,
              currentMigrationTimestamp: null,
              appliedMigrationCount: 0,
            }))
          : {
              compatible: !releaseEnvironment,
              requiredMigrationTag: REQUIRED_SCHEMA_MIGRATION.requiredMigrationTag,
              requiredMigrationTimestamp: REQUIRED_SCHEMA_MIGRATION.requiredMigrationTimestamp,
              currentMigrationTimestamp: null,
              appliedMigrationCount: 0,
            };
      const publishedPersistenceReady =
        published !== null &&
        (publishedPersistence === null || (await probe(() => publishedPersistence.ping())));
      const growthPersistenceReady =
        growth !== null &&
        (growthPersistence === null || (await probe(() => growthPersistence.ping())));
      const rateLimitStore = await rateLimiter.readiness();
      const sharedRateLimitRequired =
        config.answerMysteryEnvironment === 'PRODUCTION' ||
        config.instanceCount > 1 ||
        config.distributedMode;
      const multiInstanceRateLimitReady =
        !sharedRateLimitRequired || (rateLimitStore.ready && rateLimitStore.shared);
      const webCredentialIdentityReady =
        config.webCredentialAuthEnabled && webCredentialAuth !== null;
      const wechatIdentityReady =
        config.wechatLoginEnabled && wechatIdentity.providerKind !== 'disabled';
      const identityProviderReady =
        !releaseEnvironment || webCredentialIdentityReady || wechatIdentityReady;
      const assetConfiguration = productionAssetConfiguration(config.assetBaseUrl);
      const requiredEnvironmentReady =
        !releaseEnvironment || config.persistenceProvider === 'postgres';
      const buildMetadataReady =
        config.answerMysteryEnvironment !== 'PRODUCTION' ||
        Boolean(
          config.buildVersion &&
          config.buildTime &&
          (config.buildCommit || (config.baseCommit && config.sourceSnapshotSha256)),
        );
      const retentionPolicyReady =
        config.answerMysteryEnvironment !== 'PRODUCTION' ||
        retentionPolicy.label === 'GATE 12 PRODUCTION';
      const ready =
        corePersistenceReady &&
        rateLimitStore.ready &&
        multiInstanceRateLimitReady &&
        assetConfiguration.ready &&
        requiredEnvironmentReady &&
        retentionPolicyReady &&
        buildMetadataReady &&
        (!releaseEnvironment ||
          (schemaCompatibility.compatible &&
            publishedPersistenceReady &&
            growthPersistenceReady &&
            identityProviderReady));
      return {
        ready,
        persistence: corePersistenceReady ? config.persistenceProvider : ('unavailable' as const),
        publishedContent: publishedPersistenceReady,
        webCredentialIdentity: webCredentialIdentityReady ? 'configured' : 'disabled',
        wechatIdentity: config.wechatLoginEnabled ? 'configured' : 'disabled',
        checks: {
          corePersistence: {
            ready: corePersistenceReady,
            provider: config.persistenceProvider,
          },
          schemaCompatibility,
          publishedPersistence: { ready: publishedPersistenceReady },
          growthPersistence: { ready: growthPersistenceReady },
          identityProvider: {
            ready: identityProviderReady,
            kind: webCredentialIdentityReady
              ? ('web_credentials' as const)
              : wechatIdentity.providerKind,
            liveProbePerformed: false,
          },
          webCredentialIdentity: {
            ready: webCredentialIdentityReady,
            enabled: config.webCredentialAuthEnabled,
          },
          wechatIdentity: {
            ready: wechatIdentityReady,
            enabled: config.wechatLoginEnabled,
            kind: wechatIdentity.providerKind,
          },
          rateLimitStore,
          multiInstanceRateLimit: {
            ready: multiInstanceRateLimitReady,
            required: sharedRateLimitRequired,
            configuredInstanceCount: config.instanceCount,
            distributedMode: config.distributedMode,
          },
          assetConfiguration,
          requiredEnvironment: { ready: requiredEnvironmentReady },
          retentionPolicy: {
            ready: retentionPolicyReady,
            label: retentionPolicy.label,
          },
          buildMetadata: {
            ready: buildMetadataReady,
            version: config.buildVersion,
            commit: config.buildCommit,
            builtAt: config.buildTime,
          },
        },
      };
    },
    async assertProductionStartupReady() {
      if (config.answerMysteryEnvironment !== 'PRODUCTION') return;
      const status = await this.readiness();
      if (!status.ready) {
        logger.record('error', 'production_startup_readiness_failed', {
          failedChecks: Object.entries(status.checks)
            .filter(
              ([, value]) =>
                ('ready' in value && value.ready === false) ||
                ('compatible' in value && value.compatible === false),
            )
            .map(([name]) => name),
        });
        await logger.flush();
        throw new Error('PRODUCTION_STARTUP_READINESS_FAILED');
      }
      logger.record('info', 'production_startup_readiness_passed');
      await logger.flush();
    },
    reset() {
      if ('reset' in repositories) repositories.reset();
      mockAuth?.reset();
      rateLimiter.reset();
    },
    async close() {
      const closures: Promise<unknown>[] = [Promise.resolve(rateLimiter.close())];
      if ('close' in repositories) closures.push(repositories.close());
      if (publishedPersistence) closures.push(publishedPersistence.close());
      if (growthPersistence) closures.push(growthPersistence.close());
      const outcomes = await Promise.allSettled(closures);
      await logger.flush();
      const failures = outcomes
        .filter((outcome): outcome is PromiseRejectedResult => outcome.status === 'rejected')
        .map((outcome) => outcome.reason);
      if (failures.length) throw new AggregateError(failures, 'Runtime resources failed to close');
    },
  };
}

export type ServerRuntime = ReturnType<typeof createServerRuntime>;

const runtimeGlobal = globalThis as typeof globalThis & {
  __answerMysteryGate3CMegaRuntime?: ServerRuntime;
};

export function getServerRuntime(): ServerRuntime {
  runtimeGlobal.__answerMysteryGate3CMegaRuntime ??= createServerRuntime();
  return runtimeGlobal.__answerMysteryGate3CMegaRuntime;
}

export function resetServerRuntimeForTests(): void {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('The Gate 3C-R1 runtime cannot be reset in production');
  }
  const runtime = runtimeGlobal.__answerMysteryGate3CMegaRuntime;
  if (runtime?.config.persistenceProvider === 'postgres') {
    throw new Error('Use closeServerRuntimeForTests for a PostgreSQL runtime');
  }
  runtime?.reset();
  delete runtimeGlobal.__answerMysteryGate3CMegaRuntime;
}

export function installServerRuntimeForTests(runtime: ServerRuntime): void {
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'The server runtime cannot be replaced through the test boundary in production',
    );
  }
  if (runtimeGlobal.__answerMysteryGate3CMegaRuntime) {
    throw new Error('Reset the current server runtime before installing a test runtime');
  }
  runtimeGlobal.__answerMysteryGate3CMegaRuntime = runtime;
}

/**
 * Hosting adapters call this after they stop accepting new requests and drain
 * in-flight work. Next.js owns the HTTP listener, so this boundary only closes
 * Answer Mystery resources (database pools, rate-limit store, and log sink).
 */
export async function closeServerRuntime(): Promise<void> {
  const runtime = runtimeGlobal.__answerMysteryGate3CMegaRuntime;
  delete runtimeGlobal.__answerMysteryGate3CMegaRuntime;
  await runtime?.close();
}

export async function closeServerRuntimeForTests(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('The Gate 3C runtime cannot be closed through the test boundary in production');
  }
  await closeServerRuntime();
}
