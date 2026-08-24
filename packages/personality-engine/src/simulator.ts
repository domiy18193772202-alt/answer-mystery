import { scoreValidatedAttempt } from './engine';
import {
  type AnswerInput,
  type CharacterPairDistance,
  type CharacterVector,
  type MatchVectorEntry,
  type SimulationInput,
  type SimulationDimensionCoverage,
  type SimulationQuestionContribution,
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

function selectOptionIndex(
  strategy: SimulationInput['strategy'],
  sampleIndex: number,
  questionIndex: number,
  optionCount: number,
  random: () => number,
): number {
  if (strategy === 'structured_profiles') {
    const profile = sampleIndex % 7;
    const rotation = Math.floor(random() * optionCount);
    return (profile + questionIndex + rotation) % optionCount;
  }
  return Math.floor(random() * optionCount);
}

function analyzeQuestionContribution(input: SimulationInput): {
  readonly dimensionCoverage: readonly SimulationDimensionCoverage[];
  readonly questionContribution: readonly SimulationQuestionContribution[];
} {
  const coverage = new Map<
    string,
    { questionIds: Set<string>; optionCount: number; absoluteSignal: number }
  >();
  const findings: SimulationQuestionContribution[] = [];

  for (const question of input.model.test.questions) {
    const dimensions = new Set<string>();
    let questionSignal = 0;
    for (const option of question.options) {
      const nonZeroWeights = option.weights.filter((weight) => weight.effect !== 0);
      if (nonZeroWeights.length === 0) {
        findings.push({
          code: 'OPTION_NO_CONTRIBUTION',
          questionId: question.questionId,
          optionId: option.optionId,
          dimensionIds: [],
          message: '这个选项没有任何维度贡献。',
        });
      }
      for (const weight of nonZeroWeights) {
        dimensions.add(weight.dimensionId);
        questionSignal += Math.abs(weight.effect);
        const current = coverage.get(weight.dimensionId) ?? {
          questionIds: new Set<string>(),
          optionCount: 0,
          absoluteSignal: 0,
        };
        current.questionIds.add(question.questionId);
        current.optionCount += 1;
        current.absoluteSignal += Math.abs(weight.effect);
        coverage.set(weight.dimensionId, current);
      }
    }
    if (questionSignal === 0) {
      findings.push({
        code: 'QUESTION_NO_CONTRIBUTION',
        questionId: question.questionId,
        dimensionIds: [],
        message: '这道题不会改变任何维度。',
      });
    } else if (dimensions.size === 1) {
      const [dimensionId] = [...dimensions];
      const dimensionWeight = input.model.test.dimensionWeights?.[dimensionId] ?? 1;
      if (dimensionWeight < 0.5) {
        findings.push({
          code: 'QUESTION_SINGLE_LOW_WEIGHT_DIMENSION',
          questionId: question.questionId,
          dimensionIds: [dimensionId],
          message: '这道题只影响一个低权重维度。',
        });
      }
    }
  }

  return {
    dimensionCoverage: [...coverage.entries()]
      .map(([dimensionId, value]) => ({
        dimensionId,
        questionCount: value.questionIds.size,
        optionCount: value.optionCount,
        absoluteSignal: value.absoluteSignal,
      }))
      .sort((left, right) => stableCompare(left.dimensionId, right.dimensionId)),
    questionContribution: findings.sort((left, right) => {
      const questionOrder = stableCompare(left.questionId, right.questionId);
      if (questionOrder !== 0) return questionOrder;
      return stableCompare(left.optionId ?? '', right.optionId ?? '');
    }),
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
    const answers: AnswerInput[] = questions.map((question, questionIndex) => {
      const optionIndex = selectOptionIndex(
        input.strategy,
        sampleIndex,
        questionIndex,
        question.options.length,
        random,
      );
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
  const contribution = analyzeQuestionContribution(input);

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
    dimensionCoverage: contribution.dimensionCoverage,
    questionContribution: contribution.questionContribution,
    diagnostics: buildDiagnostics(distribution, characterPairDistances, thresholds),
    deferredDiagnostics: [],
  };
}
