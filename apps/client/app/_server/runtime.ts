import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { createMockAuthAdapter, createOpaqueTokenCodec } from '@answer-mystery/auth';
import {
  createAnonymousAttemptService,
  createAnonymousRetentionService,
  createGuestSessionService,
  createGrowthServices,
  createIdentityClaimService,
  createInMemoryApplicationRateLimiter,
  PublishedContentService,
  createUserArchiveService,
  NON_PRODUCTION_ANONYMOUS_RETENTION_POLICY,
} from '@answer-mystery/application';
import {
  createInMemoryCloudIdentityRepositories,
  createPostgresCloudIdentityPersistence,
  createPostgresStudioPersistence,
  createPostgresGrowthPersistence,
} from '@answer-mystery/database';
import { loadServerRuntimeConfig, type ServerRuntimeConfig } from './config';

const DAY_MS = 24 * 60 * 60 * 1000;

function afterDays(instant: string, days: number): string {
  return new Date(Date.parse(instant) + days * DAY_MS).toISOString();
}

interface ServerRuntimeOverrides {
  readonly published?: PublishedContentService | null;
  readonly growth?: ReturnType<typeof createGrowthServices> | null;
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
          maximumConnections: 10,
          applicationName: 'answer-mystery-client-gate3c',
        })
      : createInMemoryCloudIdentityRepositories();
  const guestTokenCodec = createOpaqueTokenCodec({
    keys: config.guestTokenKeys,
    activeKeyVersion: config.guestTokenCurrentVersion,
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
      ? createPostgresGrowthPersistence({ databaseUrl: config.databaseUrl!, maximumConnections: 6 })
      : null;
  const growth =
    overrides.growth === undefined
      ? growthPersistence && published
        ? createGrowthServices({
            unitOfWork: growthPersistence.unitOfWork,
            published,
            environment: config.environment,
            now,
            paymentSecret: config.mockAuthTokenKey
              ? createHmac('sha256', config.mockAuthTokenKey).update('gate6:mock-payment').digest()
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
  const claims = createIdentityClaimService({
    unitOfWork: repositories.unitOfWork,
    guestSessions,
    now,
    nextId: (kind) => `${kind}-${randomUUID()}`,
  });
  const retention = createAnonymousRetentionService({
    unitOfWork: repositories.unitOfWork,
    policy: NON_PRODUCTION_ANONYMOUS_RETENTION_POLICY,
    now,
  });
  const archive = createUserArchiveService(repositories.unitOfWork);
  const rateLimiter = createInMemoryApplicationRateLimiter();
  return {
    config,
    repositories,
    guestSessions,
    attempts,
    mockAuth,
    claims,
    retention,
    archive,
    rateLimiter,
    published,
    growth,
    reset() {
      if ('reset' in repositories) repositories.reset();
      mockAuth?.reset();
      rateLimiter.reset();
    },
    async close() {
      if ('close' in repositories) await repositories.close();
      await publishedPersistence?.close();
      await growthPersistence?.close();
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

export async function closeServerRuntimeForTests(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('The Gate 3C runtime cannot be closed through the test boundary in production');
  }
  const runtime = runtimeGlobal.__answerMysteryGate3CMegaRuntime;
  delete runtimeGlobal.__answerMysteryGate3CMegaRuntime;
  await runtime?.close();
}
