import { describe, expect, it } from 'vitest';
import { scoreAttempt } from '../packages/personality-engine/src/index';
import {
  THREE_KINGDOMS_ENGINE_TEST_FIXTURE,
  THREE_KINGDOMS_FIXTURE_MODEL_VERSION,
  THREE_KINGDOMS_FIXTURE_TEST_VERSION,
} from '../packages/personality-engine/fixtures/three-kingdoms';
import {
  answersByOptionIndex,
  character,
  model,
  TEST_MODEL_VERSION,
  TEST_VERSION,
  weightedQuestion,
} from './personality-engine-test-helpers';

function score(engineModel: ReturnType<typeof model>, optionIndexes: readonly number[], topN = 5) {
  return scoreAttempt({
    model: engineModel,
    answers: answersByOptionIndex(engineModel, optionIndexes),
    testVersion: TEST_VERSION,
    modelVersion: TEST_MODEL_VERSION,
    topN,
  });
}

describe('Personality Engine normalization and scoring', () => {
  const singleDimensionModel = model({
    questions: [weightedQuestion('q-structure', 'structure', [-10, 0, 10])],
  });

  it.each([
    { label: 'all-low', optionIndex: 0, raw: -10, normalized: 0, characterId: 'character-low' },
    { label: 'middle', optionIndex: 1, raw: 0, normalized: 50, characterId: 'character-mid' },
    { label: 'all-high', optionIndex: 2, raw: 10, normalized: 100, characterId: 'character-high' },
  ])(
    'maps $label selection onto its theoretical range',
    ({ optionIndex, raw, normalized, characterId }) => {
      const result = score(singleDimensionModel, [optionIndex]);

      expect(result.globalVector.structure).toMatchObject({
        raw,
        possibleMin: -10,
        possibleMax: 10,
        normalized,
        measured: true,
        coverage: 1,
      });
      expect(result.finalCharacterId).toBe(characterId);
      expect(result.matchScore).toBe(100);
    },
  );

  it('distinguishes an unmeasured dimension from a measured score of 50', () => {
    const result = score(singleDimensionModel, [1]);

    expect(result.globalVector.structure).toMatchObject({ normalized: 50, measured: true });
    expect(result.globalVector.socialEnergy).toMatchObject({
      raw: 0,
      possibleMin: 0,
      possibleMax: 0,
      normalized: 50,
      coverage: 0,
      measured: false,
    });
    expect(result.matchVector.map((entry) => entry.dimensionId)).toEqual(['structure']);
  });

  it('normalizes asymmetric option ranges with question weights', () => {
    const engineModel = model({
      questions: [
        weightedQuestion('q-risk-core', 'risk', [-10, 30], 2),
        weightedQuestion('q-risk-support', 'risk', [-5, 5]),
      ],
      characters: [
        character('risk-low', { risk: 0 }),
        character('risk-mid', { risk: 50 }),
        character('risk-high', { risk: 100 }),
      ],
    });
    const result = score(engineModel, [1, 0]);

    expect(result.globalVector.risk.raw).toBe(55);
    expect(result.globalVector.risk.possibleMin).toBe(-25);
    expect(result.globalVector.risk.possibleMax).toBe(65);
    expect(result.globalVector.risk.normalized).toBeCloseTo((80 / 90) * 100, 12);
  });

  it('excludes a measured dimension whose test-level match weight is zero', () => {
    const engineModel = model({
      questions: [
        weightedQuestion('q-structure', 'structure', [-10, 10]),
        weightedQuestion('q-risk', 'risk', [-10, 10]),
      ],
      dimensionWeights: { structure: 1, risk: 0 },
      characters: [
        character('structure-match', { structure: 100, risk: 100 }),
        character('risk-match', { structure: 0, risk: 0 }),
      ],
    });
    const result = score(engineModel, [1, 0]);

    expect(result.finalCharacterId).toBe('structure-match');
    expect(result.matchVector.map((entry) => entry.dimensionId)).toEqual(['structure']);
    expect(result.topMatches[0].dimensionContributions).toHaveLength(1);
  });

  it('supports a local-dimension-only test without promoting local data globally', () => {
    const engineModel = model({
      localDimensions: [{ id: 'strategyVsForce' }],
      questions: [weightedQuestion('q-local', 'strategyVsForce', [-20, 20])],
      characters: [
        character('force', {}, { strategyVsForce: 0 }),
        character('strategy', {}, { strategyVsForce: 100 }),
      ],
    });
    const result = score(engineModel, [1]);

    expect(result.finalCharacterId).toBe('strategy');
    expect(result.localVector.strategyVsForce).toMatchObject({
      normalized: 100,
      measured: true,
    });
    expect(Object.values(result.globalVector).every((entry) => !entry.measured)).toBe(true);
    expect(result.matchVector).toEqual([
      { dimensionId: 'strategyVsForce', scope: 'local', value: 100, weight: 1 },
    ]);
  });

  it('combines explicitly weighted global and local dimensions in one match space', () => {
    const engineModel = model({
      localDimensions: [{ id: 'strategyVsForce' }],
      questions: [
        weightedQuestion('q-global', 'structure', [-20, 20]),
        weightedQuestion('q-local', 'strategyVsForce', [-20, 20]),
      ],
      dimensionWeights: { structure: 2, strategyVsForce: 3 },
      characters: [
        character('hybrid-high', { structure: 100 }, { strategyVsForce: 100 }),
        character('hybrid-low', { structure: 0 }, { strategyVsForce: 0 }),
      ],
    });
    const result = score(engineModel, [1, 1]);

    expect(result.finalCharacterId).toBe('hybrid-high');
    expect(result.matchVector).toEqual([
      { dimensionId: 'structure', scope: 'global', value: 100, weight: 2 },
      { dimensionId: 'strategyVsForce', scope: 'local', value: 100, weight: 3 },
    ]);
  });

  it('returns versioned TOP N matches and deterministic explainability evidence', () => {
    const answers = answersByOptionIndex(
      THREE_KINGDOMS_ENGINE_TEST_FIXTURE,
      [0, 1, 2, 3, 0, 1, 2, 3, 0, 1],
    );
    const result = scoreAttempt({
      model: THREE_KINGDOMS_ENGINE_TEST_FIXTURE,
      answers,
      testVersion: THREE_KINGDOMS_FIXTURE_TEST_VERSION,
      modelVersion: THREE_KINGDOMS_FIXTURE_MODEL_VERSION,
      topN: 5,
    });

    expect(result.testVersion).toBe(THREE_KINGDOMS_FIXTURE_TEST_VERSION);
    expect(result.modelVersion).toBe(THREE_KINGDOMS_FIXTURE_MODEL_VERSION);
    expect(result.topMatches).toHaveLength(5);
    expect(result.finalCharacterId).toBe(result.topMatches[0].characterId);
    expect(result.matchScore).toBe(result.topMatches[0].similarity);
    for (const match of result.topMatches) {
      expect(match.participatingDimensions).toEqual(
        match.dimensionContributions.map((entry) => entry.dimensionId),
      );
      expect(match.closestDimensions.length).toBeGreaterThan(0);
      expect(match.largestGaps.length).toBeGreaterThan(0);
    }
  });
});
