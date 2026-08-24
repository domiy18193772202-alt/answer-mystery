import { describe, expect, it } from 'vitest';
import {
  PersonalityEngineValidationError,
  scoreAttempt,
  validateModel,
  type EngineModel,
  type ScoreInput,
} from '../packages/personality-engine/src/index';
import {
  answersByOptionIndex,
  character,
  model,
  TEST_MODEL_VERSION,
  TEST_VERSION,
  weightedQuestion,
} from './personality-engine-test-helpers';

function inputFor(engineModel: EngineModel): ScoreInput {
  return {
    model: engineModel,
    answers: answersByOptionIndex(
      engineModel,
      engineModel.test.questions.map(() => 0),
    ),
    testVersion: TEST_VERSION,
    modelVersion: TEST_MODEL_VERSION,
  };
}

function expectIssue(run: () => unknown, code: string, pathFragment: string): void {
  let caught: unknown;
  try {
    run();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(PersonalityEngineValidationError);
  const validationError = caught as PersonalityEngineValidationError;
  expect(
    validationError.issues.some(
      (issue) => issue.code === code && issue.path.includes(pathFragment),
    ),
  ).toBe(true);
}

describe('Personality Engine strict validation', () => {
  const baseModel = model({
    questions: [weightedQuestion('q-structure', 'structure', [-10, 10])],
  });

  it.each([
    {
      label: 'unknown question',
      answers: [{ questionId: 'missing-question', optionId: 'q-structure-o0' }],
      code: 'UNKNOWN_QUESTION',
      path: 'questionId',
    },
    {
      label: 'unknown option',
      answers: [{ questionId: 'q-structure', optionId: 'missing-option' }],
      code: 'UNKNOWN_OPTION',
      path: 'optionId',
    },
    {
      label: 'duplicate answer',
      answers: [
        { questionId: 'q-structure', optionId: 'q-structure-o0' },
        { questionId: 'q-structure', optionId: 'q-structure-o1' },
      ],
      code: 'DUPLICATE_ANSWER',
      path: 'questionId',
    },
    {
      label: 'missing required question',
      answers: [],
      code: 'MISSING_REQUIRED_QUESTION',
      path: 'q-structure',
    },
  ])('rejects $label with a locatable issue', ({ answers, code, path }) => {
    expectIssue(
      () =>
        scoreAttempt({
          ...inputFor(baseModel),
          answers,
        }),
      code,
      path,
    );
  });

  it.each([
    { label: 'NaN option effect', value: Number.NaN },
    { label: 'Infinity option effect', value: Number.POSITIVE_INFINITY },
  ])('rejects $label', ({ value }) => {
    const question = weightedQuestion('q-structure', 'structure', [-10, 10]);
    const invalidQuestion = {
      ...question,
      options: [
        {
          ...question.options[0],
          weights: [{ dimensionId: 'structure' as const, effect: value }],
        },
        question.options[1],
      ],
    };
    const invalidModel = model({ questions: [invalidQuestion] });

    expectIssue(() => scoreAttempt(inputFor(invalidModel)), 'INVALID_NUMBER', '.effect');
  });

  it.each([
    { label: 'NaN question weight', value: Number.NaN, code: 'INVALID_NUMBER' },
    { label: 'Infinity question weight', value: Number.POSITIVE_INFINITY, code: 'INVALID_NUMBER' },
    { label: 'negative question weight', value: -1, code: 'NEGATIVE_QUESTION_WEIGHT' },
  ])('rejects $label', ({ value, code }) => {
    const invalidModel = model({
      questions: [
        { ...weightedQuestion('q-structure', 'structure', [-10, 10]), questionWeight: value },
      ],
    });

    expectIssue(() => scoreAttempt(inputFor(invalidModel)), code, 'questionWeight');
  });

  it('rejects negative dimension match weights', () => {
    const invalidModel = model({
      questions: [weightedQuestion('q-structure', 'structure', [-10, 10])],
      dimensionWeights: { structure: -0.5 },
    });

    expectIssue(
      () => scoreAttempt(inputFor(invalidModel)),
      'NEGATIVE_DIMENSION_WEIGHT',
      'dimensionWeights.structure',
    );
  });

  it('rejects a character dimension outside the 0-100 contract', () => {
    const invalidModel = model({
      questions: [weightedQuestion('q-structure', 'structure', [-10, 10])],
      characters: [character('invalid-character', { structure: 101 })],
    });

    expectIssue(
      () => scoreAttempt(inputFor(invalidModel)),
      'NUMBER_OUT_OF_RANGE',
      'globalVector.structure',
    );
  });

  it('rejects invalid and malformed local dimensions', () => {
    const invalidModel = model({
      localDimensions: [{ id: 'bad-local-id' }],
      questions: [weightedQuestion('q-structure', 'structure', [-10, 10])],
      characters: [character('character', {}, { 'bad-local-id': 50 })],
    });

    expectIssue(
      () => scoreAttempt(inputFor(invalidModel)),
      'INVALID_DIMENSION_ID',
      'localDimensions[0].id',
    );
  });

  it('rejects direct character references in option weights as unknown dimensions', () => {
    const invalidModel = model({
      questions: [weightedQuestion('q-character-coupled', 'zhugeLiang', [-2, 2])],
    });

    expectIssue(() => scoreAttempt(inputFor(invalidModel)), 'UNKNOWN_DIMENSION', 'dimensionId');
  });

  it('rejects duplicated character IDs', () => {
    const invalidModel = model({
      questions: [weightedQuestion('q-structure', 'structure', [-10, 10])],
      characters: [character('duplicate'), character('duplicate')],
    });

    expectIssue(
      () => scoreAttempt(inputFor(invalidModel)),
      'DUPLICATE_CHARACTER_ID',
      'characterId',
    );
  });

  it('rejects duplicated question and option IDs', () => {
    const question = weightedQuestion('q-duplicate', 'structure', [-10, 10]);
    const duplicateQuestionModel = model({ questions: [question, { ...question }] });
    const duplicateOptionModel = model({
      questions: [
        {
          ...question,
          options: [question.options[0], { ...question.options[0] }],
        },
      ],
    });

    expectIssue(
      () => scoreAttempt(inputFor(duplicateQuestionModel)),
      'DUPLICATE_QUESTION_ID',
      'questionId',
    );
    expectIssue(
      () => scoreAttempt(inputFor(duplicateOptionModel)),
      'DUPLICATE_OPTION_ID',
      'optionId',
    );
  });

  it('accepts namespaced stable IDs generated by relational authoring', () => {
    const question = weightedQuestion('question:one', 'structure', [-10, 10]);
    const namespacedModel = model({
      questions: [question],
      characters: [
        character('character:low', { structure: 0 }),
        character('character:high', { structure: 100 }),
      ],
    });

    expect(
      validateModel({
        ...namespacedModel,
        test: { ...namespacedModel.test, testId: 'test:one' },
      }),
    ).toEqual({ valid: true, issues: [] });
  });

  it('rejects a missing character local vector for a declared local dimension', () => {
    const invalidModel = model({
      localDimensions: [{ id: 'strategyVsForce' }],
      questions: [weightedQuestion('q-local', 'strategyVsForce', [-10, 10])],
      characters: [character('missing-local-vector')],
    });

    expectIssue(
      () => scoreAttempt(inputFor(invalidModel)),
      'MALFORMED_LOCAL_DIMENSION',
      'localVector',
    );
  });

  it('rejects a missing model version and a mismatched score version', () => {
    const missingVersionModel = { ...baseModel, modelVersion: '' } as EngineModel;
    expectIssue(
      () => scoreAttempt({ ...inputFor(missingVersionModel), modelVersion: '' }),
      'MISSING_VERSION',
      'model.modelVersion',
    );
    expectIssue(
      () => scoreAttempt({ ...inputFor(baseModel), modelVersion: 'wrong-version' }),
      'MODEL_VERSION_MISMATCH',
      'modelVersion',
    );
  });

  it('rejects a mismatched test version and invalid TOP N', () => {
    expectIssue(
      () => scoreAttempt({ ...inputFor(baseModel), testVersion: 'wrong-test-version' }),
      'TEST_VERSION_MISMATCH',
      'testVersion',
    );
    expectIssue(() => scoreAttempt({ ...inputFor(baseModel), topN: 0 }), 'INVALID_TOP_N', 'topN');
  });

  it('throws a clear error when no measured dimension has positive match weight', () => {
    const noMatchModel = model({
      questions: [weightedQuestion('q-structure', 'structure', [-10, 10])],
      dimensionWeights: { structure: 0 },
    });

    expectIssue(() => scoreAttempt(inputFor(noMatchModel)), 'NO_MATCH_DIMENSIONS', 'vector');
  });

  it('returns every model issue without silently repairing the input', () => {
    const invalidModel = {
      ...baseModel,
      modelVersion: '',
      characters: [character('duplicate'), character('duplicate', { structure: -1 })],
    };
    const validation = validateModel(invalidModel);

    expect(validation.valid).toBe(false);
    expect(validation.issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining([
        'MISSING_VERSION',
        'MODEL_VERSION_MISMATCH',
        'DUPLICATE_CHARACTER_ID',
        'NUMBER_OUT_OF_RANGE',
      ]),
    );
  });
});
