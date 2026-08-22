import { describe, expect, it } from 'vitest';
import {
  GLOBAL_DIMENSION_IDS,
  rankCharacters,
  scoreAttempt,
  type EngineModel,
  type GlobalDimensionId,
  type NormalizedDimensionValue,
} from '../packages/personality-engine/src/index';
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

function reverseRecord<T>(record: Readonly<Record<string, T>>): Record<string, T> {
  return Object.fromEntries(Object.entries(record).reverse());
}

function fixtureScore(engineModel: EngineModel = THREE_KINGDOMS_ENGINE_TEST_FIXTURE) {
  return scoreAttempt({
    model: engineModel,
    answers: answersByOptionIndex(engineModel, [0, 1, 2, 3, 0, 1, 2, 3, 0, 1]),
    testVersion: THREE_KINGDOMS_FIXTURE_TEST_VERSION,
    modelVersion: THREE_KINGDOMS_FIXTURE_MODEL_VERSION,
    topN: 8,
  });
}

function normalizedGlobalVector(structure: number) {
  return Object.fromEntries(
    GLOBAL_DIMENSION_IDS.map((dimensionId) => [
      dimensionId,
      {
        normalized: dimensionId === 'structure' ? structure : 50,
        measured: dimensionId === 'structure',
      } satisfies NormalizedDimensionValue,
    ]),
  ) as Record<GlobalDimensionId, NormalizedDimensionValue>;
}

describe('Personality Engine determinism and invariants', () => {
  it('returns a deep-equal result for the same input across 100 runs', () => {
    const expected = fixtureScore();

    for (let run = 0; run < 100; run += 1) {
      expect(fixtureScore()).toEqual(expected);
    }
  });

  it('is unaffected by object property insertion order', () => {
    const reorderedModel: EngineModel = {
      characters: THREE_KINGDOMS_ENGINE_TEST_FIXTURE.characters.map((fixtureCharacter) => ({
        localVector: reverseRecord(fixtureCharacter.localVector ?? {}),
        globalVector: reverseRecord(
          fixtureCharacter.globalVector,
        ) as EngineModel['characters'][number]['globalVector'],
        modelVersion: fixtureCharacter.modelVersion,
        characterId: fixtureCharacter.characterId,
      })),
      test: {
        dimensionWeights: reverseRecord(
          THREE_KINGDOMS_ENGINE_TEST_FIXTURE.test.dimensionWeights ?? {},
        ),
        questions: THREE_KINGDOMS_ENGINE_TEST_FIXTURE.test.questions.map((question) => ({
          options: question.options.map((option) => ({
            weights: option.weights.map((weight) => ({
              effect: weight.effect,
              dimensionId: weight.dimensionId,
            })),
            optionId: option.optionId,
          })),
          questionWeight: question.questionWeight,
          questionId: question.questionId,
        })),
        localDimensions: THREE_KINGDOMS_ENGINE_TEST_FIXTURE.test.localDimensions?.map(
          (dimension) => ({ label: dimension.label, id: dimension.id }),
        ),
        testVersion: THREE_KINGDOMS_ENGINE_TEST_FIXTURE.test.testVersion,
        testId: THREE_KINGDOMS_ENGINE_TEST_FIXTURE.test.testId,
      },
      modelVersion: THREE_KINGDOMS_ENGINE_TEST_FIXTURE.modelVersion,
    };

    expect(fixtureScore(reorderedModel)).toEqual(fixtureScore());
  });

  it('uses characterId lexical ascending as the stable tie breaker', () => {
    const tieModel = model({
      questions: [weightedQuestion('q-structure', 'structure', [-10, 10])],
      characters: [
        character('zeta-character', { structure: 50 }),
        character('alpha-character', { structure: 50 }),
      ],
    });
    const result = scoreAttempt({
      model: tieModel,
      answers: answersByOptionIndex(tieModel, [0]),
      testVersion: TEST_VERSION,
      modelVersion: TEST_MODEL_VERSION,
      topN: 2,
    });

    expect(result.topMatches.map((match) => match.characterId)).toEqual([
      'alpha-character',
      'zeta-character',
    ]);
  });

  it('keeps normalized scores, distance, and similarity inside their contracts', () => {
    for (let run = 0; run < 64; run += 1) {
      const optionIndexes = THREE_KINGDOMS_ENGINE_TEST_FIXTURE.test.questions.map(
        (_, questionIndex) => (run + questionIndex) % 4,
      );
      const result = scoreAttempt({
        model: THREE_KINGDOMS_ENGINE_TEST_FIXTURE,
        answers: answersByOptionIndex(THREE_KINGDOMS_ENGINE_TEST_FIXTURE, optionIndexes),
        testVersion: THREE_KINGDOMS_FIXTURE_TEST_VERSION,
        modelVersion: THREE_KINGDOMS_FIXTURE_MODEL_VERSION,
        topN: 8,
      });

      for (const dimension of [
        ...Object.values(result.globalVector),
        ...Object.values(result.localVector),
      ]) {
        expect(dimension.normalized).toBeGreaterThanOrEqual(0);
        expect(dimension.normalized).toBeLessThanOrEqual(100);
      }
      for (const match of result.topMatches) {
        expect(match.distance).toBeGreaterThanOrEqual(0);
        expect(match.distance).toBeLessThanOrEqual(100);
        expect(match.similarity).toBeGreaterThanOrEqual(0);
        expect(match.similarity).toBeLessThanOrEqual(100);
      }
    }
  });

  it('returns similarity 100 when the user and character vectors are identical', () => {
    const exactModel = model({
      questions: [weightedQuestion('q-structure', 'structure', [-10, 0, 10])],
      characters: [character('exact', { structure: 50 })],
    });
    const result = scoreAttempt({
      model: exactModel,
      answers: answersByOptionIndex(exactModel, [1]),
      testVersion: TEST_VERSION,
      modelVersion: TEST_MODEL_VERSION,
    });

    expect(result.topMatches[0].distance).toBe(0);
    expect(result.topMatches[0].similarity).toBe(100);
  });

  it('does not reduce distance when one dimension gap increases', () => {
    const rankModel = model({
      questions: [weightedQuestion('q-structure', 'structure', [-10, 10])],
      characters: [character('target', { structure: 50 })],
    });
    const exact = rankCharacters({
      model: rankModel,
      vector: { globalVector: normalizedGlobalVector(50) },
      topN: 1,
    })[0];
    const farther = rankCharacters({
      model: rankModel,
      vector: { globalVector: normalizedGlobalVector(100) },
      topN: 1,
    })[0];

    expect(exact.distance).toBe(0);
    expect(farther.distance).toBeGreaterThanOrEqual(exact.distance);
    expect(farther.distance).toBe(50);
  });

  it('handles extreme 0 and 100 character vectors without overflow', () => {
    const extremeModel = model({
      questions: [weightedQuestion('q-structure', 'structure', [-10, 10])],
      characters: [character('zero', { structure: 0 }), character('hundred', { structure: 100 })],
    });
    const result = scoreAttempt({
      model: extremeModel,
      answers: answersByOptionIndex(extremeModel, [1]),
      testVersion: TEST_VERSION,
      modelVersion: TEST_MODEL_VERSION,
      topN: 2,
    });

    expect(result.topMatches[0]).toMatchObject({
      characterId: 'hundred',
      distance: 0,
      similarity: 100,
    });
    expect(result.topMatches[1]).toMatchObject({
      characterId: 'zero',
      distance: 100,
      similarity: 0,
    });
  });
});
