import 'server-only';
import {
  ContentPackService,
  GrowthOperationsService,
  PublishedContentService,
  StudioAuthService,
  StudioAdminGovernanceService,
  StudioAuthoringService,
  StudioPublicationService,
  StudioSimulationService,
  StudioUserDirectoryService,
  ThreeKingdomsCanonicalImporter,
} from '@answer-mystery/application';
import {
  createPostgresGrowthPersistence,
  createPostgresStudioPersistence,
  PostgresStudioOperations,
} from '@answer-mystery/database';
import { readStudioServerConfig } from './config';

export function getStudioRuntime() {
  const globalRuntime = globalThis as typeof globalThis & {
    answerMysteryStudioRuntime?: ReturnType<typeof createRuntime>;
  };
  globalRuntime.answerMysteryStudioRuntime ??= createRuntime();
  return globalRuntime.answerMysteryStudioRuntime;
}

function createRuntime() {
  const config = readStudioServerConfig();
  const persistence = createPostgresStudioPersistence({
    databaseUrl: config.databaseUrl,
    tlsMode: config.databaseTlsMode,
    applicationName: 'answer-mystery-studio-next',
  });
  const growthPersistence = createPostgresGrowthPersistence({
    databaseUrl: config.databaseUrl,
    tlsMode: config.databaseTlsMode,
    maximumConnections: 4,
    applicationName: 'answer-mystery-studio-operations',
  });
  const publication = new StudioPublicationService({ persistence });
  return {
    config,
    growth: new GrowthOperationsService(growthPersistence.unitOfWork),
    users: new StudioUserDirectoryService(growthPersistence.unitOfWork),
    persistence,
    governance: new StudioAdminGovernanceService(persistence),
    auth: new StudioAuthService({
      persistence,
      environment: config.environment,
      mockAdminEnabled: config.mockAdminEnabled,
      identity: config.identity ? { ...config.identity, audience: config.appOrigin } : null,
      ownerBootstrapEnabled: config.ownerBootstrapEnabled,
      productionAdmission: () => persistence.assertProductionAdmission(),
    }),
    authoring: new StudioAuthoringService({ persistence }),
    contentPacks: new ContentPackService({ persistence }),
    importer: new ThreeKingdomsCanonicalImporter({ persistence }),
    publication,
    operationsV2: new PostgresStudioOperations({
      databaseUrl: config.databaseUrl,
      tlsMode: config.databaseTlsMode,
      validateContent: (id) => publication.validate(id),
    }),
    simulation: new StudioSimulationService(persistence),
    published: new PublishedContentService(persistence),
  };
}
