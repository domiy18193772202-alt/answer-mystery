import { GLOBAL_DIMENSION_IDS } from '@answer-mystery/personality-engine';
import {
  GrowthApplicationError,
  type GrowthOwner,
  type ProfileCatalogEntry,
  type ProfileChangeClassification,
  type ProfileConfidence,
  type ProfileDimensionChange,
  type ProfileObservation,
  type ProfileRecommendation,
  type RetakeComparison,
  type RetakeDimensionDelta,
  type StageProfileV2,
} from '@answer-mystery/domain/growth';
import { growthFingerprint, growthId } from './growth-support';

export const STAGE_PROFILE_V2_CONSTANTS = Object.freeze({
  engineVersion: 'STAGE_PROFILE_V2' as const,
  sourceModelVersion: 'CANONICAL_TEST_FAMILY_WORLD_NORMALIZED_V1' as const,
  noMaterialChangeUpperExclusive: 3,
  smallChangeUpperExclusive: 8,
  crossWorldConsistentSpreadMax: 10,
  crossWorldMixedSpreadMax: 24,
  longitudinalStableMeanDeltaMax: 8,
  longitudinalChangingMeanDeltaMax: 18,
});

const round = (value: number) => Math.round(value * 100) / 100;
const mean = (values: readonly number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

function measuredGlobal(observation: ProfileObservation, dimensionId: string): number | null {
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

function measuredLocal(observation: ProfileObservation): ReadonlyMap<string, number> {
  const values = new Map<string, number>();
  for (const entry of observation.snapshot.localDimensionScores.entries) {
    if (values.has(entry.dimensionId)) throw new GrowthApplicationError('INVARIANT_FAILURE');
    if (!entry.measured || entry.coverage <= 0) continue;
    if (!Number.isFinite(entry.normalized) || entry.normalized < 0 || entry.normalized > 100)
      throw new GrowthApplicationError('INVARIANT_FAILURE');
    values.set(entry.dimensionId, entry.normalized);
  }
  return values;
}

function assertObservations(
  owner: GrowthOwner,
  input: readonly ProfileObservation[],
): readonly ProfileObservation[] {
  const attempts = new Set<string>();
  const results = new Set<string>();
  for (const { attempt, snapshot } of input) {
    const owned =
      owner.kind === 'user'
        ? attempt.userId === owner.id && attempt.anonymousIdentityId === null
        : attempt.anonymousIdentityId === owner.id && attempt.userId === null;
    if (
      !owned ||
      attempt.status !== 'completed' ||
      !attempt.completedAt ||
      snapshot.attemptId !== attempt.id ||
      snapshot.supersedesResultSnapshotId !== null ||
      snapshot.testVersion !== attempt.testVersion ||
      snapshot.modelVersion !== attempt.modelVersion ||
      snapshot.resultTemplateVersion !== attempt.resultTemplateVersion ||
      attempts.has(attempt.id) ||
      results.has(snapshot.id)
    )
      throw new GrowthApplicationError('INVARIANT_FAILURE');
    attempts.add(attempt.id);
    results.add(snapshot.id);
    for (const dimensionId of GLOBAL_DIMENSION_IDS)
      measuredGlobal({ attempt, snapshot }, dimensionId);
    measuredLocal({ attempt, snapshot });
  }
  return [...input].sort(
    (left, right) =>
      left.attempt.completedAt!.localeCompare(right.attempt.completedAt!) ||
      left.attempt.id.localeCompare(right.attempt.id),
  );
}

export function classifyProfileChange(delta: number): ProfileChangeClassification {
  const magnitude = Math.abs(delta);
  if (magnitude < STAGE_PROFILE_V2_CONSTANTS.noMaterialChangeUpperExclusive)
    return 'NO_MATERIAL_CHANGE';
  if (magnitude < STAGE_PROFILE_V2_CONSTANTS.smallChangeUpperExclusive) return 'SMALL_CHANGE';
  return 'NOTABLE_CHANGE';
}

function latestPerTestFamily(
  observations: readonly ProfileObservation[],
): readonly ProfileObservation[] {
  const latest = new Map<string, ProfileObservation>();
  for (const observation of observations) latest.set(observation.attempt.testId, observation);
  return [...latest.values()].sort(
    (left, right) =>
      left.attempt.worldId.localeCompare(right.attempt.worldId) ||
      left.attempt.testId.localeCompare(right.attempt.testId) ||
      left.attempt.completedAt!.localeCompare(right.attempt.completedAt!) ||
      left.attempt.id.localeCompare(right.attempt.id),
  );
}

function coverageLevel(worldCount: number, testFamilyCount: number): ProfileConfidence {
  if (worldCount >= 4) return 'ESTABLISHED';
  if (worldCount >= 2) return 'MULTI_WORLD';
  if (testFamilyCount >= 2) return 'GROWING';
  return 'LOW_OBSERVATION';
}

function profileConfidence(
  canonical: readonly ProfileObservation[],
  dimensionWorldCounts: readonly number[],
): ProfileConfidence {
  const worlds = new Set(canonical.map((entry) => entry.attempt.worldId)).size;
  const families = new Set(canonical.map((entry) => entry.attempt.testId)).size;
  if (worlds >= 4 && families >= 4 && dimensionWorldCounts.every((count) => count >= 3))
    return 'ESTABLISHED';
  if (worlds >= 2 && families >= 2 && dimensionWorldCounts.some((count) => count >= 2))
    return 'MULTI_WORLD';
  if (families >= 2) return 'GROWING';
  return 'LOW_OBSERVATION';
}

function recommendation(
  catalog: readonly ProfileCatalogEntry[],
  observations: readonly ProfileObservation[],
  canonical: readonly ProfileObservation[],
): ProfileRecommendation | null {
  const value = (
    candidate: ProfileCatalogEntry,
    reason: ProfileRecommendation['reason'],
  ): ProfileRecommendation => ({
    worldId: candidate.worldId,
    worldSlug: candidate.worldSlug,
    worldName: candidate.worldName,
    testFamilyId: candidate.testFamilyId,
    testSlug: candidate.testSlug,
    reason,
  });
  const ordered = [...catalog].sort(
    (left, right) =>
      left.sortOrder - right.sortOrder ||
      left.worldId.localeCompare(right.worldId) ||
      left.testFamilyId.localeCompare(right.testFamilyId),
  );
  if (new Set(ordered.map((entry) => entry.testFamilyId)).size !== ordered.length)
    throw new GrowthApplicationError('INVARIANT_FAILURE');
  const exploredWorlds = new Set(canonical.map((entry) => entry.attempt.worldId));
  const completedFamilies = new Set(canonical.map((entry) => entry.attempt.testId));
  const unexplored = ordered.find((entry) => !exploredWorlds.has(entry.worldId));
  const coverageGain = ordered.find((entry) => !completedFamilies.has(entry.testFamilyId));
  const candidate = unexplored ?? coverageGain;
  if (candidate) return value(candidate, unexplored ? 'UNEXPLORED_WORLD' : 'COVERAGE_GAIN');
  if (!ordered.length) return null;
  const latestByFamily = new Map<string, ProfileObservation>();
  for (const observation of observations)
    latestByFamily.set(observation.attempt.testId, observation);
  const retakeCandidate = [...ordered].sort((left, right) => {
    const leftAt = latestByFamily.get(left.testFamilyId)?.attempt.completedAt ?? '';
    const rightAt = latestByFamily.get(right.testFamilyId)?.attempt.completedAt ?? '';
    return (
      leftAt.localeCompare(rightAt) ||
      left.sortOrder - right.sortOrder ||
      left.testFamilyId.localeCompare(right.testFamilyId)
    );
  })[0]!;
  const hasRetake = observations.length > completedFamilies.size;
  return value(retakeCandidate, hasRetake ? 'RETAKE_FOR_CHANGE' : 'ALL_WORLDS_EXPLORED');
}

export function compareRetake(
  current: ProfileObservation,
  previous: ProfileObservation,
): RetakeComparison {
  if (
    current.attempt.testId !== previous.attempt.testId ||
    current.attempt.worldId !== previous.attempt.worldId ||
    current.attempt.completedAt! < previous.attempt.completedAt!
  )
    throw new GrowthApplicationError('INVARIANT_FAILURE');
  const deltas: RetakeDimensionDelta[] = [];
  for (const dimensionId of GLOBAL_DIMENSION_IDS) {
    const before = measuredGlobal(previous, dimensionId);
    const after = measuredGlobal(current, dimensionId);
    if (before === null || after === null) continue;
    const delta = round(after - before);
    deltas.push({
      dimensionId,
      scope: 'global',
      before,
      after,
      delta,
      classification: classifyProfileChange(delta),
    });
  }
  const previousLocal = measuredLocal(previous);
  const currentLocal = measuredLocal(current);
  for (const dimensionId of [...currentLocal.keys()].sort()) {
    const before = previousLocal.get(dimensionId);
    const after = currentLocal.get(dimensionId)!;
    if (before === undefined) continue;
    const delta = round(after - before);
    deltas.push({
      dimensionId,
      scope: 'local',
      before,
      after,
      delta,
      classification: classifyProfileChange(delta),
    });
  }
  return {
    testFamilyId: current.attempt.testId,
    worldId: current.attempt.worldId,
    currentAttemptId: current.attempt.id,
    previousAttemptId: previous.attempt.id,
    currentCompletedAt: current.attempt.completedAt!,
    previousCompletedAt: previous.attempt.completedAt!,
    currentTestVersion: current.attempt.testVersion,
    previousTestVersion: previous.attempt.testVersion,
    currentCharacter: {
      id: current.snapshot.finalCharacterId,
      displayName: current.snapshot.resultContentSnapshot.displayName,
    },
    previousCharacter: {
      id: previous.snapshot.finalCharacterId,
      displayName: previous.snapshot.resultContentSnapshot.displayName,
    },
    dimensionDeltas: deltas,
  };
}

export function aggregateStageProfileV2(input: {
  readonly owner: GrowthOwner;
  readonly observations: readonly ProfileObservation[];
  readonly catalog: readonly ProfileCatalogEntry[];
  readonly generatedAt: string;
  readonly checkpointReason: StageProfileV2['checkpointReason'];
  readonly triggerResultId?: string | null;
  readonly previous?: StageProfileV2 | null;
  readonly profileId?: string;
}): StageProfileV2 {
  const observations = assertObservations(input.owner, input.observations);
  const canonical = latestPerTestFamily(observations);
  const previousByDimension = new Map(
    (input.previous?.globalDimensions ?? []).map((dimension) => [dimension.dimensionId, dimension]),
  );
  const byFamily = new Map<string, ProfileObservation[]>();
  for (const observation of observations) {
    const family = byFamily.get(observation.attempt.testId) ?? [];
    family.push(observation);
    byFamily.set(observation.attempt.testId, family);
  }
  const dimensionChanges: ProfileDimensionChange[] = [];
  const globalDimensions = GLOBAL_DIMENSION_IDS.map((dimensionId) => {
    const families = canonical.flatMap((observation) =>
      measuredGlobal(observation, dimensionId) === null ? [] : [observation],
    );
    const byWorld = new Map<string, number[]>();
    for (const observation of families) {
      const values = byWorld.get(observation.attempt.worldId) ?? [];
      values.push(measuredGlobal(observation, dimensionId)!);
      byWorld.set(observation.attempt.worldId, values);
    }
    const worldValues = [...byWorld.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([, values]) => round(mean(values)));
    const value = worldValues.length ? round(mean(worldValues)) : null;
    const spread =
      worldValues.length >= 2 ? Math.max(...worldValues) - Math.min(...worldValues) : null;
    const crossWorldConsistency =
      spread === null
        ? ('EVIDENCE_LOW' as const)
        : spread <= STAGE_PROFILE_V2_CONSTANTS.crossWorldConsistentSpreadMax
          ? ('CONSISTENT' as const)
          : spread <= STAGE_PROFILE_V2_CONSTANTS.crossWorldMixedSpreadMax
            ? ('MIXED' as const)
            : ('CONTEXT_VARIATION' as const);
    const longitudinalDeltas: number[] = [];
    for (const history of byFamily.values()) {
      for (let index = 1; index < history.length; index += 1) {
        const before = measuredGlobal(history[index - 1]!, dimensionId);
        const after = measuredGlobal(history[index]!, dimensionId);
        if (before !== null && after !== null) longitudinalDeltas.push(Math.abs(after - before));
      }
    }
    const longitudinalMean = longitudinalDeltas.length ? mean(longitudinalDeltas) : null;
    const longitudinalStability =
      longitudinalMean === null
        ? ('EVIDENCE_LOW' as const)
        : longitudinalMean <= STAGE_PROFILE_V2_CONSTANTS.longitudinalStableMeanDeltaMax
          ? ('STABLE' as const)
          : longitudinalMean <= STAGE_PROFILE_V2_CONSTANTS.longitudinalChangingMeanDeltaMax
            ? ('CHANGING' as const)
            : ('VARIABLE' as const);
    const previousValue = previousByDimension.get(dimensionId)?.value ?? null;
    const recentDelta =
      value !== null && previousValue !== null ? round(value - previousValue) : null;
    if (recentDelta !== null)
      dimensionChanges.push({
        dimensionId,
        before: previousValue!,
        after: value!,
        delta: recentDelta,
        classification: classifyProfileChange(recentDelta),
      });
    return {
      dimensionId,
      value,
      observationCount: families.length,
      recentDelta,
      contributingWorldCount: byWorld.size,
      contributingTestFamilyCount: families.length,
      canonicalResultCount: families.length,
      coverageLevel: coverageLevel(byWorld.size, families.length),
      crossWorldConsistency,
      crossWorldConsistencyScore: spread === null ? null : round(Math.max(0, 100 - spread)),
      longitudinalStability,
      longitudinalStabilityScore:
        longitudinalMean === null ? null : round(Math.max(0, 100 - longitudinalMean)),
    };
  });
  const rank: Record<ProfileChangeClassification, number> = {
    NO_MATERIAL_CHANGE: 0,
    SMALL_CHANGE: 1,
    NOTABLE_CHANGE: 2,
  };
  const overallChange = dimensionChanges.reduce<ProfileChangeClassification>(
    (current, change) =>
      rank[change.classification] > rank[current] ? change.classification : current,
    'NO_MATERIAL_CHANGE',
  );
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
  const sourceResultIds = observations.map((entry) => entry.snapshot.id);
  const canonicalResultIds = canonical.map((entry) => entry.snapshot.id).sort();
  const confidence = profileConfidence(
    canonical,
    globalDimensions.map((dimension) => dimension.contributingWorldCount),
  );
  return {
    profileId: input.profileId ?? growthId(),
    ownerId: input.owner.id,
    ownerKind: input.owner.kind,
    profileVersion: 'STAGE_PROFILE_V2',
    checkpointReason: input.checkpointReason,
    triggerResultId: input.triggerResultId ?? null,
    previousProfileId: input.previous?.profileId ?? null,
    legacyBaseline: input.checkpointReason === 'LEGACY_BASELINE',
    generatedAt: input.generatedAt,
    sourceFingerprint: growthFingerprint([
      STAGE_PROFILE_V2_CONSTANTS.engineVersion,
      STAGE_PROFILE_V2_CONSTANTS.sourceModelVersion,
      [...sourceResultIds].sort(),
      canonicalResultIds,
    ]),
    sourceResultIds,
    canonicalResultIds,
    completedTestCount: observations.length,
    completedTestFamilyCount: canonical.length,
    exploredWorldCount: distribution.size,
    globalDimensions,
    dimensionObservationCount: globalDimensions.reduce(
      (count, dimension) => count + dimension.canonicalResultCount,
      0,
    ),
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
    worldDistribution: [...distribution.values()].sort((left, right) =>
      left.worldId.localeCompare(right.worldId),
    ),
    profileConfidence: confidence,
    trendAvailability: dimensionChanges.length ? 'AVAILABLE' : 'TREND_NOT_ENOUGH_DATA',
    overallChange,
    dimensionChanges,
    stableDimensionIds: globalDimensions
      .filter(
        (dimension) =>
          dimension.contributingWorldCount >= 2 && dimension.crossWorldConsistency === 'CONSISTENT',
      )
      .map((dimension) => dimension.dimensionId),
    contextVariationDimensionIds: globalDimensions
      .filter((dimension) => dimension.crossWorldConsistency === 'CONTEXT_VARIATION')
      .map((dimension) => dimension.dimensionId),
    recommendation: recommendation(input.catalog, observations, canonical),
  };
}
