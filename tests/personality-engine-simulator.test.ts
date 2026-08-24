import { describe, expect, it } from 'vitest';
import {
  PersonalityEngineValidationError,
  simulateModel,
  type SimulationInput,
} from '../packages/personality-engine/src/index';
import { THREE_KINGDOMS_ENGINE_TEST_FIXTURE } from '../packages/personality-engine/fixtures/three-kingdoms';
import { character, model, weightedQuestion } from './personality-engine-test-helpers';

function controlledDistributionModel() {
  return model({
    questions: [weightedQuestion('q-structure', 'structure', [-10, 0, 10])],
    characters: [
      character('structure-0', { structure: 0 }),
      character('structure-50', { structure: 50 }),
      character('structure-100', { structure: 100 }),
    ],
  });
}

function expectSimulationIssue(input: SimulationInput, code: string): void {
  let caught: unknown;
  try {
    simulateModel(input);
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(PersonalityEngineValidationError);
  expect(
    (caught as PersonalityEngineValidationError).issues.some((issue) => issue.code === code),
  ).toBe(true);
}

describe('Personality Engine model simulator', () => {
  it('returns a deep-equal seeded result for repeated simulations', () => {
    const input: SimulationInput = {
      model: THREE_KINGDOMS_ENGINE_TEST_FIXTURE,
      sampleCount: 512,
      seed: 20260822,
      strategy: 'balanced-random',
    };

    const first = simulateModel(input);
    const second = simulateModel(input);

    expect(second).toEqual(first);
    expect(first.sampleCount).toBe(512);
    expect(Object.values(first.characterHitCounts).reduce((sum, count) => sum + count, 0)).toBe(
      512,
    );
    expect(first.distribution.reduce((sum, entry) => sum + entry.rate, 0)).toBeCloseTo(1, 12);
    expect(first.characterPairDistances).toHaveLength(28);
    expect(first.deferredDiagnostics).toEqual([]);
    expect(first.dimensionCoverage.length).toBeGreaterThan(0);
    expect(first.questionContribution).toEqual([]);
  });

  it('samples every option approximately uniformly under balanced-random', () => {
    const result = simulateModel({
      model: THREE_KINGDOMS_ENGINE_TEST_FIXTURE,
      sampleCount: 4000,
      seed: 42,
      strategy: 'balanced-random',
    });

    for (const questionCounts of Object.values(result.optionSelectionCounts)) {
      expect(Object.values(questionCounts).reduce((sum, count) => sum + count, 0)).toBe(4000);
      for (const optionCount of Object.values(questionCounts)) {
        expect(optionCount).toBeGreaterThan(800);
        expect(optionCount).toBeLessThan(1200);
      }
    }
  });

  it.each(['random_uniform', 'structured_profiles'] as const)(
    'supports deterministic %s simulations',
    (strategy) => {
      const input: SimulationInput = {
        model: THREE_KINGDOMS_ENGINE_TEST_FIXTURE,
        sampleCount: 1000,
        seed: 42,
        strategy,
      };
      expect(simulateModel(input)).toEqual(simulateModel(input));
    },
  );

  it('reports low/high hit rates and character overlap from engine results', () => {
    const engineModel = controlledDistributionModel();
    const lowAndOverlap = simulateModel({
      model: engineModel,
      sampleCount: 900,
      seed: 7,
      strategy: 'balanced-random',
      thresholds: {
        lowHitRate: 0.4,
        highHitRate: 0.9,
        characterOverlapDistance: 51,
      },
    });
    const high = simulateModel({
      model: engineModel,
      sampleCount: 900,
      seed: 7,
      strategy: 'balanced-random',
      thresholds: {
        lowHitRate: 0,
        highHitRate: 0.2,
        characterOverlapDistance: 0,
      },
    });

    expect(lowAndOverlap.diagnostics.filter((entry) => entry.code === 'LOW_HIT_RATE')).toHaveLength(
      3,
    );
    expect(
      lowAndOverlap.diagnostics.filter((entry) => entry.code === 'CHARACTER_OVERLAP'),
    ).toHaveLength(2);
    expect(high.diagnostics.filter((entry) => entry.code === 'HIGH_HIT_RATE')).toHaveLength(3);
  });

  it('reports characters made unreachable by a stable lexical tie', () => {
    const engineModel = model({
      questions: [weightedQuestion('q-structure', 'structure', [-10, 10])],
      characters: [
        character('alpha-identical', { structure: 50 }),
        character('beta-identical', { structure: 50 }),
      ],
    });
    const result = simulateModel({
      model: engineModel,
      sampleCount: 100,
      seed: 9,
      strategy: 'balanced-random',
      thresholds: { characterOverlapDistance: 1 },
    });

    expect(result.characterHitCounts).toEqual({
      'alpha-identical': 100,
      'beta-identical': 0,
    });
    expect(result.unreachableCharacters).toEqual(['beta-identical']);
    expect(result.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'UNREACHABLE_CHARACTER',
          characterIds: ['beta-identical'],
        }),
        expect.objectContaining({
          code: 'CHARACTER_OVERLAP',
          characterIds: ['alpha-identical', 'beta-identical'],
          value: 0,
        }),
      ]),
    );
  });

  it('rejects invalid sample, seed, strategy, and thresholds without fallback', () => {
    const valid: SimulationInput = {
      model: controlledDistributionModel(),
      sampleCount: 10,
      seed: 1,
      strategy: 'balanced-random',
    };

    expectSimulationIssue({ ...valid, sampleCount: 0 }, 'INVALID_SAMPLE_COUNT');
    expectSimulationIssue({ ...valid, seed: -1 }, 'INVALID_SEED');
    expectSimulationIssue(
      { ...valid, strategy: 'unsupported' as SimulationInput['strategy'] },
      'INVALID_SIMULATION_STRATEGY',
    );
    expectSimulationIssue(
      { ...valid, thresholds: { lowHitRate: 0.8, highHitRate: 0.2 } },
      'INVALID_THRESHOLDS',
    );
  });
});
