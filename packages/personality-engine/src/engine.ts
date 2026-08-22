import {
  GLOBAL_DIMENSION_IDS,
  type AnswerInput,
  type CharacterMatch,
  type CharacterVector,
  type DimensionContribution,
  type DimensionId,
  type DimensionScore,
  type DimensionScope,
  type EngineModel,
  type GlobalScoreVector,
  type LocalScoreVector,
  type MatchVectorEntry,
  type NormalizedVector,
  type OptionDefinition,
  type QuestionDefinition,
  type RankCharactersInput,
  type ScoreInput,
  type ScoreResult,
} from './types';
import {
  assertValidRankInput,
  assertValidScoreInput,
  getDimensionWeight,
  getLocalDimensionIds,
  isGlobalDimensionId,
  PersonalityEngineValidationError,
  stableCompare,
} from './validation';
import { finiteScaledSum, weightedRmsDistance } from './numerics';

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function optionEffect(option: OptionDefinition, dimensionId: string): number {
  return option.weights.find((weight) => weight.dimensionId === dimensionId)?.effect ?? 0;
}

function selectedOption(
  question: QuestionDefinition,
  answerByQuestionId: ReadonlyMap<string, string>,
): OptionDefinition | undefined {
  const selectedOptionId = answerByQuestionId.get(question.questionId);
  return question.options.find((option) => option.optionId === selectedOptionId);
}

function scoreDimension(
  answeredQuestions: readonly QuestionDefinition[],
  answerByQuestionId: ReadonlyMap<string, string>,
  scoreableQuestionCount: number,
  dimensionId: DimensionId,
  scope: DimensionScope,
): DimensionScore {
  const selectedContributions: number[] = [];
  const minimumContributions: number[] = [];
  const maximumContributions: number[] = [];
  let answeredMeasuringQuestionCount = 0;

  for (const question of answeredQuestions) {
    const questionWeight = question.questionWeight ?? 1;
    const effects = question.options.map((option) => optionEffect(option, dimensionId));
    const minimumEffect = effects.reduce(
      (minimum, effect) => Math.min(minimum, effect),
      Number.POSITIVE_INFINITY,
    );
    const maximumEffect = effects.reduce(
      (maximum, effect) => Math.max(maximum, effect),
      Number.NEGATIVE_INFINITY,
    );
    const measuresDimension = questionWeight > 0 && maximumEffect > minimumEffect;
    if (!measuresDimension) {
      continue;
    }

    const selected = selectedOption(question, answerByQuestionId);
    if (!selected) {
      continue;
    }
    const weightedEffects = effects.map((effect) => effect * questionWeight);
    selectedContributions.push(optionEffect(selected, dimensionId) * questionWeight);
    minimumContributions.push(
      weightedEffects.reduce(
        (minimum, effect) => Math.min(minimum, effect),
        Number.POSITIVE_INFINITY,
      ),
    );
    maximumContributions.push(
      weightedEffects.reduce(
        (maximum, effect) => Math.max(maximum, effect),
        Number.NEGATIVE_INFINITY,
      ),
    );
    answeredMeasuringQuestionCount += 1;
  }

  const raw = finiteScaledSum(selectedContributions);
  const possibleMin = finiteScaledSum(minimumContributions);
  const possibleMax = finiteScaledSum(maximumContributions);
  if (raw === undefined || possibleMin === undefined || possibleMax === undefined) {
    throw new PersonalityEngineValidationError([
      {
        code: 'UNSAFE_NUMERIC_RANGE',
        path: `model.test.questions.${dimensionId}`,
        message: 'derived normalization totals must remain finite',
      },
    ]);
  }
  const possibleRange = possibleMax - possibleMin;
  if (!Number.isFinite(possibleRange)) {
    throw new PersonalityEngineValidationError([
      {
        code: 'UNSAFE_NUMERIC_RANGE',
        path: `model.test.questions.${dimensionId}`,
        message: 'derived normalization range must remain finite',
      },
    ]);
  }

  const measured = answeredMeasuringQuestionCount > 0;
  let normalized = 50;
  if (measured && possibleRange !== 0) {
    const derivedNormalized = ((raw - possibleMin) / possibleRange) * 100;
    if (!Number.isFinite(derivedNormalized)) {
      throw new PersonalityEngineValidationError([
        {
          code: 'UNSAFE_NUMERIC_RANGE',
          path: `model.test.questions.${dimensionId}`,
          message: 'derived normalized score must remain finite',
        },
      ]);
    }
    normalized = clamp(derivedNormalized, 0, 100);
  }
  const coverage =
    scoreableQuestionCount === 0 ? 0 : answeredMeasuringQuestionCount / scoreableQuestionCount;

  return {
    dimensionId,
    scope,
    raw,
    possibleMin,
    possibleMax,
    normalized,
    coverage,
    measured,
  };
}

function normalizeAttempt(
  model: EngineModel,
  answers: readonly AnswerInput[],
): { globalVector: GlobalScoreVector; localVector: LocalScoreVector } {
  const answerByQuestionId = new Map(
    answers.map((answer) => [answer.questionId, answer.optionId] as const),
  );
  const answeredQuestions = [...model.test.questions]
    .filter((question) => answerByQuestionId.has(question.questionId))
    .sort((left, right) => stableCompare(left.questionId, right.questionId));
  const scoreableQuestionCount = model.test.questions.filter(
    (question) => (question.questionWeight ?? 1) > 0,
  ).length;

  const globalEntries = GLOBAL_DIMENSION_IDS.map(
    (dimensionId) =>
      [
        dimensionId,
        scoreDimension(
          answeredQuestions,
          answerByQuestionId,
          scoreableQuestionCount,
          dimensionId,
          'global',
        ),
      ] as const,
  );
  const globalVector = Object.fromEntries(globalEntries) as GlobalScoreVector;

  const localEntries = getLocalDimensionIds(model).map(
    (dimensionId) =>
      [
        dimensionId,
        scoreDimension(
          answeredQuestions,
          answerByQuestionId,
          scoreableQuestionCount,
          dimensionId,
          'local',
        ),
      ] as const,
  );
  const localVector = Object.fromEntries(localEntries);

  return { globalVector, localVector };
}

function toNormalizedVector(
  globalVector: GlobalScoreVector,
  localVector: LocalScoreVector,
): NormalizedVector {
  return {
    globalVector: Object.fromEntries(
      GLOBAL_DIMENSION_IDS.map((dimensionId) => [
        dimensionId,
        {
          normalized: globalVector[dimensionId].normalized,
          measured: globalVector[dimensionId].measured,
        },
      ]),
    ) as NormalizedVector['globalVector'],
    localVector: Object.fromEntries(
      Object.keys(localVector)
        .sort(stableCompare)
        .map((dimensionId) => [
          dimensionId,
          {
            normalized: localVector[dimensionId].normalized,
            measured: localVector[dimensionId].measured,
          },
        ]),
    ),
  };
}

function buildMatchVector(model: EngineModel, vector: NormalizedVector): MatchVectorEntry[] {
  const entries: MatchVectorEntry[] = [];
  for (const dimensionId of GLOBAL_DIMENSION_IDS) {
    const value = vector.globalVector[dimensionId];
    const weight = getDimensionWeight(model, dimensionId);
    if (value.measured && weight > 0) {
      entries.push({ dimensionId, scope: 'global', value: value.normalized, weight });
    }
  }
  for (const dimensionId of getLocalDimensionIds(model)) {
    const value = vector.localVector?.[dimensionId];
    const weight = getDimensionWeight(model, dimensionId);
    if (value?.measured && weight > 0) {
      entries.push({ dimensionId, scope: 'local', value: value.normalized, weight });
    }
  }
  if (entries.length === 0) {
    throw new PersonalityEngineValidationError([
      {
        code: 'NO_MATCH_DIMENSIONS',
        path: 'vector',
        message: 'must contain at least one measured dimension with positive weight',
      },
    ]);
  }
  return entries;
}

function characterValue(character: CharacterVector, entry: MatchVectorEntry): number {
  if (entry.scope === 'global' && isGlobalDimensionId(entry.dimensionId)) {
    return character.globalVector[entry.dimensionId];
  }
  return character.localVector?.[entry.dimensionId] ?? 0;
}

function dimensionIdsByDifference(
  contributions: readonly DimensionContribution[],
  direction: 'ascending' | 'descending',
): DimensionId[] {
  return [...contributions]
    .sort((left, right) => {
      const difference = left.absoluteDifference - right.absoluteDifference;
      if (difference !== 0) {
        return direction === 'ascending' ? difference : -difference;
      }
      return stableCompare(left.dimensionId, right.dimensionId);
    })
    .slice(0, 3)
    .map((contribution) => contribution.dimensionId);
}

function rankValidatedCharacters(input: RankCharactersInput): CharacterMatch[] {
  const matchVector = buildMatchVector(input.model, input.vector);
  const matches = input.model.characters.map((character): CharacterMatch => {
    const values = matchVector.map((entry) => {
      const vectorValue = characterValue(character, entry);
      const absoluteDifference = Math.abs(entry.value - vectorValue);
      return { entry, vectorValue, absoluteDifference };
    });
    const rms = weightedRmsDistance(
      values.map(({ entry, absoluteDifference }) => ({
        difference: absoluteDifference,
        weight: entry.weight,
      })),
    );
    if (!rms) {
      throw new PersonalityEngineValidationError([
        {
          code: 'UNSAFE_NUMERIC_RANGE',
          path: 'matchVector',
          message: 'Weighted RMS derived values must remain finite',
        },
      ]);
    }
    const dimensionContributions = values.map(
      ({ entry, vectorValue, absoluteDifference }, index): DimensionContribution => ({
        dimensionId: entry.dimensionId,
        scope: entry.scope,
        userValue: entry.value,
        characterValue: vectorValue,
        absoluteDifference,
        weight: entry.weight,
        weightedContribution: rms.weightedContributions[index],
      }),
    );
    const distance = rms.distance;
    const similarity = clamp(100 - distance, 0, 100);
    return {
      characterId: character.characterId,
      distance,
      similarity,
      participatingDimensions: matchVector.map((entry) => entry.dimensionId),
      closestDimensions: dimensionIdsByDifference(dimensionContributions, 'ascending'),
      largestGaps: dimensionIdsByDifference(dimensionContributions, 'descending'),
      dimensionContributions,
    };
  });

  matches.sort((left, right) => {
    if (left.similarity !== right.similarity) {
      return right.similarity - left.similarity;
    }
    return stableCompare(left.characterId, right.characterId);
  });
  return matches.slice(0, Math.min(input.topN ?? 5, matches.length));
}

export function rankCharacters(input: RankCharactersInput): readonly CharacterMatch[] {
  assertValidRankInput(input);
  return rankValidatedCharacters(input);
}

export function scoreValidatedAttempt(
  model: EngineModel,
  answers: readonly AnswerInput[],
  topN = 5,
): ScoreResult {
  const { globalVector, localVector } = normalizeAttempt(model, answers);
  const vector = toNormalizedVector(globalVector, localVector);
  const topMatches = rankValidatedCharacters({ model, vector, topN });
  const finalMatch = topMatches[0];

  return {
    testVersion: model.test.testVersion,
    modelVersion: model.modelVersion,
    globalVector,
    localVector,
    matchVector: buildMatchVector(model, vector),
    finalCharacterId: finalMatch.characterId,
    matchScore: finalMatch.similarity,
    topMatches,
  };
}

export function scoreAttempt(input: ScoreInput): ScoreResult {
  assertValidScoreInput(input);
  return scoreValidatedAttempt(input.model, input.answers, input.topN);
}
