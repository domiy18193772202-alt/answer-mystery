import { studioCommandSchema } from '@answer-mystery/schemas';
import {
  assertExactOrigin,
  parseStrictJson,
  privateJson,
  safeRouteError,
  STUDIO_SESSION_COOKIE,
} from '../../../_server/http';
import { getStudioRuntime } from '../../../_server/runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function tokenFrom(request: Request): string | undefined {
  const value = request.headers
    .get('cookie')
    ?.match(new RegExp(`(?:^|; )${STUDIO_SESSION_COOKIE}=([^;]+)`))?.[1];
  return value ? decodeURIComponent(value) : undefined;
}

export async function POST(request: Request) {
  try {
    assertExactOrigin(request);
    const runtimeState = getStudioRuntime();
    const actor = await runtimeState.auth.authenticate(tokenFrom(request));
    const command = await parseStrictJson(request, studioCommandSchema);
    const permission =
      command.action === 'publishTest' || command.action === 'offlineTest'
        ? 'PUBLISH_CONTENT'
        : command.action === 'simulate' ||
            command.action === 'validateTest' ||
            command.action === 'validateContentPack' ||
            command.action === 'dryRunContentPack' ||
            command.action === 'exportContentPack'
          ? 'VIEW_CONTENT'
          : 'EDIT_CONTENT';
    runtimeState.auth.require(actor, permission);

    const result =
      command.action === 'importThreeKingdoms'
        ? await runtimeState.importer.import(actor)
        : command.action === 'validateContentPack'
          ? runtimeState.contentPacks.validate(command.pack)
          : command.action === 'dryRunContentPack'
            ? await runtimeState.contentPacks.dryRun(command.pack)
            : command.action === 'importContentPack'
              ? await runtimeState.contentPacks.import(actor, command.pack)
              : command.action === 'exportContentPack'
                ? await runtimeState.contentPacks.exportDraft(command.testId, command.value)
                : command.action === 'simulate'
                  ? await runtimeState.simulation.simulate(command.testId, command)
                  : command.action === 'validateTest'
                    ? await runtimeState.publication.validate(command.testId)
                    : command.action === 'publishTest'
                      ? await runtimeState.publication.publish(actor, command)
                      : command.action === 'offlineTest'
                        ? await runtimeState.publication.offline(actor, command)
                        : await runtimeState.authoring.execute(actor, command);
    return privateJson({ ok: true, result });
  } catch (error) {
    return safeRouteError(error);
  }
}
