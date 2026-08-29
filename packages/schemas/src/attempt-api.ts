import { defineRuntimeSchema, SchemaValidationError } from './runtime-schema';
import type {
  GenderPreference,
  TypedResponse,
  QuestionPresentationSnapshot,
  ResultExperienceSnapshot,
} from '@answer-mystery/domain';
import {
  genderPreferenceSchema,
  typedResponseSchema,
  questionPresentationSnapshotSchema,
  resultExperienceSnapshotSchema,
} from './world-experience';

function extension<T>(schema: { parse(input: unknown): T }, input: unknown, path: string): T {
  try {
    return schema.parse(input);
  } catch {
    return fail(path, 'invalid versioned experience');
  }
}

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
  readonly response?: TypedResponse;
  readonly presentationSnapshot?: QuestionPresentationSnapshot;
}

export interface AttemptResultDto {
  readonly characterId: string;
  readonly displayName: string;
  readonly similarity: number;
  readonly displaySimilarity: number;
  readonly fourKeywords: readonly [string, string, string, string];
  readonly oneLineResult: string;
  readonly threeReasons: readonly [string, string, string];
  readonly characterTitle?: string;
  readonly shareLine?: string;
  readonly portraitAsset?: string | null;
  readonly experience?: ResultExperienceSnapshot;
}

export interface AttemptRecordDto {
  readonly attemptId: string;
  readonly testId: string;
  readonly testVersion: string;
  readonly worldId?: string;
  readonly worldSlug?: string;
  readonly worldName?: string;
  readonly testSlug?: string;
  readonly testName?: string;
  readonly publicationVersion?: number;
  readonly questionCount?: number;
  readonly genderPreference?: GenderPreference;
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
    ...(value.response === undefined
      ? {}
      : { response: extension(typedResponseSchema, value.response, `${path}.response`) }),
    ...(value.presentationSnapshot === undefined
      ? {}
      : {
          presentationSnapshot: extension(
            questionPresentationSnapshotSchema,
            value.presentationSnapshot,
            `${path}.presentationSnapshot`,
          ),
        }),
  };
}

function parseResult(input: unknown, path: string): AttemptResultDto {
  const value = object(input, path);
  return {
    characterId: text(value.characterId, `${path}.characterId`),
    displayName: text(value.displayName, `${path}.displayName`),
    ...(value.experience === undefined
      ? {}
      : {
          experience: extension(
            resultExperienceSnapshotSchema,
            value.experience,
            `${path}.experience`,
          ),
        }),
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
    ...(value.characterTitle === undefined
      ? {}
      : { characterTitle: text(value.characterTitle, `${path}.characterTitle`) }),
    ...(value.shareLine === undefined
      ? {}
      : { shareLine: text(value.shareLine, `${path}.shareLine`) }),
    ...(value.portraitAsset === undefined
      ? {}
      : {
          portraitAsset:
            value.portraitAsset === null
              ? null
              : text(value.portraitAsset, `${path}.portraitAsset`),
        }),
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
  const boundedInteger = (input: unknown, path: string, minimum: number): number => {
    if (
      typeof input !== 'number' ||
      !Number.isInteger(input) ||
      input < minimum ||
      input > 1_000_000
    ) {
      fail(path, `must be an integer between ${minimum} and 1000000`);
    }
    return input;
  };
  return {
    attemptId: text(value.attemptId, 'AttemptRecordDto.attemptId'),
    ...(value.genderPreference === undefined
      ? {}
      : {
          genderPreference: extension(
            genderPreferenceSchema,
            value.genderPreference,
            'AttemptRecordDto.genderPreference',
          ),
        }),
    testId: text(value.testId, 'AttemptRecordDto.testId'),
    testVersion: text(value.testVersion, 'AttemptRecordDto.testVersion'),
    ...(value.worldId === undefined
      ? {}
      : { worldId: text(value.worldId, 'AttemptRecordDto.worldId') }),
    ...(value.worldSlug === undefined
      ? {}
      : { worldSlug: text(value.worldSlug, 'AttemptRecordDto.worldSlug') }),
    ...(value.worldName === undefined
      ? {}
      : { worldName: text(value.worldName, 'AttemptRecordDto.worldName') }),
    ...(value.testSlug === undefined
      ? {}
      : { testSlug: text(value.testSlug, 'AttemptRecordDto.testSlug') }),
    ...(value.testName === undefined
      ? {}
      : { testName: text(value.testName, 'AttemptRecordDto.testName') }),
    ...(value.publicationVersion === undefined
      ? {}
      : {
          publicationVersion: boundedInteger(
            value.publicationVersion,
            'AttemptRecordDto.publicationVersion',
            1,
          ),
        }),
    ...(value.questionCount === undefined
      ? {}
      : {
          questionCount: boundedInteger(value.questionCount, 'AttemptRecordDto.questionCount', 1),
        }),
    status,
    currentQuestionIndex: value.currentQuestionIndex,
    answers,
    result,
    saved: value.saved,
    claimedFromGuest: value.claimedFromGuest,
  };
}

export const attemptRecordDtoSchema = defineRuntimeSchema(parseAttemptRecord);
