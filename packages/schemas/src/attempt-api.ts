import { defineRuntimeSchema, SchemaValidationError } from './runtime-schema';

function fail(path: string, message: string): never {
  throw new SchemaValidationError(path, message);
}

function object(input: unknown, path: string): Record<string, unknown> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    fail(path, 'must be an object');
  }
  return input as Record<string, unknown>;
}

function text(input: unknown, path: string): string {
  if (typeof input !== 'string' || input.length === 0 || input.length > 4096) {
    fail(path, 'must be a bounded non-empty string');
  }
  return input;
}

function score(input: unknown, path: string): number {
  if (typeof input !== 'number' || !Number.isFinite(input) || input < 0 || input > 100) {
    fail(path, 'must be between 0 and 100');
  }
  return input;
}

function stringTuple(input: unknown, length: number, path: string): readonly string[] {
  if (!Array.isArray(input) || input.length !== length) {
    fail(path, `must contain exactly ${length} strings`);
  }
  return input.map((value, index) => text(value, `${path}[${index}]`));
}

export interface AttemptAnswerDto {
  readonly questionId: string;
  readonly optionId: string;
}

export interface AttemptResultDto {
  readonly characterId: string;
  readonly displayName: string;
  readonly similarity: number;
  readonly displaySimilarity: number;
  readonly fourKeywords: readonly [string, string, string, string];
  readonly oneLineResult: string;
  readonly threeReasons: readonly [string, string, string];
}

export interface AttemptRecordDto {
  readonly attemptId: string;
  readonly testId: string;
  readonly testVersion: string;
  readonly status: 'in_progress' | 'completed';
  readonly currentQuestionIndex: number;
  readonly answers: readonly AttemptAnswerDto[];
  readonly result: AttemptResultDto | null;
  readonly saved: boolean;
  readonly claimedFromGuest: boolean;
}

function parseAnswer(input: unknown, path: string): AttemptAnswerDto {
  const value = object(input, path);
  return {
    questionId: text(value.questionId, `${path}.questionId`),
    optionId: text(value.optionId, `${path}.optionId`),
  };
}

function parseResult(input: unknown, path: string): AttemptResultDto {
  const value = object(input, path);
  return {
    characterId: text(value.characterId, `${path}.characterId`),
    displayName: text(value.displayName, `${path}.displayName`),
    similarity: score(value.similarity, `${path}.similarity`),
    displaySimilarity: score(value.displaySimilarity, `${path}.displaySimilarity`),
    fourKeywords: stringTuple(
      value.fourKeywords,
      4,
      `${path}.fourKeywords`,
    ) as AttemptResultDto['fourKeywords'],
    oneLineResult: text(value.oneLineResult, `${path}.oneLineResult`),
    threeReasons: stringTuple(
      value.threeReasons,
      3,
      `${path}.threeReasons`,
    ) as AttemptResultDto['threeReasons'],
  };
}

function parseAttemptRecord(input: unknown): AttemptRecordDto {
  const value = object(input, 'AttemptRecordDto');
  const status = value.status;
  if (status !== 'in_progress' && status !== 'completed') {
    fail('AttemptRecordDto.status', 'must be in_progress or completed');
  }
  if (
    typeof value.currentQuestionIndex !== 'number' ||
    !Number.isInteger(value.currentQuestionIndex) ||
    value.currentQuestionIndex < 0 ||
    value.currentQuestionIndex > 1024
  ) {
    fail('AttemptRecordDto.currentQuestionIndex', 'must be a non-negative bounded integer');
  }
  if (!Array.isArray(value.answers) || value.answers.length > 1024) {
    fail('AttemptRecordDto.answers', 'must be a bounded array');
  }
  const answers = value.answers.map((answer, index) =>
    parseAnswer(answer, `AttemptRecordDto.answers[${index}]`),
  );
  if (new Set(answers.map((answer) => answer.questionId)).size !== answers.length) {
    fail('AttemptRecordDto.answers', 'must not repeat question IDs');
  }
  if (typeof value.saved !== 'boolean') fail('AttemptRecordDto.saved', 'must be boolean');
  if (typeof value.claimedFromGuest !== 'boolean') {
    fail('AttemptRecordDto.claimedFromGuest', 'must be boolean');
  }
  const result =
    value.result === null ? null : parseResult(value.result, 'AttemptRecordDto.result');
  if ((status === 'completed') !== (result !== null)) {
    fail('AttemptRecordDto.result', 'must match attempt completion status');
  }
  return {
    attemptId: text(value.attemptId, 'AttemptRecordDto.attemptId'),
    testId: text(value.testId, 'AttemptRecordDto.testId'),
    testVersion: text(value.testVersion, 'AttemptRecordDto.testVersion'),
    status,
    currentQuestionIndex: value.currentQuestionIndex,
    answers,
    result,
    saved: value.saved,
    claimedFromGuest: value.claimedFromGuest,
  };
}

export const attemptRecordDtoSchema = defineRuntimeSchema(parseAttemptRecord);
