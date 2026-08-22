export const MAX_DIMENSION_DIFFERENCE = 100;
export const MAX_SAFE_DIMENSION_WEIGHT =
  Number.MAX_VALUE / (MAX_DIMENSION_DIFFERENCE * MAX_DIMENSION_DIFFERENCE);

export interface WeightedRmsTerm {
  readonly difference: number;
  readonly weight: number;
}

export interface WeightedRmsResult {
  readonly distance: number;
  readonly weightedContributions: readonly number[];
}

export function finiteScaledSum(values: readonly number[]): number | undefined {
  if (values.length === 0) {
    return 0;
  }
  const scale = values.reduce((maximum, value) => Math.max(maximum, Math.abs(value)), 0);
  if (!Number.isFinite(scale)) {
    return undefined;
  }
  if (scale === 0) {
    return 0;
  }
  const scaledTotal = values.reduce((total, value) => total + value / scale, 0);
  const result = scaledTotal * scale;
  return Number.isFinite(result) ? result : undefined;
}

export function weightedRmsDistance(
  terms: readonly WeightedRmsTerm[],
): WeightedRmsResult | undefined {
  if (terms.length === 0) {
    return undefined;
  }
  const maximumWeight = terms.reduce((maximum, term) => Math.max(maximum, term.weight), 0);
  if (!Number.isFinite(maximumWeight) || maximumWeight <= 0) {
    return undefined;
  }

  const weightedContributions: number[] = [];
  const scaledWeights: number[] = [];
  const scaledSquaredDifferences: number[] = [];
  for (const term of terms) {
    if (
      !Number.isFinite(term.difference) ||
      term.difference < 0 ||
      term.difference > MAX_DIMENSION_DIFFERENCE ||
      !Number.isFinite(term.weight) ||
      term.weight <= 0
    ) {
      return undefined;
    }
    const squaredDifference = term.difference * term.difference;
    const weightedContribution = term.weight * squaredDifference;
    if (!Number.isFinite(weightedContribution)) {
      return undefined;
    }
    const scaledWeight = term.weight / maximumWeight;
    weightedContributions.push(weightedContribution);
    scaledWeights.push(scaledWeight);
    scaledSquaredDifferences.push(scaledWeight * squaredDifference);
  }

  const scaledWeightTotal = finiteScaledSum(scaledWeights);
  const scaledSquaredDifferenceTotal = finiteScaledSum(scaledSquaredDifferences);
  if (
    scaledWeightTotal === undefined ||
    scaledWeightTotal <= 0 ||
    scaledSquaredDifferenceTotal === undefined
  ) {
    return undefined;
  }
  const meanSquaredDifference = scaledSquaredDifferenceTotal / scaledWeightTotal;
  const distance = Math.sqrt(meanSquaredDifference);
  if (!Number.isFinite(distance)) {
    return undefined;
  }

  return {
    distance: Math.min(MAX_DIMENSION_DIFFERENCE, Math.max(0, distance)),
    weightedContributions,
  };
}
