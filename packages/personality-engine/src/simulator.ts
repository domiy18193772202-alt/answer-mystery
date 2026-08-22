import { scoreValidatedAttempt } from './engine';
import {
  type AnswerInput,
  type CharacterPairDistance,
  type CharacterVector,
  type MatchVectorEntry,
  type SimulationInput,
  type SimulationResult,
  type SimulationThresholds,
  type SimulatorDiagnostic,
} from './types';
import { weightedRmsDistance } from './numerics';
import {
  assertValidSimulationInput,
  isGlobalDimensionId,
  PersonalityEngineValidationError,
  stableCompare,
} from './validation';

const DEFAULT_THRESHOLDS: SimulationThresholds = {
  lowHitRate: 0.01,
  highHitRate: 0.5,
  characterOverlapDistance: 8,
};

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function valueForCharacter(character: CharacterVector, entry: MatchVectorEntry): number {
  if (entry.scope === 'global' && isGlobalDimensionId(entry.dimensionId)) {
    return character.globalVector[entry.dimensionId];
  }
  return character.localVector?.[entry.dimensionId] ?? 0;
}

function calculateCharacterPairDistances(
  characters: readonly CharacterVector[],
  matchVector: readonly MatchVectorEntry[],
): CharacterPairDistance[] {
  const orderedCharacters = [...characters].sort((left, right) =>
    stableCompare(left.characterId, right.characterId),
  );
  const pairs: CharacterPairDistance[] = [];

  for (let leftIndex = 0; leftIndex < orderedCharacters.length; leftIndex += 1) {
    for (let rightIndex = leftIndex + 1; rightIndex < orderedCharacters.length; rightIndex += 1) {
      const left = orderedCharacters[leftIndex];
      const right = orderedCharacters[rightIndex];
      const rms = weightedRmsDistance(
        matchVector.map((entry) => ({
          difference: Math.abs(valueForCharacter(left, entry) - valueForCharacter(right, entry)),
          weight: entry.weight,
        })),
      );
      if (!rms) {
        throw new PersonalityEngineValidationError([
          {
            code: 'UNSAFE_NUMERIC_RANGE',
            path: 'characterPairDistances',
            message: 'Weighted RMS derived values must remain finite',
          },
        ]);
      }
      const distance = rms.distance;
      pairs.push({
        characterA: left.characterId,
        characterB: right.characterId,
        distance,
        similarity: Math.min(100, Math.max(0, 100 - distance)),
      });
    }
  }
  return pairs;
}

function resolvedThresholds(input: SimulationInput): SimulationThresholds {
  return {
    lowHitRate: input.thresholds?.lowHitRate ?? DEFAULT_THRESHOLDS.lowHitRate,
    highHitRate: input.thresholds?.highHitRate ?? DEFAULT_THRESHOLDS.highHitRate,
    characterOverlapDistance:
      input.thresholds?.characterOverlapDistance ?? DEFAULT_THRESHOLDS.characterOverlapDistance,
  };
}

function buildDiagnostics(
  distribution: SimulationResult['distribution'],
  pairs: readonly CharacterPairDistance[],
  thresholds: SimulationThresholds,
): SimulatorDiagnostic[] {
  const diagnostics: SimulatorDiagnostic[] = [];
  for (const hit of distribution) {
    if (hit.count === 0) {
      diagnostics.push({
        code: 'UNREACHABLE_CHARACTER',
        characterIds: [hit.characterId],
        value: 0,
        threshold: 0,
      });
    } else if (hit.rate < thresholds.lowHitRate) {
      diagnostics.push({
        code: 'LOW_HIT_RATE',
        characterIds: [hit.characterId],
        value: hit.rate,
        threshold: thresholds.lowHitRate,
      });
    }
    if (hit.rate > thresholds.highHitRate) {
      diagnostics.push({
        code: 'HIGH_HIT_RATE',
        characterIds: [hit.characterId],
        value: hit.rate,
        threshold: thresholds.highHitRate,
      });
    }
  }
  for (const pair of pairs) {
    if (pair.distance < thresholds.characterOverlapDistance) {
      diagnostics.push({
        code: 'CHARACTER_OVERLAP',
        characterIds: [pair.characterA, pair.characterB],
        value: pair.distance,
        threshold: thresholds.characterOverlapDistance,
      });
    }
  }
  return diagnostics.sort((left, right) => {
    const codeOrder = stableCompare(left.code, right.code);
    return codeOrder !== 0
      ? codeOrder
      : stableCompare(left.characterIds.join('\u0000'), right.characterIds.join('\u0000'));
  });
}

export function simulateModel(input: SimulationInput): SimulationResult {
  assertValidSimulationInput(input);
  const random = createSeededRandom(input.seed);
  const questions = [...input.model.test.questions]
    .sort((left, right) => stableCompare(left.questionId, right.questionId))
    .map((question) => ({
      ...question,
      options: [...question.options].sort((left, right) =>
        stableCompare(left.optionId, right.optionId),
      ),
    }));
  const characterIds = input.model.characters
    .map((character) => character.characterId)
    .sort(stableCompare);
  const hitCounts = Object.fromEntries(characterIds.map((characterId) => [characterId, 0]));
  const optionSelectionCounts = Object.fromEntries(
    questions.map((question) => [
      question.questionId,
      Object.fromEntries(question.options.map((option) => [option.optionId, 0])),
    ]),
  );

  for (let sampleIndex = 0; sampleIndex < input.sampleCount; sampleIndex += 1) {
    const answers: AnswerInput[] = questions.map((question) => {
      const optionIndex = Math.floor(random() * question.options.length);
      const option = question.options[optionIndex];
      optionSelectionCounts[question.questionId][option.optionId] += 1;
      return { questionId: question.questionId, optionId: option.optionId };
    });
    const result = scoreValidatedAttempt(input.model, answers, 1);
    hitCounts[result.finalCharacterId] += 1;
  }

  const distribution = characterIds.map((characterId) => ({
    characterId,
    count: hitCounts[characterId],
    rate: hitCounts[characterId] / input.sampleCount,
  }));
  const representativeAnswers = questions.map((question) => ({
    questionId: question.questionId,
    optionId: question.options[0].optionId,
  }));
  const representativeScore = scoreValidatedAttempt(input.model, representativeAnswers, 1);
  const characterPairDistances = calculateCharacterPairDistances(
    input.model.characters,
    representativeScore.matchVector,
  );
  const thresholds = resolvedThresholds(input);

  return {
    testVersion: input.model.test.testVersion,
    modelVersion: input.model.modelVersion,
    sampleCount: input.sampleCount,
    seed: input.seed,
    strategy: input.strategy,
    characterHitCounts: hitCounts,
    characterHitRates: Object.fromEntries(distribution.map((hit) => [hit.characterId, hit.rate])),
    distribution,
    optionSelectionCounts,
    unreachableCharacters: distribution
      .filter((hit) => hit.count === 0)
      .map((hit) => hit.characterId),
    characterPairDistances,
    diagnostics: buildDiagnostics(distribution, characterPairDistances, thresholds),
    deferredDiagnostics: [
      {
        code: 'LOW_QUESTION_CONTRIBUTION',
        status: 'NOT_IMPLEMENTED_UNTIL_REAL_ATTEMPT_DATA',
      },
    ],
  };
}
