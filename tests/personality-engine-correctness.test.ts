import { describe, expect, it } from 'vitest';
import {
  GLOBAL_DIMENSION_IDS,
  PersonalityEngineValidationError,
  rankCharacters,
  scoreAttempt,
  simulateModel,
  type EngineModel,
  type GlobalDimensionId,
  type NormalizedDimensionValue,
} from '../packages/personality-engine/src/index';
import { THREE_KINGDOMS_ENGINE_TEST_FIXTURE } from '../packages/personality-engine/fixtures/three-kingdoms';
import {
  character,
  model,
  TEST_MODEL_VERSION,
  TEST_VERSION,
  weightedQuestion,
} from './personality-engine-test-helpers';

function expectValidationIssue(run: () => unknown, code: string, pathFragment: string): void {
  let caught: unknown;
  try {
    run();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(PersonalityEngineValidationError);
  expect(
    (caught as PersonalityEngineValidationError).issues.some(
      (issue) => issue.code === code && issue.path.includes(pathFragment),
    ),
  ).toBe(true);
}

function expectFiniteNumbers(value: unknown, path = 'result'): void {
  if (typeof value === 'number') {
    expect(Number.isFinite(value), `${path} must be finite`).toBe(true);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((entry, index) => expectFiniteNumbers(entry, `${path}[${index}]`));
    return;
  }
  if (typeof value === 'object' && value !== null) {
    for (const [key, entry] of Object.entries(value)) {
      expectFiniteNumbers(entry, `${path}.${key}`);
    }
  }
}

function score(
  engineModel: EngineModel,
  answers: readonly { questionId: string; optionId: string }[],
) {
  return scoreAttempt({
    model: engineModel,
    answers,
    testVersion: TEST_VERSION,
    modelVersion: TEST_MODEL_VERSION,
  });
}

function normalizedStructureVector(value: number) {
  return Object.fromEntries(
    GLOBAL_DIMENSION_IDS.map((dimensionId) => [
      dimensionId,
      {
        normalized: dimensionId === 'structure' ? value : 50,
        measured: dimensionId === 'structure',
      } satisfies NormalizedDimensionValue,
    ]),
  ) as Record<GlobalDimensionId, NormalizedDimensionValue>;
}

describe('Gate 2-F1 numerical and measurement correctness', () => {
  it('keeps coverage stable when an unrelated optional question is answered', () => {
    const engineModel = model({
      questions: [
        { ...weightedQuestion('q-structure', 'structure', [-10, 10]), required: true },
        { ...weightedQuestion('q-risk', 'risk', [-10, 10]), required: false },
      ],
      characters: [
        character('low', { structure: 0, risk: 0 }),
        character('high', { structure: 100, risk: 100 }),
      ],
    });
    const requiredOnly = score(engineModel, [
      { questionId: 'q-structure', optionId: 'q-structure-o1' },
    ]);
    const withOptional = score(engineModel, [
      { questionId: 'q-structure', optionId: 'q-structure-o1' },
      { questionId: 'q-risk', optionId: 'q-risk-o1' },
    ]);

    expect(requiredOnly.globalVector.structure.coverage).toBe(0.5);
    expect(withOptional.globalVector.structure.coverage).toBe(0.5);
    expect(requiredOnly.globalVector.risk).toMatchObject({ coverage: 0, measured: false });
    expect(withOptional.globalVector.risk).toMatchObject({ coverage: 0.5, measured: true });
  });

  it('rejects an attempt whose only explicit dimension effect is constant', () => {
    const engineModel = model({
      questions: [weightedQuestion('q-degenerate', 'structure', [10, 10, 10])],
    });

    expectValidationIssue(
      () => score(engineModel, [{ questionId: 'q-degenerate', optionId: 'q-degenerate-o0' }]),
      'NO_MATCH_DIMENSIONS',
      'vector',
    );
  });

  it('excludes a degenerate dimension from a mixed valid match space', () => {
    const engineModel = model({
      questions: [
        weightedQuestion('q-degenerate', 'structure', [10, 10, 10]),
        weightedQuestion('q-risk', 'risk', [-10, 10]),
      ],
      characters: [character('low-risk', { risk: 0 }), character('high-risk', { risk: 100 })],
    });
    const result = score(engineModel, [
      { questionId: 'q-degenerate', optionId: 'q-degenerate-o0' },
      { questionId: 'q-risk', optionId: 'q-risk-o1' },
    ]);

    expect(result.globalVector.structure).toMatchObject({
      raw: 0,
      possibleMin: 0,
      possibleMax: 0,
      normalized: 50,
      coverage: 0,
      measured: false,
    });
    expect(result.matchVector.map((entry) => entry.dimensionId)).toEqual(['risk']);
  });

  it('fails closed when finite effects overflow after question weighting', () => {
    const unsafeModel = model({
      questions: [weightedQuestion('q-overflow', 'structure', [-1e308, 1e308], 2)],
    });

    expectValidationIssue(
      () => score(unsafeModel, [{ questionId: 'q-overflow', optionId: 'q-overflow-o1' }]),
      'UNSAFE_NUMERIC_RANGE',
      'options[0].weights[0].effect',
    );
  });

  it('fails closed when finite per-question effects overflow in aggregate', () => {
    const unsafeModel = model({
      questions: [
        weightedQuestion('q-overflow-a', 'structure', [-1e308, 1e308]),
        weightedQuestion('q-overflow-b', 'structure', [-1e308, 1e308]),
      ],
    });

    expectValidationIssue(
      () =>
        score(unsafeModel, [
          { questionId: 'q-overflow-a', optionId: 'q-overflow-a-o1' },
          { questionId: 'q-overflow-b', optionId: 'q-overflow-b-o1' },
        ]),
      'UNSAFE_NUMERIC_RANGE',
      'questions',
    );
  });

  it('fails closed for an unsafe finite RMS weight in ranking and pair diagnostics', () => {
    const unsafeModel = model({
      questions: [weightedQuestion('q-structure', 'structure', [-10, 10])],
      dimensionWeights: { structure: 1e308 },
      characters: [character('zero', { structure: 0 }), character('hundred', { structure: 100 })],
    });

    expectValidationIssue(
      () =>
        rankCharacters({
          model: unsafeModel,
          vector: { globalVector: normalizedStructureVector(100) },
        }),
      'UNSAFE_NUMERIC_RANGE',
      'dimensionWeights.structure',
    );
    expectValidationIssue(
      () =>
        simulateModel({
          model: unsafeModel,
          sampleCount: 8,
          seed: 1,
          strategy: 'balanced-random',
        }),
      'UNSAFE_NUMERIC_RANGE',
      'dimensionWeights.structure',
    );
  });

  it('keeps large but mathematically safe RMS contributions and pair distances finite', () => {
    const safeLargeWeightModel = model({
      questions: [weightedQuestion('q-structure', 'structure', [-10, 10])],
      dimensionWeights: { structure: 1e304 },
      characters: [character('zero', { structure: 0 }), character('hundred', { structure: 100 })],
    });
    const scoreResult = score(safeLargeWeightModel, [
      { questionId: 'q-structure', optionId: 'q-structure-o1' },
    ]);
    const simulationResult = simulateModel({
      model: safeLargeWeightModel,
      sampleCount: 16,
      seed: 2,
      strategy: 'balanced-random',
    });

    expectFiniteNumbers(scoreResult);
    expectFiniteNumbers(simulationResult);
    expect(scoreResult.topMatches[1].dimensionContributions[0].weightedContribution).toBe(1e308);
    expect(simulationResult.characterPairDistances[0].distance).toBe(100);
  });

  it('keeps every numeric ScoreResult and SimulationResult field finite', () => {
    const fixtureAnswers = THREE_KINGDOMS_ENGINE_TEST_FIXTURE.test.questions.map(
      (question, index) => ({
        questionId: question.questionId,
        optionId: question.options[index % question.options.length].optionId,
      }),
    );
    const scoreResult = scoreAttempt({
      model: THREE_KINGDOMS_ENGINE_TEST_FIXTURE,
      answers: fixtureAnswers,
      testVersion: THREE_KINGDOMS_ENGINE_TEST_FIXTURE.test.testVersion,
      modelVersion: THREE_KINGDOMS_ENGINE_TEST_FIXTURE.modelVersion,
    });
    const simulationResult = simulateModel({
      model: THREE_KINGDOMS_ENGINE_TEST_FIXTURE,
      sampleCount: 128,
      seed: 20260822,
      strategy: 'balanced-random',
    });

    expectFiniteNumbers(scoreResult);
    expectFiniteNumbers(simulationResult);
  });
});
