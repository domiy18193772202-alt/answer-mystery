import { assertStudioRequest } from '../../../_server/http';
import { hasPermission, emptyStudioSnapshot } from '@answer-mystery/domain/studio-authoring';
import { STUDIO_SESSION_COOKIE, privateJson, safeRouteError } from '../../../_server/http';
import { getStudioRuntime } from '../../../_server/runtime';
import { detectQuestionTemplates, testGraphFromSnapshot } from '@answer-mystery/application';
import { localReviewLoginEnabled } from '../../../_server/operations-v2';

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
    assertStudioRequest(request);
    const runtimeState = getStudioRuntime();
    const actor = await runtimeState.auth.authenticate(tokenFrom(request));
    const snapshot = hasPermission(actor, 'TEST', 'READ')
      ? await runtimeState.authoring.snapshot()
      : emptyStudioSnapshot();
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
    const canViewOperations = hasPermission(actor, 'GROWTH', 'READ');
    const canViewUsers = actor.permissions.includes('VIEW_USERS');
    const [operations, registeredUsers, guestUsers] = await Promise.all([
      canViewOperations ? runtimeState.growth.snapshot(actor) : Promise.resolve(null),
      canViewUsers
        ? runtimeState.users.list(actor, { status: 'REGISTERED', limit: 1, offset: 0 })
        : Promise.resolve(null),
      canViewUsers
        ? runtimeState.users.list(actor, { status: 'GUEST', limit: 1, offset: 0 })
        : Promise.resolve(null),
    ]);
    const dashboard = {
      worldCount: snapshot.worlds.length,
      testCount: snapshot.tests.length,
      draftTests: snapshot.tests.filter((test) => test.status === 'draft').length,
      publishedTests: snapshot.currentPublications.length,
      characterCount: snapshot.characters.length,
      questionCount: snapshot.questions.length,
      latestPublication: latestPublication ?? null,
      validationWarnings: validations.reduce((sum, [, report]) => sum + report.warnings.length, 0),
      validationBlockers: validations.reduce((sum, [, report]) => sum + report.blockers.length, 0),
      registeredUsers: registeredUsers?.total ?? null,
      guestUsers: guestUsers?.total ?? null,
      todayStarted: operations ? (operations.analytics.todayEventCounts.test_started ?? 0) : null,
      todayCompleted: operations
        ? (operations.analytics.todayEventCounts.test_completed ?? 0)
        : null,
      todaySaved: operations ? (operations.analytics.todayEventCounts.identity_claimed ?? 0) : null,
      returningUsers: operations?.analytics.returningUsers ?? null,
      orderCount: operations?.orders.length ?? null,
    };
    return privateJson({
      ok: true,
      operationsV2Enabled: true,
      localReviewLoginEnabled: localReviewLoginEnabled(),
      environment: runtimeState.config.environment,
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
