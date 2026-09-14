import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ContentPackService,
  PublishedContentService,
  simulateWorldExperience,
  StudioPublicationService,
  testGraphFromSnapshot,
} from '../../packages/application/src';
import type { StudioActor, TestAuthoringGraph } from '../../packages/domain/src';
import type { TypedAnswerInput } from '../../packages/personality-engine/src';
import { GATE7_KEYS, readGate7Pack } from '../../scripts/gate-7/content-fixtures';
import {
  applyGate8F3Calibration,
  readGate8F3Calibration,
} from '../../scripts/gate-8-f3/content-fixtures';
import {
  GATE6_ROOT_DATABASE_URL,
  openGate6Database,
  type Gate6Database,
} from '../fixtures/gate-6-postgres';
import { gate6Harness, publishGate6Worlds } from '../fixtures/gate-6-harness';

const suite = GATE6_ROOT_DATABASE_URL ? describe : describe.skip;
const reportRoot = resolve('review/gate-8-f3-six-world-content-calibration-mega/database');

function writeReport(value: unknown) {
  if (process.env.ANSWER_MYSTERY_WRITE_REVIEW_EVIDENCE !== 'true') return;
  mkdirSync(reportRoot, { recursive: true });
  writeFileSync(
    resolve(reportRoot, 'postgres-publication-history.json'),
    JSON.stringify(value, null, 2) + '\n',
  );
}

suite.sequential('Gate 8 F3 calibrated content publication and history', () => {
  let db: Gate6Database;
  let actor: StudioActor;
  let published: PublishedContentService;
  let publication: StudioPublicationService;
  let h: ReturnType<typeof gate6Harness>;

  beforeAll(async () => {
    db = await openGate6Database();
    ({ actor } = await publishGate6Worlds(db.studio));
    const packs = new ContentPackService({ persistence: db.studio });
    publication = new StudioPublicationService({ persistence: db.studio });
    published = new PublishedContentService(db.studio);
    h = gate6Harness(db.cloud.unitOfWork, db.growth.unitOfWork, published);

    for (const key of GATE7_KEYS) {
      const pack = readGate7Pack(key);
      await packs.import(actor, pack);
      const snapshot = await db.studio.readSnapshot();
      const test = snapshot.tests.find((candidate) => candidate.id === pack.test.id)!;
      expect((await publication.validate(test.id)).blockers).toEqual([]);
      await publication.publish(actor, {
        testId: test.id,
        expectedRevision: test.revision,
        idempotencyKey: `gate8-f3-baseline-${key}`,
        notes: 'Gate 7 immutable baseline for isolated Gate 8 F3 verification.',
        status: 'published',
      });
    }
  }, 120000);

  afterAll(async () => {
    await db?.close();
  });

  async function graph(testId: string): Promise<TestAuthoringGraph> {
    const value = testGraphFromSnapshot(await db.studio.readSnapshot(), testId);
    if (!value) throw new Error(`Missing authoring graph ${testId}`);
    return value;
  }

  async function complete(
    principal: { kind: 'anonymous'; anonymousIdentityId: string },
    slug: string,
    answers: readonly TypedAnswerInput[],
  ) {
    const attempt = await h.attempts.startAttempt({
      principal,
      testSlug: slug,
      genderPreference: 'unrestricted',
    });
    const owner = { kind: 'anonymous' as const, id: principal.anonymousIdentityId };
    await h.growth.lifecycle.recordAttempt(owner, attempt.id);
    for (const answer of answers)
      await h.attempts.saveAnswer({
        principal,
        attemptId: attempt.id,
        ...answer,
        response: answer.response ?? undefined,
      });
    const completed = await h.attempts.completeAttempt({ principal, attemptId: attempt.id });
    await h.growth.lifecycle.recordAttempt(owner, attempt.id);
    return completed;
  }

  it('creates six new immutable versions, pins old attempts/results, preserves vectors and remains idempotent', async () => {
    const bundle = readGate8F3Calibration();
    const anchor = bundle.worlds.find((world) => world.key === 'three-kingdoms')!;
    const baselineDefinition = (await published.find(anchor.testSlug))!;
    const baselineVersion = baselineDefinition.publication.versionNumber;
    const baselineGraph = await graph(anchor.testId);
    const baselineStudio = await db.studio.readSnapshot();
    const baselineCharacters = {
      characters: baselineStudio.characters,
      characterVectors: baselineStudio.characterVectors,
      localCharacterVectors: baselineStudio.localCharacterVectors,
    };
    const baselineAnswers = Object.values(
      simulateWorldExperience(baselineGraph, {
        sampleCount: 8,
        seed: 803,
        strategy: 'structured_profiles',
      }).goldenAnswers,
    )[0]!;

    const guest = await h.guestSessions.issue();
    const principal = {
      kind: 'anonymous' as const,
      anonymousIdentityId: guest.anonymousIdentity.id,
    };
    const completedBefore = await complete(principal, anchor.testSlug, baselineAnswers);
    const frozenResult = structuredClone(completedBefore.resultSnapshot);
    const activeBefore = await h.attempts.startAttempt({
      principal,
      testSlug: anchor.testSlug,
      genderPreference: 'unrestricted',
    });
    await h.growth.lifecycle.recordAttempt(
      { kind: 'anonymous', id: principal.anonymousIdentityId },
      activeBefore.id,
    );
    for (const answer of baselineAnswers.slice(0, 3))
      await h.attempts.saveAnswer({
        principal,
        attemptId: activeBefore.id,
        ...answer,
        response: answer.response ?? undefined,
      });
    const [bindingBefore] = await db.sql<
      {
        attempt_id: string;
        publication_id: string;
        test_version_id: string;
        model_version_id: string;
        result_template_version_id: string;
      }[]
    >`
      select attempt_id,publication_id,test_version_id,model_version_id,result_template_version_id
      from attempt_publication_bindings where attempt_id=${activeBefore.id}
    `;

    const firstApply = await applyGate8F3Calibration(db.studio, actor, bundle);
    expect(firstApply).toMatchObject({
      outcome: 'applied',
      testsUpdated: 6,
      questionsUpdated: 100,
      optionsUpdated: 323,
    });
    await expect(applyGate8F3Calibration(db.studio, actor, bundle)).resolves.toEqual({
      outcome: 'already_applied',
      testsUpdated: 0,
      questionsUpdated: 0,
      optionsUpdated: 0,
      weightsUpdated: 0,
    });

    const calibratedDraft = await db.studio.readSnapshot();
    expect({
      characters: calibratedDraft.characters,
      characterVectors: calibratedDraft.characterVectors,
      localCharacterVectors: calibratedDraft.localCharacterVectors,
    }).toEqual(baselineCharacters);

    const publicationVersions: Record<string, { before: number; after: number }> = {};
    let publicationIdempotencyChecks = 0;
    let publicationConflictChecks = 0;
    for (const world of bundle.worlds) {
      const before = (await published.find(world.testSlug))!;
      const test = calibratedDraft.tests.find((candidate) => candidate.id === world.testId)!;
      expect(test.experience?.contentVersion).toBe(world.nextContentVersion);
      expect((await publication.validate(test.id)).blockers).toEqual([]);
      const publishInput = {
        testId: test.id,
        expectedRevision: test.revision,
        idempotencyKey: `gate8-f3-calibration-${world.key}`,
        notes: 'Gate 8 F3 six-world content calibration, isolated PostgreSQL verification.',
        status: 'published' as const,
      };
      const firstPublication = await publication.publish(actor, publishInput);
      expect(firstPublication.outcome).toBe('published');
      const repeatedPublication = await publication.publish(actor, publishInput);
      expect(repeatedPublication).toMatchObject({
        outcome: 'already_published',
        publication: { id: firstPublication.publication.id },
      });
      publicationIdempotencyChecks += 1;
      await expect(
        publication.publish(actor, {
          ...publishInput,
          notes: 'A conflicting payload must not reuse the same idempotency key.',
        }),
      ).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
      await expect(
        publication.publish(actor, {
          ...publishInput,
          idempotencyKey: `${publishInput.idempotencyKey}-stale-revision`,
        }),
      ).rejects.toMatchObject({ code: 'EDIT_CONFLICT' });
      publicationConflictChecks += 2;
      const after = (await published.find(world.testSlug))!;
      expect(after.publication.versionNumber).toBe(before.publication.versionNumber + 1);
      expect(after.publication.id).toBe(firstPublication.publication.id);
      expect(after.testVersion.snapshot.test.experience?.contentVersion).toBe(
        world.nextContentVersion,
      );
      expect(after.testVersion.snapshot.questions.map((question) => question.prompt)).toEqual(
        world.questions.map((question) => question.prompt),
      );
      expect(after.modelVersion.snapshot.characters).toEqual(
        before.modelVersion.snapshot.characters,
      );
      publicationVersions[world.key] = {
        before: before.publication.versionNumber,
        after: after.publication.versionNumber,
      };
    }
    expect(publicationIdempotencyChecks).toBe(6);
    expect(publicationConflictChecks).toBe(12);
    const publishAudits = (await db.studio.listAudit(undefined, 1000)).filter(
      (audit) =>
        audit.action === 'PUBLISH_TEST' &&
        audit.reason ===
          'Gate 8 F3 six-world content calibration, isolated PostgreSQL verification.',
    );
    expect(new Set(publishAudits.map((audit) => audit.entityId))).toEqual(
      new Set(bundle.worlds.map((world) => world.testId)),
    );

    const historical = (await published.find(anchor.testSlug, baselineVersion))!;
    expect(historical.testVersion).toEqual(baselineDefinition.testVersion);
    expect(historical.modelVersion).toEqual(baselineDefinition.modelVersion);
    expect(historical.resultTemplateVersion).toEqual(baselineDefinition.resultTemplateVersion);
    const [bindingAfter] = await db.sql<(typeof bindingBefore)[]>`
      select attempt_id,publication_id,test_version_id,model_version_id,result_template_version_id
      from attempt_publication_bindings where attempt_id=${activeBefore.id}
    `;
    expect(bindingAfter).toEqual(bindingBefore);
    expect(
      (
        await h.attempts.completeAttempt({
          principal,
          attemptId: completedBefore.attempt.id,
        })
      ).resultSnapshot,
    ).toEqual(frozenResult);

    for (const answer of baselineAnswers.slice(3))
      await h.attempts.saveAnswer({
        principal,
        attemptId: activeBefore.id,
        ...answer,
        response: answer.response ?? undefined,
      });
    const completedPinned = await h.attempts.completeAttempt({
      principal,
      attemptId: activeBefore.id,
    });
    expect(completedPinned.attempt.testVersion).toBe(activeBefore.testVersion);
    expect(completedPinned.answers[0]?.presentationSnapshot?.prompt).toBe(
      baselineDefinition.testVersion.snapshot.questions[0]?.prompt,
    );

    const completedAfter = await complete(principal, anchor.testSlug, baselineAnswers);
    expect(completedAfter.attempt.testVersion).not.toBe(activeBefore.testVersion);
    expect(completedAfter.answers[0]?.presentationSnapshot?.prompt).toBe(
      anchor.questions[0]?.prompt,
    );
    expect(completedAfter.resultSnapshot.resultContentSnapshot.publicationVersion).toBe(
      baselineVersion + 1,
    );
    await expect(
      db.sql`update result_snapshots set match_score=0 where id=${completedBefore.resultSnapshot.id}`,
    ).rejects.toMatchObject({ code: '55000' });

    const registered = await h.mockAuth.register();
    const claim = await h.claims.claimGuestHistory({
      principal: registered.principal,
      rawGuestToken: guest.rawToken,
      idempotencyKey: randomUUID(),
    });
    expect(claim.claimedAttemptCount).toBe(3);
    await h.growth.lifecycle.reconcileUser(registered.principal.userId);
    const profileOwner = { kind: 'user' as const, id: registered.principal.userId };
    const stageProfile = await h.growth.profiles.get(profileOwner);
    expect(stageProfile).toMatchObject({
      profileVersion: 'STAGE_PROFILE_V2',
      completedTestCount: 3,
      completedTestFamilyCount: 1,
    });
    const expectedProfileSources = [
      completedBefore.resultSnapshot.id,
      completedPinned.resultSnapshot.id,
      completedAfter.resultSnapshot.id,
    ].sort();
    expect([...stageProfile.sourceResultIds].sort()).toEqual(expectedProfileSources);
    const persistedProfileSources = await db.sql<{ result_id: string }[]>`
      select result_id from profile_sources where profile_id=${stageProfile.profileId} order by result_id
    `;
    expect(persistedProfileSources.map((source) => source.result_id).sort()).toEqual(
      expectedProfileSources,
    );
    const retake = await h.growth.profiles.resultEvolution(profileOwner, completedAfter.attempt.id);
    expect(retake.retake).toMatchObject({
      currentAttemptId: completedAfter.attempt.id,
      currentTestVersion: completedAfter.attempt.testVersion,
      previousTestVersion: activeBefore.testVersion,
    });
    expect([completedBefore.attempt.id, completedPinned.attempt.id]).toContain(
      retake.retake?.previousAttemptId,
    );
    expect(
      (
        await db.sql<{ payload: unknown }[]>`
          select result_content_snapshot as payload from result_snapshots
          where id=${completedBefore.resultSnapshot.id}
        `
      )[0]?.payload,
    ).toEqual(frozenResult.resultContentSnapshot);

    writeReport({
      database: 'unique disposable loopback PostgreSQL database',
      calibrationHash: bundle.contentHash,
      applied: firstApply,
      publicationVersions,
      historicalPublicationVersion: baselineVersion,
      historicalDefinitionByteStable: true,
      activeAttemptBindingPinned: true,
      completedResultByteStable: true,
      resultSnapshotUpdateRejected: true,
      characterVectorsUnchanged: true,
      newAttemptUsesF3Presentation: true,
      claimedAttemptCount: claim.claimedAttemptCount,
      retakeVerified: true,
      stageProfileVersion: stageProfile.profileVersion,
      stageProfileSourceResultCount: persistedProfileSources.length,
      publishAuditCount: publishAudits.length,
      publicationIdempotencyChecks,
      publicationConflictChecks,
    });
  }, 180000);
});
