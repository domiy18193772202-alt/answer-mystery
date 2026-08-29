import { GLOBAL_DIMENSION_IDS } from '@answer-mystery/personality-engine';
import {
  GrowthApplicationError,
  type GrowthOwner,
  type GrowthUnitOfWork,
  type ProfileObservation,
  type StageProfile,
} from '@answer-mystery/domain/growth';
import {
  growthFingerprint,
  growthId,
  ownedObservations,
  requireGrowthOwner,
} from './growth-support';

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
): StageProfile {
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
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}
  async get(owner: GrowthOwner): Promise<StageProfile> {
    return this.unitOfWork.run(async (tx) => {
      await requireGrowthOwner(tx, owner, this.now());
      const profile = aggregateStageProfile(owner, await ownedObservations(tx, owner), this.now());
      if (profile.completedTestCount === 0) return profile;
      const existing = await tx.profiles.find(owner, profile.sourceFingerprint);
      return existing ?? tx.profiles.append(profile);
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
