import { STUDIO_SESSION_COOKIE, privateJson, safeRouteError } from '../../../_server/http';
import { getStudioRuntime } from '../../../_server/runtime';
import { detectQuestionTemplates, testGraphFromSnapshot } from '@answer-mystery/application';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function tokenFrom(request: Request): string | undefined {
  const value = request.headers
    .get('cookie')
    ?.match(new RegExp(`(?:^|; )${STUDIO_SESSION_COOKIE}=([^;]+)`))?.[1];
  return value ? decodeURIComponent(value) : undefined;
}

export async function GET(request: Request) {
  try {
    const runtimeState = getStudioRuntime();
    const actor = await runtimeState.auth.authenticate(tokenFrom(request));
    runtimeState.auth.require(actor, 'VIEW_CONTENT');
    const snapshot = await runtimeState.authoring.snapshot();
    const validations = await Promise.all(
      snapshot.tests.map(
        async (test) => [test.id, await runtimeState.publication.validate(test.id)] as const,
      ),
    );
    const audit = actor.permissions.includes('VIEW_AUDIT')
      ? await runtimeState.persistence.listAudit(undefined, 50)
      : [];
    const latestPublication = [...snapshot.publications].sort((left, right) =>
      right.publishedAt.localeCompare(left.publishedAt),
    )[0];
    const dashboard = {
      worldCount: snapshot.worlds.length,
      testCount: snapshot.tests.length,
      draftTests: snapshot.tests.filter((test) => test.status === 'draft').length,
      publishedTests: snapshot.currentPublications.length,
      characterCount: snapshot.characters.length,
      questionCount: snapshot.questions.length,
      latestPublication: latestPublication ?? null,
      validationWarnings: validations.reduce((sum, [, report]) => sum + report.warnings.length, 0),
    };
    return privateJson({
      ok: true,
      clientOrigin: runtimeState.config.clientOrigin,
      templateFindings: detectQuestionTemplates(
        snapshot.tests
          .filter((test) => test.experience)
          .flatMap((test) => {
            const graph = testGraphFromSnapshot(snapshot, test.id);
            return graph ? [graph] : [];
          }),
      ),
      actor,
      snapshot,
      validations: Object.fromEntries(validations),
      audit,
      dashboard,
    });
  } catch (error) {
    return safeRouteError(error);
  }
}
