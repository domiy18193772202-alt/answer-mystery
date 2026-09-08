import type { ResultProfileEvolutionResponse } from '@answer-mystery/schemas';

export function selectNotableRetakeChanges(
  evolution: ResultProfileEvolutionResponse | null,
  limit = 3,
) {
  if (!evolution?.retake || limit <= 0) return [];
  return [...evolution.retake.dimensionDeltas]
    .filter((change) => change.classification !== 'NO_MATERIAL_CHANGE')
    .sort(
      (left, right) =>
        Math.abs(right.delta) - Math.abs(left.delta) ||
        left.dimensionId.localeCompare(right.dimensionId),
    )
    .slice(0, limit);
}
