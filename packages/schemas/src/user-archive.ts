import { defineRuntimeSchema, SchemaValidationError } from './runtime-schema';

const MAX_ITEMS = 10_000;

function fail(path: string, message: string): never {
  throw new SchemaValidationError(path, message);
}

function object(input: unknown, path: string): Record<string, unknown> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    fail(path, 'must be an object');
  }
  return input as Record<string, unknown>;
}

function text(input: unknown, path: string, maximum = 512): string {
  if (typeof input !== 'string' || input.length === 0 || input.length > maximum) {
    fail(path, `must be a non-empty string of at most ${maximum} characters`);
  }
  return input;
}

function instant(input: unknown, path: string): string {
  const value = text(input, path, 64);
  if (!value.endsWith('Z') || !Number.isFinite(Date.parse(value))) {
    fail(path, 'must be a UTC instant');
  }
  return value;
}

function nonNegativeInteger(input: unknown, path: string): number {
  if (typeof input !== 'number' || !Number.isInteger(input) || input < 0) {
    fail(path, 'must be a non-negative integer');
  }
  return input;
}

function matchScore(input: unknown, path: string): number {
  if (typeof input !== 'number' || !Number.isFinite(input) || input < 0 || input > 100) {
    fail(path, 'must be between 0 and 100');
  }
  return input;
}

function tuple4(input: unknown, path: string): readonly [string, string, string, string] {
  if (!Array.isArray(input) || input.length !== 4) fail(path, 'must contain four strings');
  return [
    text(input[0], `${path}[0]`),
    text(input[1], `${path}[1]`),
    text(input[2], `${path}[2]`),
    text(input[3], `${path}[3]`),
  ];
}

function list(input: unknown, path: string): readonly unknown[] {
  if (!Array.isArray(input) || input.length > MAX_ITEMS) {
    fail(path, `must be an array of at most ${MAX_ITEMS} items`);
  }
  return input;
}

export interface UserAttemptHistoryItemDto {
  readonly attemptId: string;
  readonly worldId: string;
  readonly worldName: string;
  readonly worldSlug?: string;
  readonly testId: string;
  readonly testSlug?: string;
  readonly testName?: string;
  readonly publicationVersion?: number;
  readonly testVersion: string;
  readonly completedAt: string;
  readonly finalCharacterId: string;
  readonly displayName: string;
  readonly matchScore: number;
  readonly fourKeywords: readonly [string, string, string, string];
  readonly oneLineResult: string;
}

export interface UserAttemptHistoryDto {
  readonly total: number;
  readonly exploredWorldCount: number;
  readonly attempts: readonly UserAttemptHistoryItemDto[];
}

export interface UserCollectionEntryDto {
  readonly characterId: string;
  readonly displayName: string;
  readonly worldId: string;
  readonly worldName: string;
  readonly worldSlug?: string;
  readonly highestMatchScore: number;
  readonly firstAcquiredAt: string;
  readonly acquiredCount: number;
}

export interface UserCollectionDto {
  readonly totalIdentities: number;
  readonly entries: readonly UserCollectionEntryDto[];
}

function parseAttempt(input: unknown, path: string): UserAttemptHistoryItemDto {
  const value = object(input, path);
  return {
    attemptId: text(value.attemptId, `${path}.attemptId`, 256),
    worldId: text(value.worldId, `${path}.worldId`, 256),
    worldName: text(value.worldName, `${path}.worldName`),
    ...(value.worldSlug === undefined
      ? {}
      : { worldSlug: text(value.worldSlug, `${path}.worldSlug`, 256) }),
    testId: text(value.testId, `${path}.testId`, 256),
    ...(value.testSlug === undefined
      ? {}
      : { testSlug: text(value.testSlug, `${path}.testSlug`, 256) }),
    ...(value.testName === undefined ? {} : { testName: text(value.testName, `${path}.testName`) }),
    ...(value.publicationVersion === undefined
      ? {}
      : {
          publicationVersion: nonNegativeInteger(
            value.publicationVersion,
            `${path}.publicationVersion`,
          ),
        }),
    testVersion: text(value.testVersion, `${path}.testVersion`, 256),
    completedAt: instant(value.completedAt, `${path}.completedAt`),
    finalCharacterId: text(value.finalCharacterId, `${path}.finalCharacterId`, 256),
    displayName: text(value.displayName, `${path}.displayName`),
    matchScore: matchScore(value.matchScore, `${path}.matchScore`),
    fourKeywords: tuple4(value.fourKeywords, `${path}.fourKeywords`),
    oneLineResult: text(value.oneLineResult, `${path}.oneLineResult`, 4096),
  };
}

function parseHistory(input: unknown): UserAttemptHistoryDto {
  const value = object(input, 'UserAttemptHistoryDto');
  const attempts = list(value.attempts, 'UserAttemptHistoryDto.attempts').map((entry, index) =>
    parseAttempt(entry, `UserAttemptHistoryDto.attempts[${index}]`),
  );
  const total = nonNegativeInteger(value.total, 'UserAttemptHistoryDto.total');
  if (total !== attempts.length) fail('UserAttemptHistoryDto.total', 'must match attempts length');
  return {
    total,
    exploredWorldCount: nonNegativeInteger(
      value.exploredWorldCount,
      'UserAttemptHistoryDto.exploredWorldCount',
    ),
    attempts,
  };
}

function parseCollectionEntry(input: unknown, path: string): UserCollectionEntryDto {
  const value = object(input, path);
  return {
    characterId: text(value.characterId, `${path}.characterId`, 256),
    displayName: text(value.displayName, `${path}.displayName`),
    worldId: text(value.worldId, `${path}.worldId`, 256),
    worldName: text(value.worldName, `${path}.worldName`),
    ...(value.worldSlug === undefined
      ? {}
      : { worldSlug: text(value.worldSlug, `${path}.worldSlug`, 256) }),
    highestMatchScore: matchScore(value.highestMatchScore, `${path}.highestMatchScore`),
    firstAcquiredAt: instant(value.firstAcquiredAt, `${path}.firstAcquiredAt`),
    acquiredCount: nonNegativeInteger(value.acquiredCount, `${path}.acquiredCount`),
  };
}

function parseCollection(input: unknown): UserCollectionDto {
  const value = object(input, 'UserCollectionDto');
  const entries = list(value.entries, 'UserCollectionDto.entries').map((entry, index) =>
    parseCollectionEntry(entry, `UserCollectionDto.entries[${index}]`),
  );
  const totalIdentities = nonNegativeInteger(
    value.totalIdentities,
    'UserCollectionDto.totalIdentities',
  );
  if (totalIdentities !== entries.length) {
    fail('UserCollectionDto.totalIdentities', 'must match entries length');
  }
  return { totalIdentities, entries };
}

export const userAttemptHistoryDtoSchema = defineRuntimeSchema(parseHistory);
export const userCollectionDtoSchema = defineRuntimeSchema(parseCollection);
