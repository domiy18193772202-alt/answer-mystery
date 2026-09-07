import { GLOBAL_DIMENSION_IDS } from '@answer-mystery/personality-engine';
import {
  GrowthApplicationError,
  type GrowthOwner,
  type GrowthUnitOfWork,
  type ProfileObservation,
  type ProfileTimelinePage,
  type ResultProfileEvolution,
  type StageProfileV1,
  type StageProfileV2,
} from '@answer-mystery/domain/growth';
import {
  growthFingerprint,
  growthId,
  ownedObservations,
  requireGrowthOwner,
} from './growth-support';
import { ProfileCheckpointService } from './profile-checkpoint-service';
import { compareRetake } from './stage-profile-v2';

function measurement(observation: ProfileObservation, dimensionId: string): number | null {
  const entries = observation.snapshot.normalizedDimensionScores.entries.filter(
    (entry) => entry.dimensionId === dimensionId,
  );
  if (entries.length > 1) throw new GrowthApplicationError('INVARIANT_FAILURE');
  const entry = entries[0];
  if (!entry?.measured || entry.coverage <= 0) return null;
  if (!Number.isFinite(entry.normalized) || entry.normalized < 0 || entry.normalized > 100)
    throw new GrowthApplicationError('INVARIANT_FAILURE');
  return entry.normalized;
}
const round = (value: number) => Math.round(value * 100) / 100;
const mean = (values: readonly number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

/** Equal weight per measured completed result, never per character label or browsing event. */
export function aggregateStageProfile(
  owner: GrowthOwner,
  input: readonly ProfileObservation[],
  generatedAt: string,
  profileId: string = growthId(),
): StageProfileV1 {
  const seen = new Set<string>();
  for (const { attempt, snapshot } of input) {
    const owned =
      owner.kind === 'user'
        ? attempt.userId === owner.id
        : attempt.anonymousIdentityId === owner.id;
    if (
      !owned ||
      attempt.status !== 'completed' ||
      !attempt.completedAt ||
      snapshot.attemptId !== attempt.id ||
      snapshot.supersedesResultSnapshotId !== null ||
      seen.has(attempt.id)
    )
      throw new GrowthApplicationError('INVARIANT_FAILURE');
    seen.add(attempt.id);
  }
  const observations = [...input].sort(
    (a, b) =>
      a.attempt.completedAt!.localeCompare(b.attempt.completedAt!) ||
      a.attempt.id.localeCompare(b.attempt.id),
  );
  const recentSix = observations.slice(-6);
  const temporalCoverage =
    recentSix.length === 6 &&
    new Set(recentSix.map((entry) => entry.attempt.completedAt!.slice(0, 10))).size >= 2;
  const globalDimensions = GLOBAL_DIMENSION_IDS.map((dimensionId) => {
    const values = observations
      .map((entry) => measurement(entry, dimensionId))
      .filter((value): value is number => value !== null);
    const earlier = recentSix
      .slice(0, 3)
      .map((entry) => measurement(entry, dimensionId))
      .filter((value): value is number => value !== null);
    const recent = recentSix
      .slice(3)
      .map((entry) => measurement(entry, dimensionId))
      .filter((value): value is number => value !== null);
    return {
      dimensionId,
      value: values.length ? round(mean(values)) : null,
      observationCount: values.length,
      recentDelta:
        temporalCoverage && earlier.length === 3 && recent.length === 3
          ? round(mean(recent) - mean(earlier))
          : null,
    };
  });
  const distribution = new Map<
    string,
    { worldId: string; worldName: string; worldSlug: string | null; count: number }
  >();
  for (const { attempt, snapshot } of observations) {
    const current = distribution.get(attempt.worldId);
    distribution.set(attempt.worldId, {
      worldId: attempt.worldId,
      worldName: snapshot.resultContentSnapshot.worldName ?? attempt.worldId,
      worldSlug: snapshot.resultContentSnapshot.worldSlug ?? null,
      count: (current?.count ?? 0) + 1,
    });
  }
  const completedTestCount = observations.length;
  const exploredWorldCount = distribution.size;
  const dimensionObservationCount = globalDimensions.reduce(
    (count, dimension) => count + dimension.observationCount,
    0,
  );
  const profileConfidence =
    completedTestCount >= 8 &&
    exploredWorldCount >= 3 &&
    globalDimensions.every((dimension) => dimension.observationCount >= 4)
      ? 'ESTABLISHED'
      : completedTestCount >= 3 && exploredWorldCount >= 2 && dimensionObservationCount >= 16
        ? 'MULTI_WORLD'
        : completedTestCount >= 2 && dimensionObservationCount >= 8
          ? 'GROWING'
          : 'LOW_OBSERVATION';
  const sourceResultIds = observations.map((entry) => entry.snapshot.id);
  return {
    profileId,
    ownerId: owner.id,
    ownerKind: owner.kind,
    profileVersion: 'STAGE_PROFILE_V1',
    generatedAt,
    sourceFingerprint: growthFingerprint(['STAGE_PROFILE_V1', sourceResultIds]),
    sourceResultIds,
    completedTestCount,
    exploredWorldCount,
    globalDimensions,
    dimensionObservationCount,
    recentIdentities: [...observations]
      .reverse()
      .slice(0, 12)
      .map(({ attempt, snapshot }) => ({
        attemptId: attempt.id,
        characterId: snapshot.finalCharacterId,
        displayName: snapshot.resultContentSnapshot.displayName,
        worldId: attempt.worldId,
        worldSlug: snapshot.resultContentSnapshot.worldSlug ?? null,
        worldName: snapshot.resultContentSnapshot.worldName ?? attempt.worldId,
        testSlug: snapshot.resultContentSnapshot.testSlug ?? null,
        completedAt: attempt.completedAt!,
        oneLineResult: snapshot.resultContentSnapshot.oneLineResult,
        portraitAsset: snapshot.resultContentSnapshot.portraitAsset ?? null,
      })),
    worldDistribution: [...distribution.values()].sort((a, b) =>
      a.worldId.localeCompare(b.worldId),
    ),
    profileConfidence,
    trendAvailability: globalDimensions.some((dimension) => dimension.recentDelta !== null)
      ? 'AVAILABLE'
      : 'TREND_NOT_ENOUGH_DATA',
  };
}

export class StageProfileService {
  constructor(
    private readonly unitOfWork: GrowthUnitOfWork,
    private readonly checkpoints: ProfileCheckpointService,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}
  async get(owner: GrowthOwner): Promise<StageProfileV2> {
    return this.checkpoints.ensure(owner, 'RECONCILIATION');
  }
  async resultEvolution(owner: GrowthOwner, attemptId: string): Promise<ResultProfileEvolution> {
    if (!/^[A-Za-z0-9._:-]{1,128}$/.test(attemptId)) throw new GrowthApplicationError('VALIDATION');
    await this.checkpoints.ensure(owner, 'RECONCILIATION');
    return this.unitOfWork.run(async (tx) => {
      await requireGrowthOwner(tx, owner, this.now());
      const observations = await ownedObservations(tx, owner);
      const current = observations.find((observation) => observation.attempt.id === attemptId);
      if (!current) throw new GrowthApplicationError('NOT_FOUND');
      const family = observations.filter(
        (observation) => observation.attempt.testId === current.attempt.testId,
      );
      const index = family.findIndex((observation) => observation.attempt.id === attemptId);
      const previous = index > 0 ? family[index - 1]! : null;
      const triggered = await tx.profiles.findByTriggerResult(owner, current.snapshot.id);
      return {
        attemptId,
        checkpointProfileId: triggered?.profileId ?? null,
        checkpointReason: triggered?.checkpointReason ?? null,
        firstObservationForTestFamily: index === 0,
        retake: previous ? compareRetake(current, previous) : null,
        longTermChange: triggered?.overallChange ?? null,
        longTermDimensionChanges: triggered?.dimensionChanges ?? [],
      };
    });
  }
  async timeline(
    owner: GrowthOwner,
    input: { readonly cursor?: string; readonly limit?: number } = {},
  ): Promise<ProfileTimelinePage> {
    const limit = input.limit ?? 12;
    if (!Number.isInteger(limit) || limit < 1 || limit > 50)
      throw new GrowthApplicationError('VALIDATION');
    const before = input.cursor ? decodeTimelineCursor(input.cursor) : undefined;
    await this.checkpoints.ensure(owner, 'RECONCILIATION');
    return this.unitOfWork.run(async (tx) => {
      await requireGrowthOwner(tx, owner, this.now());
      const facts = await tx.profiles.listTimelineFacts(owner, { before, limit: limit + 1 });
      const visible = facts.slice(0, limit);
      const triggerChanges = new Map(
        facts.flatMap((fact) =>
          fact.kind === 'PROFILE' && fact.profile.triggerResultId
            ? [[fact.profile.triggerResultId, fact.profile.overallChange] as const]
            : [],
        ),
      );
      return {
        events: visible.map((fact) => {
          if (fact.kind === 'COMPLETION')
            return {
              type: fact.isRetake ? ('RETAKE' as const) : ('TEST_COMPLETED' as const),
              id: fact.key,
              occurredAt: fact.occurredAt,
              attemptId: fact.attemptId,
              testFamilyId: fact.testFamilyId,
              testVersion: fact.testVersion,
              worldId: fact.worldId,
              worldName: fact.worldName,
              worldSlug: fact.worldSlug,
              testSlug: fact.testSlug,
              identityName: fact.identityName,
              resultPath: `/my-mystery/results/${encodeURIComponent(fact.attemptId)}`,
              profileChange: triggerChanges.get(fact.resultId) ?? null,
            };
          if (fact.kind === 'PROFILE')
            return {
              type: 'PROFILE_CHECKPOINT' as const,
              id: fact.key,
              occurredAt: fact.occurredAt,
              profileId: fact.profile.profileId,
              reason: fact.profile.checkpointReason,
              overallChange: fact.profile.overallChange,
              legacyBaseline: fact.profile.legacyBaseline,
            };
          return {
            type: 'CLAIM_CONTINUITY' as const,
            id: fact.key,
            occurredAt: fact.occurredAt,
            claimedAttemptCount: fact.claimedAttemptCount,
          };
        }),
        nextCursor:
          facts.length > limit
            ? encodeTimelineCursor(visible.at(-1)!.occurredAt, visible.at(-1)!.key)
            : null,
      };
    });
  }
  async collection(owner: GrowthOwner) {
    return this.unitOfWork.run(async (tx) => {
      await requireGrowthOwner(tx, owner, this.now());
      const entries = new Map<
        string,
        {
          characterId: string;
          displayName: string;
          worldId: string;
          worldName: string;
          worldSlug: string | null;
          highestMatchScore: number;
          firstAcquiredAt: string;
          lastAcquiredAt: string;
          acquiredCount: number;
          latestAttemptId: string;
          portraitAsset?: string | null;
        }
      >();
      for (const { attempt, snapshot } of await ownedObservations(tx, owner)) {
        const key = `${attempt.worldId}:${snapshot.finalCharacterId}`;
        const previous = entries.get(key);
        entries.set(key, {
          characterId: snapshot.finalCharacterId,
          displayName: snapshot.resultContentSnapshot.displayName,
          worldId: attempt.worldId,
          worldName: snapshot.resultContentSnapshot.worldName ?? attempt.worldId,
          worldSlug: snapshot.resultContentSnapshot.worldSlug ?? null,
          highestMatchScore: Math.max(previous?.highestMatchScore ?? 0, snapshot.matchScore),
          firstAcquiredAt: previous?.firstAcquiredAt ?? attempt.completedAt!,
          lastAcquiredAt: attempt.completedAt!,
          acquiredCount: (previous?.acquiredCount ?? 0) + 1,
          latestAttemptId: attempt.id,
          ...(snapshot.resultContentSnapshot.experience
            ? { portraitAsset: snapshot.resultContentSnapshot.portraitAsset ?? null }
            : {}),
        });
      }
      return {
        authenticated: owner.kind === 'user',
        totalIdentities: entries.size,
        entries: [...entries.values()].sort(
          (a, b) =>
            b.lastAcquiredAt.localeCompare(a.lastAcquiredAt) ||
            a.characterId.localeCompare(b.characterId),
        ),
      };
    });
  }
}

function encodeTimelineCursor(occurredAt: string, key: string): string {
  return Buffer.from(JSON.stringify({ occurredAt, key }), 'utf8').toString('base64url');
}

function decodeTimelineCursor(cursor: string): { occurredAt: string; key: string } {
  if (!/^[A-Za-z0-9_-]{8,1024}$/.test(cursor)) throw new GrowthApplicationError('VALIDATION');
  try {
    const value: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (
      typeof value !== 'object' ||
      value === null ||
      Array.isArray(value) ||
      !('occurredAt' in value) ||
      !('key' in value) ||
      typeof value.occurredAt !== 'string' ||
      !Number.isFinite(Date.parse(value.occurredAt)) ||
      typeof value.key !== 'string' ||
      !/^(completion|profile|claim):[A-Za-z0-9._:-]{1,128}$/.test(value.key)
    )
      throw new Error('invalid cursor');
    return { occurredAt: value.occurredAt, key: value.key };
  } catch {
    throw new GrowthApplicationError('VALIDATION');
  }
}
