import {
  GLOBAL_DIMENSION_IDS,
  type EngineModel,
  type GlobalDimensionId,
  type RankCharactersInput,
  type ScoreInput,
  type SimulationInput,
  type ValidationIssue,
  type ValidationResult,
} from './types';
import { finiteScaledSum, MAX_SAFE_DIMENSION_WEIGHT } from './numerics';

const DIMENSION_ID_PATTERN = /^[a-z][A-Za-z0-9]*$/;
// Studio-generated relational IDs use a namespaced `type:value` form. Colons are
// deliberately allowed so newly-authored content is validated by the same strict
// engine contract as imported slug-style IDs.
const STABLE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;
const GLOBAL_DIMENSION_SET = new Set<string>(GLOBAL_DIMENSION_IDS);

export class PersonalityEngineValidationError extends Error {
  readonly code = 'VALIDATION_FAILED';
  readonly issues: readonly ValidationIssue[];

  constructor(issues: readonly ValidationIssue[]) {
    const summary = issues.map((issue) => `${issue.path}: ${issue.message}`).join('; ');
    super(`Personality Engine validation failed: ${summary}`);
    this.name = 'PersonalityEngineValidationError';
    this.issues = [...issues];
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function pushIssue(issues: ValidationIssue[], code: string, path: string, message: string): void {
  issues.push({ code, path, message });
}

function validateStableId(
  value: unknown,
  path: string,
  issues: ValidationIssue[],
  code: string,
): value is string {
  if (typeof value !== 'string' || !STABLE_ID_PATTERN.test(value)) {
    pushIssue(issues, code, path, 'must be a non-empty stable ID');
    return false;
  }
  return true;
}

function validateVersion(value: unknown, path: string, issues: ValidationIssue[]): value is string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    pushIssue(issues, 'MISSING_VERSION', path, 'must be a non-empty version string');
    return false;
  }
  return true;
}

function validateBoundedNumber(
  value: unknown,
  path: string,
  issues: ValidationIssue[],
  minimum: number,
  maximum: number,
): value is number {
  if (!isFiniteNumber(value)) {
    pushIssue(issues, 'INVALID_NUMBER', path, 'must be a finite number');
    return false;
  }
  if (value < minimum || value > maximum) {
    pushIssue(issues, 'NUMBER_OUT_OF_RANGE', path, `must be between ${minimum} and ${maximum}`);
    return false;
  }
  return true;
}

function collectLocalDimensionIds(
  rawTest: Record<string, unknown>,
  issues: ValidationIssue[],
): string[] {
  const rawLocalDimensions = rawTest.localDimensions;
  if (rawLocalDimensions === undefined) {
    return [];
  }
  if (!Array.isArray(rawLocalDimensions)) {
    pushIssue(
      issues,
      'MALFORMED_LOCAL_DIMENSION',
      'model.test.localDimensions',
      'must be an array',
    );
    return [];
  }

  const ids: string[] = [];
  const seen = new Set<string>();
  for (const [index, candidate] of rawLocalDimensions.entries()) {
    const path = `model.test.localDimensions[${index}]`;
    if (!isRecord(candidate)) {
      pushIssue(issues, 'MALFORMED_LOCAL_DIMENSION', path, 'must be an object');
      continue;
    }
    const id = candidate.id;
    if (typeof id !== 'string' || !DIMENSION_ID_PATTERN.test(id)) {
      pushIssue(
        issues,
        'INVALID_DIMENSION_ID',
        `${path}.id`,
        'must be a lower-camel-case dimension ID',
      );
      continue;
    }
    if (GLOBAL_DIMENSION_SET.has(id)) {
      pushIssue(
        issues,
        'DUPLICATE_DIMENSION_ID',
        `${path}.id`,
        'must not collide with a global dimension ID',
      );
      continue;
    }
    if (seen.has(id)) {
      pushIssue(issues, 'DUPLICATE_DIMENSION_ID', `${path}.id`, 'must be unique');
      continue;
    }
    seen.add(id);
    ids.push(id);
    if (candidate.label !== undefined && typeof candidate.label !== 'string') {
      pushIssue(issues, 'INVALID_LABEL', `${path}.label`, 'must be a string when provided');
    }
  }
  return ids.sort(stableCompare);
}

function collectQuestionIssues(
  rawTest: Record<string, unknown>,
  knownDimensions: ReadonlySet<string>,
  issues: ValidationIssue[],
): void {
  const rawQuestions = rawTest.questions;
  if (!Array.isArray(rawQuestions) || rawQuestions.length === 0) {
    pushIssue(
      issues,
      'INVALID_QUESTIONS',
      'model.test.questions',
      'must contain at least one question',
    );
    return;
  }

  const questionIds = new Set<string>();
  for (const [questionIndex, rawQuestion] of rawQuestions.entries()) {
    const questionPath = `model.test.questions[${questionIndex}]`;
    if (!isRecord(rawQuestion)) {
      pushIssue(issues, 'INVALID_QUESTION', questionPath, 'must be an object');
      continue;
    }

    if (
      validateStableId(
        rawQuestion.questionId,
        `${questionPath}.questionId`,
        issues,
        'INVALID_QUESTION_ID',
      )
    ) {
      if (questionIds.has(rawQuestion.questionId)) {
        pushIssue(issues, 'DUPLICATE_QUESTION_ID', `${questionPath}.questionId`, 'must be unique');
      }
      questionIds.add(rawQuestion.questionId);
    }

    if (rawQuestion.required !== undefined && typeof rawQuestion.required !== 'boolean') {
      pushIssue(issues, 'INVALID_REQUIRED_FLAG', `${questionPath}.required`, 'must be boolean');
    }

    const questionWeight = rawQuestion.questionWeight;
    if (questionWeight !== undefined) {
      if (!isFiniteNumber(questionWeight)) {
        pushIssue(
          issues,
          'INVALID_NUMBER',
          `${questionPath}.questionWeight`,
          'must be a finite number',
        );
      } else if (questionWeight < 0) {
        pushIssue(
          issues,
          'NEGATIVE_QUESTION_WEIGHT',
          `${questionPath}.questionWeight`,
          'must be greater than or equal to zero',
        );
      }
    }

    const rawOptions = rawQuestion.options;
    if (!Array.isArray(rawOptions) || rawOptions.length < 2) {
      pushIssue(
        issues,
        'INVALID_OPTIONS',
        `${questionPath}.options`,
        'must contain at least two options',
      );
      continue;
    }

    const optionIds = new Set<string>();
    for (const [optionIndex, rawOption] of rawOptions.entries()) {
      const optionPath = `${questionPath}.options[${optionIndex}]`;
      if (!isRecord(rawOption)) {
        pushIssue(issues, 'INVALID_OPTION', optionPath, 'must be an object');
        continue;
      }
      if (
        validateStableId(rawOption.optionId, `${optionPath}.optionId`, issues, 'INVALID_OPTION_ID')
      ) {
        if (optionIds.has(rawOption.optionId)) {
          pushIssue(
            issues,
            'DUPLICATE_OPTION_ID',
            `${optionPath}.optionId`,
            'must be unique within its question',
          );
        }
        optionIds.add(rawOption.optionId);
      }

      if (!Array.isArray(rawOption.weights)) {
        pushIssue(issues, 'INVALID_OPTION_WEIGHTS', `${optionPath}.weights`, 'must be an array');
        continue;
      }
      const weightedDimensions = new Set<string>();
      for (const [weightIndex, rawWeight] of rawOption.weights.entries()) {
        const weightPath = `${optionPath}.weights[${weightIndex}]`;
        if (!isRecord(rawWeight)) {
          pushIssue(issues, 'INVALID_OPTION_WEIGHT', weightPath, 'must be an object');
          continue;
        }
        const dimensionId = rawWeight.dimensionId;
        if (typeof dimensionId !== 'string' || !DIMENSION_ID_PATTERN.test(dimensionId)) {
          pushIssue(
            issues,
            'INVALID_DIMENSION_ID',
            `${weightPath}.dimensionId`,
            'must be a valid dimension ID',
          );
        } else if (!knownDimensions.has(dimensionId)) {
          pushIssue(
            issues,
            'UNKNOWN_DIMENSION',
            `${weightPath}.dimensionId`,
            `does not reference a declared global or local dimension: ${dimensionId}`,
          );
        } else if (weightedDimensions.has(dimensionId)) {
          pushIssue(
            issues,
            'DUPLICATE_OPTION_WEIGHT',
            `${weightPath}.dimensionId`,
            'must appear at most once per option',
          );
        } else {
          weightedDimensions.add(dimensionId);
        }

        if (!isFiniteNumber(rawWeight.effect)) {
          pushIssue(issues, 'INVALID_NUMBER', `${weightPath}.effect`, 'must be a finite number');
        }
      }
    }
  }
}

interface RawOptionEffect {
  readonly effect: number;
  readonly path: string;
}

function rawOptionEffectForDimension(
  rawOption: unknown,
  optionPath: string,
  dimensionId: string,
): RawOptionEffect | undefined {
  if (!isRecord(rawOption) || !Array.isArray(rawOption.weights)) {
    return undefined;
  }
  for (const [weightIndex, rawWeight] of rawOption.weights.entries()) {
    if (!isRecord(rawWeight) || rawWeight.dimensionId !== dimensionId) {
      continue;
    }
    if (!isFiniteNumber(rawWeight.effect)) {
      return undefined;
    }
    return {
      effect: rawWeight.effect,
      path: `${optionPath}.weights[${weightIndex}].effect`,
    };
  }
  return { effect: 0, path: `${optionPath}.weights` };
}

function collectDerivedNormalizationIssues(
  rawTest: Record<string, unknown>,
  knownDimensions: ReadonlySet<string>,
  issues: ValidationIssue[],
): void {
  if (!Array.isArray(rawTest.questions)) {
    return;
  }
  const ranges = new Map<
    string,
    { minimums: number[]; maximums: number[]; lastQuestionPath: string }
  >();

  for (const [questionIndex, rawQuestion] of rawTest.questions.entries()) {
    const questionPath = `model.test.questions[${questionIndex}]`;
    if (!isRecord(rawQuestion) || !Array.isArray(rawQuestion.options)) {
      continue;
    }
    const questionWeight = rawQuestion.questionWeight ?? 1;
    if (!isFiniteNumber(questionWeight) || questionWeight <= 0) {
      continue;
    }

    const referencedDimensions = new Set<string>();
    for (const rawOption of rawQuestion.options) {
      if (!isRecord(rawOption) || !Array.isArray(rawOption.weights)) {
        continue;
      }
      for (const rawWeight of rawOption.weights) {
        if (
          isRecord(rawWeight) &&
          typeof rawWeight.dimensionId === 'string' &&
          knownDimensions.has(rawWeight.dimensionId)
        ) {
          referencedDimensions.add(rawWeight.dimensionId);
        }
      }
    }

    for (const dimensionId of referencedDimensions) {
      const effects = rawQuestion.options.map((rawOption, optionIndex) =>
        rawOptionEffectForDimension(
          rawOption,
          `${questionPath}.options[${optionIndex}]`,
          dimensionId,
        ),
      );
      if (effects.some((effect) => effect === undefined)) {
        continue;
      }
      const validEffects = effects as RawOptionEffect[];
      const minimumEffect = validEffects.reduce(
        (minimum, effect) => Math.min(minimum, effect.effect),
        Number.POSITIVE_INFINITY,
      );
      const maximumEffect = validEffects.reduce(
        (maximum, effect) => Math.max(maximum, effect.effect),
        Number.NEGATIVE_INFINITY,
      );
      if (maximumEffect <= minimumEffect) {
        continue;
      }

      const weightedEffects = validEffects.map((effect) => ({
        value: effect.effect * questionWeight,
        path: effect.path,
      }));
      const unsafeEffects = weightedEffects.filter((effect) => !Number.isFinite(effect.value));
      if (unsafeEffects.length > 0) {
        for (const unsafeEffect of unsafeEffects) {
          pushIssue(
            issues,
            'UNSAFE_NUMERIC_RANGE',
            unsafeEffect.path,
            `effect × questionWeight for ${dimensionId} must remain finite`,
          );
        }
        continue;
      }

      const range = ranges.get(dimensionId) ?? {
        minimums: [],
        maximums: [],
        lastQuestionPath: questionPath,
      };
      range.minimums.push(
        weightedEffects.reduce(
          (minimum, effect) => Math.min(minimum, effect.value),
          Number.POSITIVE_INFINITY,
        ),
      );
      range.maximums.push(
        weightedEffects.reduce(
          (maximum, effect) => Math.max(maximum, effect.value),
          Number.NEGATIVE_INFINITY,
        ),
      );
      range.lastQuestionPath = questionPath;
      ranges.set(dimensionId, range);
    }
  }

  for (const [dimensionId, range] of ranges) {
    const possibleMin = finiteScaledSum(range.minimums);
    const possibleMax = finiteScaledSum(range.maximums);
    if (
      possibleMin === undefined ||
      possibleMax === undefined ||
      !Number.isFinite(possibleMax - possibleMin)
    ) {
      pushIssue(
        issues,
        'UNSAFE_NUMERIC_RANGE',
        `${range.lastQuestionPath}.options`,
        `aggregate theoretical range for ${dimensionId} must remain finite`,
      );
    }
  }
}

function collectDimensionWeightIssues(
  rawTest: Record<string, unknown>,
  knownDimensions: ReadonlySet<string>,
  issues: ValidationIssue[],
): void {
  const rawWeights = rawTest.dimensionWeights;
  if (rawWeights === undefined) {
    return;
  }
  if (!isRecord(rawWeights)) {
    pushIssue(
      issues,
      'INVALID_DIMENSION_WEIGHTS',
      'model.test.dimensionWeights',
      'must be an object',
    );
    return;
  }

  for (const [dimensionId, weight] of Object.entries(rawWeights)) {
    const path = `model.test.dimensionWeights.${dimensionId}`;
    if (!DIMENSION_ID_PATTERN.test(dimensionId) || !knownDimensions.has(dimensionId)) {
      pushIssue(issues, 'INVALID_DIMENSION_ID', path, 'must reference a declared dimension');
    }
    if (!isFiniteNumber(weight)) {
      pushIssue(issues, 'INVALID_NUMBER', path, 'must be a finite number');
    } else if (weight < 0) {
      pushIssue(issues, 'NEGATIVE_DIMENSION_WEIGHT', path, 'must be greater than or equal to zero');
    } else if (weight > MAX_SAFE_DIMENSION_WEIGHT) {
      pushIssue(
        issues,
        'UNSAFE_NUMERIC_RANGE',
        path,
        'must keep weight × maximum 0–100 squared difference finite',
      );
    }
  }
}

function collectCharacterIssues(
  rawModel: Record<string, unknown>,
  localDimensionIds: readonly string[],
  issues: ValidationIssue[],
): void {
  const rawCharacters = rawModel.characters;
  if (!Array.isArray(rawCharacters) || rawCharacters.length === 0) {
    pushIssue(
      issues,
      'INVALID_CHARACTERS',
      'model.characters',
      'must contain at least one character',
    );
    return;
  }

  const characterIds = new Set<string>();
  const modelVersion = rawModel.modelVersion;
  for (const [characterIndex, rawCharacter] of rawCharacters.entries()) {
    const characterPath = `model.characters[${characterIndex}]`;
    if (!isRecord(rawCharacter)) {
      pushIssue(issues, 'INVALID_CHARACTER', characterPath, 'must be an object');
      continue;
    }
    if (
      validateStableId(
        rawCharacter.characterId,
        `${characterPath}.characterId`,
        issues,
        'INVALID_CHARACTER_ID',
      )
    ) {
      if (characterIds.has(rawCharacter.characterId)) {
        pushIssue(
          issues,
          'DUPLICATE_CHARACTER_ID',
          `${characterPath}.characterId`,
          'must be unique',
        );
      }
      characterIds.add(rawCharacter.characterId);
    }

    if (validateVersion(rawCharacter.modelVersion, `${characterPath}.modelVersion`, issues)) {
      if (typeof modelVersion === 'string' && rawCharacter.modelVersion !== modelVersion) {
        pushIssue(
          issues,
          'MODEL_VERSION_MISMATCH',
          `${characterPath}.modelVersion`,
          'must equal model.modelVersion',
        );
      }
    }

    const globalVector = rawCharacter.globalVector;
    if (!isRecord(globalVector)) {
      pushIssue(
        issues,
        'INVALID_GLOBAL_VECTOR',
        `${characterPath}.globalVector`,
        'must be an object containing all eight global dimensions',
      );
    } else {
      for (const dimensionId of GLOBAL_DIMENSION_IDS) {
        validateBoundedNumber(
          globalVector[dimensionId],
          `${characterPath}.globalVector.${dimensionId}`,
          issues,
          0,
          100,
        );
      }
      for (const dimensionId of Object.keys(globalVector)) {
        if (!GLOBAL_DIMENSION_SET.has(dimensionId)) {
          pushIssue(
            issues,
            'UNKNOWN_DIMENSION',
            `${characterPath}.globalVector.${dimensionId}`,
            'is not a global dimension',
          );
        }
      }
    }

    const localVector = rawCharacter.localVector;
    if (localDimensionIds.length === 0) {
      if (
        localVector !== undefined &&
        (!isRecord(localVector) || Object.keys(localVector).length > 0)
      ) {
        pushIssue(
          issues,
          'UNEXPECTED_LOCAL_VECTOR',
          `${characterPath}.localVector`,
          'must be omitted or empty when the test has no local dimensions',
        );
      }
      continue;
    }
    if (!isRecord(localVector)) {
      pushIssue(
        issues,
        'MALFORMED_LOCAL_DIMENSION',
        `${characterPath}.localVector`,
        'must contain every declared local dimension',
      );
      continue;
    }
    for (const dimensionId of localDimensionIds) {
      validateBoundedNumber(
        localVector[dimensionId],
        `${characterPath}.localVector.${dimensionId}`,
        issues,
        0,
        100,
      );
    }
    for (const dimensionId of Object.keys(localVector)) {
      if (!localDimensionIds.includes(dimensionId)) {
        pushIssue(
          issues,
          'UNKNOWN_DIMENSION',
          `${characterPath}.localVector.${dimensionId}`,
          'is not a declared local dimension',
        );
      }
    }
  }
}

export function stableCompare(left: string, right: string): number {
  if (left === right) {
    return 0;
  }
  return left < right ? -1 : 1;
}

export function validateModel(model: unknown): ValidationResult {
  const issues: ValidationIssue[] = [];
  if (!isRecord(model)) {
    return {
      valid: false,
      issues: [{ code: 'INVALID_MODEL', path: 'model', message: 'must be an object' }],
    };
  }

  validateVersion(model.modelVersion, 'model.modelVersion', issues);
  if (!isRecord(model.test)) {
    pushIssue(issues, 'INVALID_TEST', 'model.test', 'must be an object');
  } else {
    validateStableId(model.test.testId, 'model.test.testId', issues, 'INVALID_TEST_ID');
    validateVersion(model.test.testVersion, 'model.test.testVersion', issues);
    const localDimensionIds = collectLocalDimensionIds(model.test, issues);
    const knownDimensions = new Set<string>([...GLOBAL_DIMENSION_IDS, ...localDimensionIds]);
    collectQuestionIssues(model.test, knownDimensions, issues);
    collectDerivedNormalizationIssues(model.test, knownDimensions, issues);
    collectDimensionWeightIssues(model.test, knownDimensions, issues);
    collectCharacterIssues(model, localDimensionIds, issues);
  }

  return { valid: issues.length === 0, issues };
}

export function assertValidModel(model: unknown): asserts model is EngineModel {
  const result = validateModel(model);
  if (!result.valid) {
    throw new PersonalityEngineValidationError(result.issues);
  }
}

function collectAnswerIssues(input: Record<string, unknown>, issues: ValidationIssue[]): void {
  const rawModel = input.model;
  if (!isRecord(rawModel) || !isRecord(rawModel.test) || !Array.isArray(rawModel.test.questions)) {
    return;
  }

  const questionById = new Map<string, Record<string, unknown>>();
  for (const rawQuestion of rawModel.test.questions) {
    if (isRecord(rawQuestion) && typeof rawQuestion.questionId === 'string') {
      questionById.set(rawQuestion.questionId, rawQuestion);
    }
  }

  const answers = input.answers;
  if (!Array.isArray(answers)) {
    pushIssue(issues, 'INVALID_ANSWERS', 'answers', 'must be an array');
    return;
  }
  const answeredQuestionIds = new Set<string>();
  for (const [answerIndex, rawAnswer] of answers.entries()) {
    const answerPath = `answers[${answerIndex}]`;
    if (!isRecord(rawAnswer)) {
      pushIssue(issues, 'INVALID_ANSWER', answerPath, 'must be an object');
      continue;
    }
    const questionId = rawAnswer.questionId;
    const optionId = rawAnswer.optionId;
    if (typeof questionId !== 'string' || !questionById.has(questionId)) {
      pushIssue(
        issues,
        'UNKNOWN_QUESTION',
        `${answerPath}.questionId`,
        'does not match a test question',
      );
      continue;
    }
    if (answeredQuestionIds.has(questionId)) {
      pushIssue(
        issues,
        'DUPLICATE_ANSWER',
        `${answerPath}.questionId`,
        'question was answered more than once',
      );
      continue;
    }
    answeredQuestionIds.add(questionId);
    const question = questionById.get(questionId);
    const options = question?.options;
    const hasOption =
      Array.isArray(options) &&
      options.some((option) => isRecord(option) && option.optionId === optionId);
    if (typeof optionId !== 'string' || !hasOption) {
      pushIssue(
        issues,
        'UNKNOWN_OPTION',
        `${answerPath}.optionId`,
        'does not match an option for its question',
      );
    }
  }

  for (const [questionId, question] of questionById) {
    if (question.required !== false && !answeredQuestionIds.has(questionId)) {
      pushIssue(
        issues,
        'MISSING_REQUIRED_QUESTION',
        `answers.${questionId}`,
        'required question is missing',
      );
    }
  }
}

function collectTopNIssues(value: unknown, issues: ValidationIssue[], path = 'topN'): void {
  if (value === undefined) {
    return;
  }
  if (!Number.isInteger(value) || typeof value !== 'number' || value <= 0) {
    pushIssue(issues, 'INVALID_TOP_N', path, 'must be a positive integer');
  }
}

export function assertValidScoreInput(input: unknown): asserts input is ScoreInput {
  const issues: ValidationIssue[] = [];
  if (!isRecord(input)) {
    throw new PersonalityEngineValidationError([
      { code: 'INVALID_SCORE_INPUT', path: 'input', message: 'must be an object' },
    ]);
  }

  const modelResult = validateModel(input.model);
  issues.push(...modelResult.issues);
  if (validateVersion(input.testVersion, 'testVersion', issues)) {
    if (
      isRecord(input.model) &&
      isRecord(input.model.test) &&
      typeof input.model.test.testVersion === 'string' &&
      input.testVersion !== input.model.test.testVersion
    ) {
      pushIssue(
        issues,
        'TEST_VERSION_MISMATCH',
        'testVersion',
        'must equal model.test.testVersion',
      );
    }
  }
  if (validateVersion(input.modelVersion, 'modelVersion', issues)) {
    if (
      isRecord(input.model) &&
      typeof input.model.modelVersion === 'string' &&
      input.modelVersion !== input.model.modelVersion
    ) {
      pushIssue(issues, 'MODEL_VERSION_MISMATCH', 'modelVersion', 'must equal model.modelVersion');
    }
  }
  collectAnswerIssues(input, issues);
  collectTopNIssues(input.topN, issues);

  if (issues.length > 0) {
    throw new PersonalityEngineValidationError(issues);
  }
}

function collectNormalizedValueIssues(
  value: unknown,
  path: string,
  issues: ValidationIssue[],
): void {
  if (!isRecord(value)) {
    pushIssue(issues, 'INVALID_NORMALIZED_VALUE', path, 'must be an object');
    return;
  }
  validateBoundedNumber(value.normalized, `${path}.normalized`, issues, 0, 100);
  if (typeof value.measured !== 'boolean') {
    pushIssue(issues, 'INVALID_MEASURED_FLAG', `${path}.measured`, 'must be boolean');
  }
}

export function assertValidRankInput(input: unknown): asserts input is RankCharactersInput {
  const issues: ValidationIssue[] = [];
  if (!isRecord(input)) {
    throw new PersonalityEngineValidationError([
      { code: 'INVALID_RANK_INPUT', path: 'input', message: 'must be an object' },
    ]);
  }
  const modelResult = validateModel(input.model);
  issues.push(...modelResult.issues);
  const vector = input.vector;
  if (!isRecord(vector)) {
    pushIssue(issues, 'INVALID_VECTOR', 'vector', 'must be an object');
  } else {
    if (!isRecord(vector.globalVector)) {
      pushIssue(issues, 'INVALID_GLOBAL_VECTOR', 'vector.globalVector', 'must be an object');
    } else {
      for (const dimensionId of GLOBAL_DIMENSION_IDS) {
        collectNormalizedValueIssues(
          vector.globalVector[dimensionId],
          `vector.globalVector.${dimensionId}`,
          issues,
        );
      }
      for (const dimensionId of Object.keys(vector.globalVector)) {
        if (!GLOBAL_DIMENSION_SET.has(dimensionId)) {
          pushIssue(
            issues,
            'UNKNOWN_DIMENSION',
            `vector.globalVector.${dimensionId}`,
            'is not a global dimension',
          );
        }
      }
    }

    const localDimensions =
      isRecord(input.model) &&
      isRecord(input.model.test) &&
      Array.isArray(input.model.test.localDimensions)
        ? input.model.test.localDimensions
            .filter(isRecord)
            .map((dimension) => dimension.id)
            .filter((id): id is string => typeof id === 'string')
            .sort(stableCompare)
        : [];
    const localVector = vector.localVector;
    if (localDimensions.length > 0 && !isRecord(localVector)) {
      pushIssue(
        issues,
        'INVALID_LOCAL_VECTOR',
        'vector.localVector',
        'must contain local dimensions',
      );
    } else if (isRecord(localVector)) {
      for (const dimensionId of localDimensions) {
        collectNormalizedValueIssues(
          localVector[dimensionId],
          `vector.localVector.${dimensionId}`,
          issues,
        );
      }
      for (const dimensionId of Object.keys(localVector)) {
        if (!localDimensions.includes(dimensionId)) {
          pushIssue(
            issues,
            'UNKNOWN_DIMENSION',
            `vector.localVector.${dimensionId}`,
            'is not a declared local dimension',
          );
        }
      }
    }
  }
  collectTopNIssues(input.topN, issues);
  if (issues.length > 0) {
    throw new PersonalityEngineValidationError(issues);
  }
}

export function assertValidSimulationInput(input: unknown): asserts input is SimulationInput {
  const issues: ValidationIssue[] = [];
  if (!isRecord(input)) {
    throw new PersonalityEngineValidationError([
      { code: 'INVALID_SIMULATION_INPUT', path: 'input', message: 'must be an object' },
    ]);
  }
  const modelResult = validateModel(input.model);
  issues.push(...modelResult.issues);
  if (
    !Number.isInteger(input.sampleCount) ||
    typeof input.sampleCount !== 'number' ||
    input.sampleCount <= 0
  ) {
    pushIssue(issues, 'INVALID_SAMPLE_COUNT', 'sampleCount', 'must be a positive integer');
  }
  if (
    !Number.isInteger(input.seed) ||
    typeof input.seed !== 'number' ||
    input.seed < 0 ||
    input.seed > 0xffffffff
  ) {
    pushIssue(issues, 'INVALID_SEED', 'seed', 'must be an integer between 0 and 4294967295');
  }
  if (
    input.strategy !== 'balanced-random' &&
    input.strategy !== 'random_uniform' &&
    input.strategy !== 'structured_profiles'
  ) {
    pushIssue(
      issues,
      'INVALID_SIMULATION_STRATEGY',
      'strategy',
      'must be random_uniform or structured_profiles',
    );
  }
  if (input.thresholds !== undefined) {
    if (!isRecord(input.thresholds)) {
      pushIssue(issues, 'INVALID_THRESHOLDS', 'thresholds', 'must be an object');
    } else {
      for (const key of ['lowHitRate', 'highHitRate'] as const) {
        if (input.thresholds[key] !== undefined) {
          validateBoundedNumber(input.thresholds[key], `thresholds.${key}`, issues, 0, 1);
        }
      }
      if (input.thresholds.characterOverlapDistance !== undefined) {
        validateBoundedNumber(
          input.thresholds.characterOverlapDistance,
          'thresholds.characterOverlapDistance',
          issues,
          0,
          100,
        );
      }
      if (
        isFiniteNumber(input.thresholds.lowHitRate) &&
        isFiniteNumber(input.thresholds.highHitRate) &&
        input.thresholds.lowHitRate > input.thresholds.highHitRate
      ) {
        pushIssue(
          issues,
          'INVALID_THRESHOLDS',
          'thresholds',
          'lowHitRate must not exceed highHitRate',
        );
      }
    }
  }
  if (issues.length > 0) {
    throw new PersonalityEngineValidationError(issues);
  }
}

export function getLocalDimensionIds(model: EngineModel): string[] {
  return [...(model.test.localDimensions ?? [])]
    .map((dimension) => dimension.id)
    .sort(stableCompare);
}

export function getDimensionWeight(model: EngineModel, dimensionId: string): number {
  return model.test.dimensionWeights?.[dimensionId] ?? 1;
}

export function isGlobalDimensionId(dimensionId: string): dimensionId is GlobalDimensionId {
  return GLOBAL_DIMENSION_SET.has(dimensionId);
}
