import 'server-only';
import {
  ContentPackService,
  PublishedContentService,
  StudioAuthService,
  StudioAuthoringService,
  StudioPublicationService,
  StudioSimulationService,
  ThreeKingdomsCanonicalImporter,
} from '@answer-mystery/application';
import { createPostgresStudioPersistence } from '@answer-mystery/database';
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
    applicationName: 'answer-mystery-studio-next',
  });
  return {
    config,
    persistence,
    auth: new StudioAuthService({
      persistence,
      environment: config.environment,
      mockAdminEnabled: config.mockAdminEnabled,
    }),
    authoring: new StudioAuthoringService({ persistence }),
    contentPacks: new ContentPackService({ persistence }),
    importer: new ThreeKingdomsCanonicalImporter({ persistence }),
    publication: new StudioPublicationService({ persistence }),
    simulation: new StudioSimulationService(persistence),
    published: new PublishedContentService(persistence),
  };
}
