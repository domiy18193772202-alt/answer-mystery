import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import {
  ContentPackService,
  contentPackHash,
  StudioAuthoringService,
  StudioPublicationService,
  PublishedContentService,
  testGraphFromSnapshot,
  simulateWorldExperience,
  buildStudioExperiencePreview,
} from '../../packages/application/src';
import {
  createPostgresCloudIdentityPersistence,
  createPostgresStudioPersistence,
} from '../../packages/database/src';
import type {
  GenderPreference,
  StudioActor,
  StudioPersistence,
  TestAuthoringGraph,
} from '../../packages/domain/src';
import type { ResultSnapshot } from '../../packages/domain/src/cloud-identity';
import type { TypedAnswerInput } from '../../packages/personality-engine/src';
import { studioCommandSchema } from '../../packages/schemas/src';
import { GATE7_KEYS, readGate7Pack } from '../../scripts/gate-7/content-fixtures';
import {
  GATE6_ROOT_DATABASE_URL,
  openGate6Database,
  type Gate6Database,
} from '../fixtures/gate-6-postgres';
import { gate6Harness, publishGate6Worlds } from '../fixtures/gate-6-harness';

const suite = GATE6_ROOT_DATABASE_URL ? describe : describe.skip;
const reportRoot = resolve('review/gate-7-world-character-rebuild-mega/database');
function report(name: string, value: unknown) {
  if (process.env.ANSWER_MYSTERY_WRITE_REVIEW_EVIDENCE !== 'true') return;
  mkdirSync(reportRoot, { recursive: true });
  writeFileSync(resolve(reportRoot, name + '.json'), JSON.stringify(value, null, 2) + '\n');
}

/** Reconstruct the exact previously published Gate 7 v1 pack; never edit a stored version. */
function initialGate7Pack(key: (typeof GATE7_KEYS)[number]) {
  const pack = readGate7Pack(key);
  if (key !== 'afterlight') return pack;
  pack.packRevision = 1;
  pack.test.experience!.contentVersion = 'gate7.afterlight.v1';
  pack.questions[7].presentation!.branch!.variants[0].prompt =
    '储水已经不足四格，延迟的取水队该先向谁说明情况？';
  pack.contentHash = contentPackHash(pack);
  expect(pack.contentHash).toBe(
    'sha256:4dcb389928ed9c06d55c2d307b99eb3d246fea62b9dea19fc06dd9ded7609c02',
  );
  return pack;
}

suite.sequential(
  'Gate 7 real PostgreSQL typed experience, historical identity and publication',
  () => {
    let db: Gate6Database,
      actor: StudioActor,
      published: PublishedContentService,
      h: ReturnType<typeof gate6Harness>;
    let publication: StudioPublicationService,
      authoring: StudioAuthoringService,
      packs: ContentPackService;
    let legacyWorlds: unknown,
      legacyCompleted: Awaited<ReturnType<typeof h.complete>>,
      legacyActive: Awaited<ReturnType<typeof h.attempts.startAttempt>>;
    let legacyPrincipal: { kind: 'anonymous'; anonymousIdentityId: string };
    let legacyDefinition: NonNullable<Awaited<ReturnType<PublishedContentService['find']>>>;
    const results: ResultSnapshot[] = [];
    beforeAll(async () => {
      db = await openGate6Database();
      ({ actor, published } = await publishGate6Worlds(db.studio));
      h = gate6Harness(db.cloud.unitOfWork, db.growth.unitOfWork, published);
      publication = new StudioPublicationService({ persistence: db.studio });
      authoring = new StudioAuthoringService({ persistence: db.studio });
      packs = new ContentPackService({ persistence: db.studio });
      const guest = await h.guestSessions.issue();
      legacyPrincipal = { kind: 'anonymous', anonymousIdentityId: guest.anonymousIdentity.id };
      legacyDefinition = (await published.find('jianghu-role'))!;
      if (!legacyDefinition) throw new Error('Legacy Jianghu fixture is absent');
      legacyCompleted = await h.complete(
        { kind: 'anonymous', id: guest.anonymousIdentity.id },
        legacyDefinition.testVersion.snapshot.test.slug,
      );
      legacyActive = await h.attempts.startAttempt({
        principal: legacyPrincipal,
        testSlug: legacyDefinition.testVersion.snapshot.test.slug,
      });
      const first = legacyDefinition.testVersion.snapshot.questions[0];
      await h.attempts.saveAnswer({
        principal: legacyPrincipal,
        attemptId: legacyActive.id,
        questionId: first.id,
        optionId: first.options[0].id,
      });
      legacyWorlds = (await db.studio.readSnapshot()).worlds;
    }, 60000);
    afterAll(async () => {
      await db?.close();
    });
    async function graph(key: (typeof GATE7_KEYS)[number]): Promise<TestAuthoringGraph> {
      return testGraphFromSnapshot(await db.studio.readSnapshot(), readGate7Pack(key).test.id)!;
    }
    async function complete(
      key: (typeof GATE7_KEYS)[number],
      answers: readonly TypedAnswerInput[],
      preference: GenderPreference = 'unrestricted',
      principal?: Parameters<typeof h.attempts.startAttempt>[0]['principal'],
    ) {
      if (!principal) {
        const guest = await h.guestSessions.issue();
        principal = { kind: 'anonymous', anonymousIdentityId: guest.anonymousIdentity.id };
      }
      const attempt = await h.attempts.startAttempt({
        principal,
        testSlug: readGate7Pack(key).test.slug,
        genderPreference: preference,
      });
      const owner =
        principal.kind === 'anonymous'
          ? { kind: 'anonymous' as const, id: principal.anonymousIdentityId }
          : { kind: 'user' as const, id: principal.userId };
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
      return { completed, principal, owner };
    }
    it('dry-runs without writes, rolls back a failed import, imports normalized content idempotently and never auto-publishes', async () => {
      const before = await db.studio.readSnapshot(),
        pack = readGate7Pack('three-kingdoms');
      await expect(packs.dryRun(pack)).resolves.toMatchObject({
        outcome: 'ready',
        questions: 18,
        characters: 24,
      });
      expect(await db.studio.readSnapshot()).toEqual(before);
      const colliding = structuredClone(pack);
      colliding.characters[0].stableKey = before.characters.find(
        (character) => character.worldId === pack.world.id,
      )!.stableKey;
      colliding.contentHash = contentPackHash(colliding);
      await expect(packs.dryRun(colliding)).rejects.toMatchObject({ code: 'EDIT_CONFLICT' });
      expect(await db.studio.readSnapshot()).toEqual(before);
      let reachedFinalAudit = false;
      const failing: StudioPersistence = {
        ...db.studio,
        unitOfWork: {
          run: (work) =>
            db.studio.unitOfWork.run((repo) =>
              work({
                ...repo,
                appendAudit: async () => {
                  reachedFinalAudit = true;
                  throw new Error('GATE7_IMPORT_ROLLBACK_PROBE');
                },
              }),
            ),
        },
      };
      await expect(
        new ContentPackService({ persistence: failing }).import(actor, pack),
      ).rejects.toThrow();
      expect(reachedFinalAudit).toBe(true);
      expect(await db.studio.readSnapshot()).toEqual(before);
      for (const key of GATE7_KEYS) {
        const p = initialGate7Pack(key);
        await packs.import(actor, p);
        await expect(packs.import(actor, p)).resolves.toMatchObject({
          outcome: 'already_imported',
        });
      }
      const after = await db.studio.readSnapshot();
      expect(after.worlds.filter((w) => w.id !== 'world.honor-of-kings')).toEqual(legacyWorlds);
      expect(after.worlds).toHaveLength(7);
      expect(after.tests).toHaveLength(12);
      expect(after.questions).toHaveLength(172);
      expect(after.characters).toHaveLength(208);
      expect(after.currentPublications).toHaveLength(6);
      for (const key of GATE7_KEYS)
        expect(after.tests.find((t) => t.id === readGate7Pack(key).test.id)?.status).toBe('draft');
      report('normalized-import', {
        worlds: after.worlds.length,
        tests: after.tests.length,
        questions: after.questions.length,
        characters: after.characters.length,
        profiles: after.characters.filter((c) => c.profile).length,
        imports: after.contentPackImports.length,
        rollbackVerified: true,
        automaticPublication: false,
      });
    }, 120000);
    it('publishes six new snapshots atomically, retires current legacy entries without renaming Jianghu and round-trips full profiles', async () => {
      const before = await db.studio.readSnapshot();
      for (const key of GATE7_KEYS) {
        const p = readGate7Pack(key),
          test = (await db.studio.readSnapshot()).tests.find((t) => t.id === p.test.id)!;
        expect((await publication.validate(test.id)).blockers).toEqual([]);
        if (key === 'three-kingdoms') {
          const state = await db.studio.readSnapshot();
          await expect(
            publication.publish(actor, {
              testId: test.id,
              expectedRevision: test.revision,
              idempotencyKey: randomUUID(),
              notes: 'Local rollback verification',
              status: 'published',
              failureCheckpoint: 'beforePointerUpdate',
            }),
          ).rejects.toThrow();
          expect(await db.studio.readSnapshot()).toEqual(state);
        }
        await publication.publish(actor, {
          testId: test.id,
          expectedRevision: test.revision,
          idempotencyKey: randomUUID(),
          notes: 'Gate 7 isolated integration publication',
          status: 'published',
        });
        const exported = await packs.exportDraft(test.id, {
          packId: `gate7.export.${key}`,
          packRevision: 1,
          source: 'Gate 7 real database roundtrip',
          rights: 'Local review transport only',
          authoringNote: 'Complete typed content and source metadata, no user records.',
        });
        expect(packs.validate(exported).characters).toBe(p.characters.length);
        expect(exported.characters.map((c) => c.profile)).toEqual(
          p.characters.map((c) => c.profile),
        );
      }
      for (const test of before.tests.filter((t) => !t.experience))
        await publication.offline(actor, {
          testId: test.id,
          expectedRevision: test.revision,
          reason:
            'Rebuilt current content; retain all historical identities and immutable versions.',
        });
      const catalog = await published.catalog();
      expect(catalog).toHaveLength(6);
      expect(catalog.some((c) => c.world.id === 'world.jianghu')).toBe(false);
      expect(catalog.some((c) => c.world.id === 'world.honor-of-kings')).toBe(true);
      const catalogBody = JSON.stringify({ ok: true, catalog });
      expect(catalogBody).not.toContain('biographySummary');
      expect(catalogBody).not.toContain('globalVector');
      const payloads = [];
      for (const entry of catalog) {
        const definition = (await published.find(entry.test.slug))!;
        const body = JSON.stringify({
          ok: true,
          definition: {
            publication: definition.publication,
            testVersion: definition.testVersion,
            modelVersion: definition.modelVersion,
            resultTemplateVersion: definition.resultTemplateVersion,
          },
        });
        expect(definition.modelVersion.snapshot.characters).toHaveLength(
          readGate7Pack(GATE7_KEYS.find((key) => readGate7Pack(key).test.id === entry.test.id)!)
            .characters.length,
        );
        payloads.push({
          slug: entry.test.slug,
          bytes: Buffer.byteLength(body),
          questions: definition.testVersion.snapshot.questions.length,
          characters: definition.modelVersion.snapshot.characters.length,
        });
      }
      report('public-payload-size', {
        measurement:
          'Exact public route JSON envelopes from PublishedContentService in isolated PostgreSQL; not a browser network measurement',
        catalogBytes: Buffer.byteLength(catalogBody),
        catalogContainsProfiles: false,
        catalogContainsVectors: false,
        payloads,
      });
      expect(await db.sql`select id,name from studio_worlds where id='world.jianghu'`).toHaveLength(
        1,
      );
      report(
        'current-catalog',
        catalog.map((c) => ({
          worldId: c.world.id,
          testId: c.test.id,
          questionCount: c.questionCount,
        })),
      );
    }, 120000);
    it.each(GATE7_KEYS)(
      'persists and replays actual typed answers with unchanged full raw ranking across three explicit preferences: %s',
      async (key) => {
        const g = await graph(key),
          simulation = simulateWorldExperience(g, {
            sampleCount: 32,
            seed: 7828,
            strategy: 'structured_profiles',
          }),
          answers = Object.values(simulation.goldenAnswers)[0];
        const snapshots: ResultSnapshot[] = [];
        for (const preference of ['unrestricted', 'preferMale', 'preferFemale'] as const) {
          const { completed, principal } = await complete(key, answers, preference),
            snapshot = completed.resultSnapshot;
          snapshots.push(snapshot);
          results.push(snapshot);
          expect(snapshot.topMatches.entries).toHaveLength(g.characters.length);
          expect(completed.answers.map((a) => a.response)).toEqual(answers.map((a) => a.response));
          const experience = snapshot.resultContentSnapshot.experience!;
          expect(experience.characterProfile.characterId).toBe(snapshot.finalCharacterId);
          expect(experience.preference).toBe(preference);
          expect(experience.matchEvidence).toHaveLength(3);
          expect(experience.contrastEvidence).toHaveLength(2);
          for (const evidence of [...experience.matchEvidence, ...experience.contrastEvidence]) {
            const actual = completed.answers.find((a) => a.questionId === evidence.questionId)!;
            expect(evidence.questionPrompt).toBe(actual.presentationSnapshot?.prompt);
            expect(evidence.explanation).toContain(evidence.answerLabel);
          }
          if (
            preference !== 'unrestricted' &&
            g.test.experience?.genderPreferenceMode === 'enabled'
          )
            expect(experience.characterProfile.genderPreferenceEligibility).toContain(preference);
          const again = await h.attempts.completeAttempt({
            principal,
            attemptId: completed.attempt.id,
          });
          expect(again.resultSnapshot).toEqual(snapshot);
          expect(again.outcome).toBe('already_completed');
          const changedPreference = preference === 'preferFemale' ? 'preferMale' : 'preferFemale';
          await expect(
            db.sql`update test_attempts set gender_preference=${changedPreference} where id=${completed.attempt.id}`,
          ).rejects.toThrow();
        }
        for (const value of snapshots.slice(1)) {
          expect(value.topMatches).toEqual(snapshots[0].topMatches);
          expect(value.normalizedDimensionScores).toEqual(snapshots[0].normalizedDimensionScores);
          expect(value.localDimensionScores).toEqual(snapshots[0].localDimensionScores);
        }
        report(
          `${key}-preferences`,
          snapshots.map((s) => ({
            characterId: s.finalCharacterId,
            preference: s.resultContentSnapshot.experience?.preference,
            selectedRawRank: s.resultContentSnapshot.experience?.selectedRawRank,
            rawRanking: s.resultContentSnapshot.experience?.rawTopMatches,
            normalized: s.normalizedDimensionScores,
            local: s.localDimensionScores,
          })),
        );
      },
      120000,
    );
    it('keeps a Jianghu completed snapshot and unfinished version replay usable after current retirement', async () => {
      for (const question of legacyDefinition.testVersion.snapshot.questions.slice(1))
        await h.attempts.saveAnswer({
          principal: legacyPrincipal,
          attemptId: legacyActive.id,
          questionId: question.id,
          optionId: legacyCompleted.answers.find((a) => a.questionId === question.id)!.optionId,
        });
      const done = await h.attempts.completeAttempt({
        principal: legacyPrincipal,
        attemptId: legacyActive.id,
      });
      expect(done.attempt.worldId).toBe('world.jianghu');
      expect(done.attempt.testVersion).toBe(legacyActive.testVersion);
      expect(done.resultSnapshot.resultContentSnapshot.experience).toBeUndefined();
      expect(
        (
          await h.attempts.completeAttempt({
            principal: legacyPrincipal,
            attemptId: legacyCompleted.attempt.id,
          })
        ).resultSnapshot,
      ).toEqual(legacyCompleted.resultSnapshot);
      expect(done.resultSnapshot.normalizedDimensionScores).toEqual(
        legacyCompleted.resultSnapshot.normalizedDimensionScores,
      );
      await expect(
        h.attempts.startAttempt({
          principal: legacyPrincipal,
          testSlug: legacyDefinition.testVersion.snapshot.test.slug,
        }),
      ).rejects.toMatchObject({ code: 'TEST_NOT_AVAILABLE' });
    });
    it('restores chronological branch state and pins old rules across draft edits and a new publication', async () => {
      const g = await graph('afterlight'),
        guest = await h.guestSessions.issue(),
        principal = { kind: 'anonymous' as const, anonymousIdentityId: guest.anonymousIdentity.id };
      const attempt = await h.attempts.startAttempt({
        principal,
        testSlug: g.test.slug,
        genderPreference: 'unrestricted',
      });
      const sample = Object.values(
        simulateWorldExperience(g, { sampleCount: 8, seed: 3, strategy: 'structured_profiles' })
          .goldenAnswers,
      )[0];
      const versionAnswers: TypedAnswerInput[] = sample.map((answer) => ({
        ...answer,
        response: answer.response ?? undefined,
      }));
      versionAnswers[0] = {
        questionId: g.questions[0].id,
        optionId: g.questions[0].options[0].id,
      };
      const completedBeforePublication = await complete('afterlight', versionAnswers);
      const frozenResultBeforePublication = completedBeforePublication.completed.resultSnapshot;
      await expect(
        h.attempts.saveAnswer({
          principal,
          attemptId: attempt.id,
          ...versionAnswers[2],
          response: versionAnswers[2].response ?? undefined,
        }),
      ).rejects.toThrow();
      for (const answer of versionAnswers.slice(0, 3))
        await h.attempts.saveAnswer({
          principal,
          attemptId: attempt.id,
          ...answer,
          response: answer.response ?? undefined,
        });
      const before = await h.attempts.getAttempt({ principal, attemptId: attempt.id });
      const reloaded = gate6Harness(
        db.cloud.unitOfWork,
        db.growth.unitOfWork,
        new PublishedContentService(db.studio),
      );
      expect(await reloaded.attempts.getAttempt({ principal, attemptId: attempt.id })).toEqual(
        before,
      );
      await expect(
        h.attempts.saveAnswer({
          principal,
          attemptId: attempt.id,
          ...versionAnswers[0],
          response: versionAnswers[0].response ?? undefined,
        }),
      ).rejects.toThrow();
      const q = g.questions[7];
      const value = {
        stableKey: q.stableKey,
        sortOrder: q.sortOrder,
        type: q.type,
        prompt: q.prompt,
        context: q.context,
        helperText: q.helperText,
        required: q.required,
        questionWeight: q.questionWeight,
        presentation: {
          ...q.presentation!,
          branch: q.presentation?.branch
            ? {
                ...q.presentation.branch,
                variants: q.presentation.branch.variants.map((v) => ({
                  ...v,
                  prompt:
                    v.id === 'water-short'
                      ? '储水只剩四格或更少，延迟的取水队该先向谁说明情况？'
                      : v.prompt,
                })),
              }
            : undefined,
        },
      };
      const command = studioCommandSchema.parse({
        action: 'updateQuestion',
        id: q.id,
        expectedRevision: q.revision,
        value,
      });
      await authoring.execute(actor, command);
      await expect(authoring.execute(actor, command)).rejects.toMatchObject({
        code: 'EDIT_CONFLICT',
      });
      const afterQuestionEdit = await graph('afterlight');
      await authoring.execute(
        actor,
        studioCommandSchema.parse({
          action: 'updateTest',
          id: afterQuestionEdit.test.id,
          expectedRevision: afterQuestionEdit.test.revision,
          value: {
            slug: afterQuestionEdit.test.slug,
            name: afterQuestionEdit.test.name,
            subtitle: afterQuestionEdit.test.subtitle,
            description: afterQuestionEdit.test.description,
            testType: afterQuestionEdit.test.testType,
            estimatedMinutes: afterQuestionEdit.test.estimatedMinutes,
            coverAsset: afterQuestionEdit.test.coverAsset,
            heroAsset: afterQuestionEdit.test.heroAsset,
            locale: afterQuestionEdit.test.locale,
            algorithmVersion: afterQuestionEdit.test.algorithmVersion,
            experience: {
              ...afterQuestionEdit.test.experience!,
              contentVersion: 'gate7.afterlight.v2',
            },
          },
        }),
      );
      const fresh = await graph('afterlight');
      await publication.publish(actor, {
        testId: g.test.id,
        expectedRevision: fresh.test.revision,
        idempotencyKey: randomUUID(),
        notes: 'Gate 7 Afterlight Q8 threshold copy correction',
        status: 'published',
      });
      for (const answer of versionAnswers.slice(3, 8))
        await reloaded.attempts.saveAnswer({
          principal,
          attemptId: attempt.id,
          ...answer,
          response: answer.response ?? undefined,
        });
      const oldQ8 = await reloaded.attempts.getAttempt({ principal, attemptId: attempt.id });
      expect(oldQ8.answers[7].presentationSnapshot?.prompt).toBe(
        '储水已经不足四格，延迟的取水队该先向谁说明情况？',
      );
      for (const answer of versionAnswers.slice(8))
        await reloaded.attempts.saveAnswer({
          principal,
          attemptId: attempt.id,
          ...answer,
          response: answer.response ?? undefined,
        });
      const result = await reloaded.attempts.completeAttempt({ principal, attemptId: attempt.id });
      expect(result.attempt.testVersion).toBe(attempt.testVersion);
      expect(result.answers.slice(0, 3)).toEqual(before.answers);
      expect(result.answers[7].presentationSnapshot?.prompt).toBe(
        '储水已经不足四格，延迟的取水队该先向谁说明情况？',
      );
      expect(
        (
          await reloaded.attempts.completeAttempt({
            principal: completedBeforePublication.principal,
            attemptId: completedBeforePublication.completed.attempt.id,
          })
        ).resultSnapshot,
      ).toEqual(frozenResultBeforePublication);
      const next = await h.attempts.startAttempt({
        principal,
        testSlug: g.test.slug,
        genderPreference: 'unrestricted',
      });
      expect(next.testVersion).not.toBe(attempt.testVersion);
      for (const answer of versionAnswers.slice(0, 8))
        await h.attempts.saveAnswer({
          principal,
          attemptId: next.id,
          ...answer,
          response: answer.response ?? undefined,
        });
      const newQ8 = await h.attempts.getAttempt({ principal, attemptId: next.id });
      expect(newQ8.answers[7].presentationSnapshot?.prompt).toBe(
        '储水只剩四格或更少，延迟的取水队该先向谁说明情况？',
      );
      for (const answer of versionAnswers.slice(8))
        await h.attempts.saveAnswer({
          principal,
          attemptId: next.id,
          ...answer,
          response: answer.response ?? undefined,
        });
      const newResult = await h.attempts.completeAttempt({ principal, attemptId: next.id });
      expect(newResult.answers[7].presentationSnapshot?.prompt).toBe(
        '储水只剩四格或更少，延迟的取水队该先向谁说明情况？',
      );
      report('branch-refresh-version-replay', {
        oldVersion: attempt.testVersion,
        newVersion: next.testVersion,
        oldContentVersion: g.test.experience?.contentVersion,
        newContentVersion: fresh.test.experience?.contentVersion,
        oldQ8Prompt: result.answers[7].presentationSnapshot?.prompt,
        newQ8Prompt: newResult.answers[7].presentationSnapshot?.prompt,
        completedV1ResultUnchanged: true,
        answers: result.answers.map((a) => ({
          questionId: a.questionId,
          response: a.response,
          presentation: a.presentationSnapshot,
        })),
        pastDecisionLocked: true,
        chronologicalRequired: true,
        casConflict: true,
      });
    }, 60000);
    it('claims new results, keeps two-world Stage Profile and collection portraits, and leaves preview read-only', async () => {
      const guest = await h.guestSessions.issue(),
        principal = { kind: 'anonymous' as const, anonymousIdentityId: guest.anonymousIdentity.id };
      const completed = [];
      for (const key of ['three-kingdoms', 'honor-of-kings'] as const) {
        const g = await graph(key);
        completed.push(
          (
            await complete(
              key,
              Object.values(
                simulateWorldExperience(g, {
                  sampleCount: 8,
                  seed: 6,
                  strategy: 'structured_profiles',
                }).goldenAnswers,
              )[0],
              'unrestricted',
              principal,
            )
          ).completed,
        );
      }
      const registered = await h.mockAuth.register();
      await h.claims.claimGuestHistory({
        principal: registered.principal,
        rawGuestToken: guest.rawToken,
        idempotencyKey: randomUUID(),
      });
      await h.growth.lifecycle.reconcileUser(registered.principal.userId);
      const owner = { kind: 'user' as const, id: registered.principal.userId },
        profile = await h.growth.profiles.get(owner),
        collection = await h.growth.profiles.collection(owner);
      expect(profile.exploredWorldCount).toBe(2);
      expect(profile.completedTestCount).toBe(2);
      expect(profile.sourceResultIds).toEqual(
        expect.arrayContaining(completed.map((r) => r.resultSnapshot.id)),
      );
      expect(JSON.stringify(collection)).toContain('/assets/gate-7/');
      const g = await graph('three-kingdoms'),
        simulation = simulateWorldExperience(g, {
          sampleCount: 8,
          seed: 2,
          strategy: 'structured_profiles',
        }),
        [id, answers] = Object.entries(simulation.goldenAnswers)[0];
      const before =
        await db.sql`select (select count(*) from test_attempts) as attempts,(select count(*) from result_snapshots) as results,(select count(*) from profile_snapshots) as profiles`;
      expect(
        buildStudioExperiencePreview(g, id, 'unrestricted', answers).record.result?.characterId,
      ).toBe(id);
      expect(
        await db.sql`select (select count(*) from test_attempts) as attempts,(select count(*) from result_snapshots) as results,(select count(*) from profile_snapshots) as profiles`,
      ).toEqual(before);
      report('claim-stage-preview', {
        exploredWorldCount: profile.exploredWorldCount,
        completedTestCount: profile.completedTestCount,
        sourceResultIds: profile.sourceResultIds,
        previewWrites: false,
      });
    }, 60000);
  },
);

suite('Gate 6 formal database to Gate 7 additive migration', () => {
  it('preserves historical rows byte-for-byte and reads them with the new adapter after two migration runs', async () => {
    const db = await openGate6Database('gate6');
    let cloud: ReturnType<typeof createPostgresCloudIdentityPersistence> | undefined,
      studio: ReturnType<typeof createPostgresStudioPersistence> | undefined;
    try {
      const { published } = await publishGate6Worlds(db.studio),
        h = gate6Harness(db.cloud.unitOfWork, db.growth.unitOfWork, published),
        guest = await h.guestSessions.issue();
      const completed = await h.complete({ kind: 'anonymous', id: guest.anonymousIdentity.id });
      const before = {
        attempts: await db.sql`select * from test_attempts order by id`,
        answers: await db.sql`select * from answers order by id`,
        results: await db.sql`select * from result_snapshots order by id`,
        publications: await db.sql`select * from studio_publications order by id`,
        bindings: await db.sql`select * from attempt_publication_bindings order by attempt_id`,
      };
      await db.upgrade();
      await db.upgrade();
      expect(
        (await db.sql`select * from test_attempts order by id`).map(
          ({ gender_preference: added, ...r }) => {
            void added;
            return r;
          },
        ),
      ).toEqual(before.attempts);
      expect(
        (await db.sql`select * from answers order by id`).map(
          ({ response, presentation_snapshot, ...r }) => {
            void response;
            void presentation_snapshot;
            return r;
          },
        ),
      ).toEqual(before.answers);
      expect(await db.sql`select * from result_snapshots order by id`).toEqual(before.results);
      expect(await db.sql`select * from studio_publications order by id`).toEqual(
        before.publications,
      );
      expect(await db.sql`select * from attempt_publication_bindings order by attempt_id`).toEqual(
        before.bindings,
      );
      cloud = createPostgresCloudIdentityPersistence({ databaseUrl: db.url });
      studio = createPostgresStudioPersistence({ databaseUrl: db.url });
      const current = gate6Harness(
        cloud.unitOfWork,
        db.growth.unitOfWork,
        new PublishedContentService(studio),
      );
      expect(
        (
          await current.attempts.completeAttempt({
            principal: { kind: 'anonymous', anonymousIdentityId: guest.anonymousIdentity.id },
            attemptId: completed.attempt.id,
          })
        ).resultSnapshot,
      ).toEqual(completed.resultSnapshot);
      report('gate6-to-gate7-upgrade', {
        baseline: 'd3a8b660c7e989b79c301930af4303af4d1448a6',
        migrationRuns: 2,
        preexistingColumnsUnchanged: true,
        newNullableColumns: true,
        newAdapterHistoricalRead: true,
        resultSnapshotId: completed.resultSnapshot.id,
      });
    } finally {
      await cloud?.close();
      await studio?.close();
      await db.close();
    }
  }, 60000);
});
