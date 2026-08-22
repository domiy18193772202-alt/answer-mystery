import type {
  AnswerInput,
  CharacterVector,
  DimensionId,
  EngineModel,
  GlobalDimensionId,
  LocalDimensionDefinition,
  QuestionDefinition,
} from '../packages/personality-engine/src/index';

export const TEST_MODEL_VERSION = 'engine-test-model-v1';
export const TEST_VERSION = 'engine-test-v1';

export function globalVector(
  overrides: Partial<Record<GlobalDimensionId, number>> = {},
): CharacterVector['globalVector'] {
  return {
    socialEnergy: 50,
    exploration: 50,
    decisionWarmth: 50,
    structure: 50,
    risk: 50,
    dominance: 50,
    principle: 50,
    stress: 50,
    ...overrides,
  };
}

export function character(
  characterId: string,
  globalOverrides: Partial<Record<GlobalDimensionId, number>> = {},
  localVector?: Readonly<Record<string, number>>,
): CharacterVector {
  return {
    characterId,
    modelVersion: TEST_MODEL_VERSION,
    globalVector: globalVector(globalOverrides),
    ...(localVector ? { localVector } : {}),
  };
}

export function weightedQuestion(
  questionId: string,
  dimensionId: DimensionId,
  effects: readonly number[],
  questionWeight?: number,
): QuestionDefinition {
  return {
    questionId,
    ...(questionWeight === undefined ? {} : { questionWeight }),
    options: effects.map((effect, index) => ({
      optionId: `${questionId}-o${index}`,
      weights: [{ dimensionId, effect }],
    })),
  };
}

interface ModelOverrides {
  readonly questions: readonly QuestionDefinition[];
  readonly characters?: readonly CharacterVector[];
  readonly localDimensions?: readonly LocalDimensionDefinition[];
  readonly dimensionWeights?: Readonly<Record<string, number>>;
}

export function model(overrides: ModelOverrides): EngineModel {
  return {
    modelVersion: TEST_MODEL_VERSION,
    test: {
      testId: 'engine-test',
      testVersion: TEST_VERSION,
      questions: overrides.questions,
      ...(overrides.localDimensions ? { localDimensions: overrides.localDimensions } : {}),
      ...(overrides.dimensionWeights ? { dimensionWeights: overrides.dimensionWeights } : {}),
    },
    characters: overrides.characters ?? [
      character('character-low', { structure: 0 }),
      character('character-mid', { structure: 50 }),
      character('character-high', { structure: 100 }),
    ],
  };
}

export function answersByOptionIndex(
  engineModel: EngineModel,
  optionIndexes: readonly number[],
): AnswerInput[] {
  return engineModel.test.questions.map((question, questionIndex) => ({
    questionId: question.questionId,
    optionId: question.options[optionIndexes[questionIndex] ?? 0].optionId,
  }));
}
