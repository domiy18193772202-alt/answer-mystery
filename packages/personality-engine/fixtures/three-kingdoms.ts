import type { CharacterVector, DimensionId, EngineModel, QuestionDefinition } from '../src/index';

export const ENGINE_FIXTURE_NOTICE = 'ENGINE_TEST_FIXTURE_NOT_FORMAL_CHARACTER_MODEL' as const;
export const THREE_KINGDOMS_FIXTURE_MODEL_VERSION = 'gate2-demo-model-v1' as const;
export const THREE_KINGDOMS_FIXTURE_TEST_VERSION = 'gate2-sanguo-fixture-v1' as const;

interface QuestionSeed {
  readonly id: string;
  readonly primary: DimensionId;
  readonly secondary: DimensionId;
  readonly secondaryDirection: 1 | -1;
  readonly questionWeight?: number;
}

function fixtureQuestion(seed: QuestionSeed): QuestionDefinition {
  const primaryEffects = [-24, -8, 8, 24] as const;
  const secondaryEffects = [-12, -4, 4, 12] as const;
  return {
    questionId: seed.id,
    questionWeight: seed.questionWeight,
    options: primaryEffects.map((primaryEffect, index) => ({
      optionId: `${seed.id}-${String.fromCharCode(97 + index)}`,
      weights: [
        { dimensionId: seed.primary, effect: primaryEffect },
        {
          dimensionId: seed.secondary,
          effect: secondaryEffects[index] * seed.secondaryDirection,
        },
      ],
    })),
  };
}

function fixtureCharacter(
  characterId: string,
  globalVector: CharacterVector['globalVector'],
  strategyVsForce: number,
  benevolenceVsUtility: number,
): CharacterVector {
  return {
    characterId,
    modelVersion: THREE_KINGDOMS_FIXTURE_MODEL_VERSION,
    globalVector,
    localVector: { strategyVsForce, benevolenceVsUtility },
  };
}

export const THREE_KINGDOMS_ENGINE_TEST_FIXTURE = {
  modelVersion: THREE_KINGDOMS_FIXTURE_MODEL_VERSION,
  test: {
    testId: 'engine-fixture-three-kingdoms',
    testVersion: THREE_KINGDOMS_FIXTURE_TEST_VERSION,
    localDimensions: [
      { id: 'strategyVsForce', label: '谋略 ↔ 武勇' },
      { id: 'benevolenceVsUtility', label: '仁义 ↔ 功利' },
    ],
    dimensionWeights: {
      socialEnergy: 1,
      exploration: 1,
      decisionWarmth: 1,
      structure: 1.4,
      risk: 1.35,
      dominance: 1.3,
      principle: 1,
      stress: 1,
      strategyVsForce: 1.25,
      benevolenceVsUtility: 1.15,
    },
    questions: [
      fixtureQuestion({
        id: 'sanguo-q01',
        primary: 'socialEnergy',
        secondary: 'exploration',
        secondaryDirection: 1,
      }),
      fixtureQuestion({
        id: 'sanguo-q02',
        primary: 'structure',
        secondary: 'risk',
        secondaryDirection: -1,
        questionWeight: 1.5,
      }),
      fixtureQuestion({
        id: 'sanguo-q03',
        primary: 'decisionWarmth',
        secondary: 'principle',
        secondaryDirection: 1,
      }),
      fixtureQuestion({
        id: 'sanguo-q04',
        primary: 'dominance',
        secondary: 'stress',
        secondaryDirection: 1,
        questionWeight: 1.25,
      }),
      fixtureQuestion({
        id: 'sanguo-q05',
        primary: 'exploration',
        secondary: 'risk',
        secondaryDirection: 1,
      }),
      fixtureQuestion({
        id: 'sanguo-q06',
        primary: 'socialEnergy',
        secondary: 'dominance',
        secondaryDirection: 1,
      }),
      fixtureQuestion({
        id: 'sanguo-q07',
        primary: 'decisionWarmth',
        secondary: 'stress',
        secondaryDirection: -1,
      }),
      fixtureQuestion({
        id: 'sanguo-q08',
        primary: 'structure',
        secondary: 'principle',
        secondaryDirection: 1,
      }),
      fixtureQuestion({
        id: 'sanguo-q09',
        primary: 'strategyVsForce',
        secondary: 'dominance',
        secondaryDirection: -1,
        questionWeight: 1.35,
      }),
      fixtureQuestion({
        id: 'sanguo-q10',
        primary: 'benevolenceVsUtility',
        secondary: 'decisionWarmth',
        secondaryDirection: -1,
        questionWeight: 1.2,
      }),
    ],
  },
  characters: [
    fixtureCharacter(
      'cao-cao',
      {
        socialEnergy: 68,
        exploration: 82,
        decisionWarmth: 38,
        structure: 84,
        risk: 72,
        dominance: 91,
        principle: 46,
        stress: 78,
      },
      74,
      84,
    ),
    fixtureCharacter(
      'guan-yu',
      {
        socialEnergy: 51,
        exploration: 43,
        decisionWarmth: 72,
        structure: 81,
        risk: 58,
        dominance: 69,
        principle: 97,
        stress: 76,
      },
      34,
      19,
    ),
    fixtureCharacter(
      'liu-bei',
      {
        socialEnergy: 79,
        exploration: 57,
        decisionWarmth: 91,
        structure: 69,
        risk: 48,
        dominance: 74,
        principle: 88,
        stress: 71,
      },
      61,
      12,
    ),
    fixtureCharacter(
      'lv-bu',
      {
        socialEnergy: 62,
        exploration: 71,
        decisionWarmth: 47,
        structure: 28,
        risk: 96,
        dominance: 88,
        principle: 31,
        stress: 42,
      },
      9,
      69,
    ),
    fixtureCharacter(
      'sima-yi',
      {
        socialEnergy: 36,
        exploration: 74,
        decisionWarmth: 33,
        structure: 92,
        risk: 27,
        dominance: 76,
        principle: 55,
        stress: 94,
      },
      91,
      79,
    ),
    fixtureCharacter(
      'sun-quan',
      {
        socialEnergy: 64,
        exploration: 63,
        decisionWarmth: 61,
        structure: 76,
        risk: 52,
        dominance: 72,
        principle: 67,
        stress: 82,
      },
      70,
      48,
    ),
    fixtureCharacter(
      'zhou-yu',
      {
        socialEnergy: 73,
        exploration: 77,
        decisionWarmth: 59,
        structure: 79,
        risk: 64,
        dominance: 83,
        principle: 73,
        stress: 68,
      },
      78,
      41,
    ),
    fixtureCharacter(
      'zhuge-liang',
      {
        socialEnergy: 42,
        exploration: 79,
        decisionWarmth: 58,
        structure: 94,
        risk: 31,
        dominance: 67,
        principle: 81,
        stress: 87,
      },
      97,
      37,
    ),
  ],
} satisfies EngineModel;
