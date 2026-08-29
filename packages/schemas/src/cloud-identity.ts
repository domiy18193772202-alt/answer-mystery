import {
  ANONYMOUS_IDENTITY_STATUSES,
  ATTEMPT_STATUSES,
  AUTH_PROVIDERS,
  RESULT_SNAPSHOT_SCHEMA_VERSION,
  USER_STATUSES,
  assertValidTestAttempt,
  type AnonymousIdentity,
  type Answer,
  type AuthIdentity,
  type AuthSessionCredential,
  type GuestSessionCredential,
  type IdentityClaim,
  type LocalDimensionScoreV1,
  type LocalDimensionScoresV1,
  type MatchDimensionContributionV1,
  type NormalizedDimensionScoreV1,
  type NormalizedDimensionScoresV1,
  type RawDimensionScoreV1,
  type RawDimensionScoresV1,
  type ResultContentSnapshotV1,
  type ResultSnapshot,
  type TestAttempt,
  type TopMatchV1,
  type TopMatchesV1,
  type User,
} from '@answer-mystery/domain/cloud-identity';
import { defineRuntimeSchema, SchemaValidationError } from './runtime-schema';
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
    throw new SchemaValidationError(path, 'invalid versioned experience data');
  }
}

const MAX_ID_LENGTH = 256;
const MAX_SHORT_TEXT_LENGTH = 512;
const MAX_LONG_TEXT_LENGTH = 4096;

function fail(path: string, message: string): never {
  throw new SchemaValidationError(path, message);
}

function record(input: unknown, path: string): Record<string, unknown> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    fail(path, 'must be an object');
  }
  return input as Record<string, unknown>;
}

function nonEmptyString(
  input: unknown,
  path: string,
  maximumLength = MAX_SHORT_TEXT_LENGTH,
): string {
  if (typeof input !== 'string' || input.trim().length === 0) {
    fail(path, 'must be a non-empty string');
  }
  if (input.length > maximumLength) {
    fail(path, `must contain at most ${maximumLength} characters`);
  }
  return input;
}

function id(input: unknown, path: string): string {
  return nonEmptyString(input, path, MAX_ID_LENGTH);
}

function nullableId(input: unknown, path: string): string | null {
  return input === null ? null : id(input, path);
}

function instant(input: unknown, path: string): string {
  const value = nonEmptyString(input, path, 64);
  if (!value.endsWith('Z') || !Number.isFinite(Date.parse(value))) {
    fail(path, 'must be a valid UTC instant');
  }
  return value;
}

function nullableInstant(input: unknown, path: string): string | null {
  return input === null ? null : instant(input, path);
}

function finiteNumber(input: unknown, path: string): number {
  if (typeof input !== 'number' || !Number.isFinite(input)) {
    fail(path, 'must be a finite number');
  }
  return input;
}

function boundedNumber(input: unknown, path: string, minimum: number, maximum: number): number {
  const value = finiteNumber(input, path);
  if (value < minimum || value > maximum) {
    fail(path, `must be between ${minimum} and ${maximum}`);
  }
  return value;
}

function nonNegativeNumber(input: unknown, path: string): number {
  const value = finiteNumber(input, path);
  if (value < 0) fail(path, 'must be non-negative');
  return value;
}

function nonNegativeInteger(input: unknown, path: string): number {
  const value = nonNegativeNumber(input, path);
  if (!Number.isInteger(value)) fail(path, 'must be an integer');
  return value;
}

function boolean(input: unknown, path: string): boolean {
  if (typeof input !== 'boolean') fail(path, 'must be a boolean');
  return input;
}

function literalOne(input: unknown, path: string): 1 {
  if (input !== RESULT_SNAPSHOT_SCHEMA_VERSION) fail(path, 'must equal 1');
  return RESULT_SNAPSHOT_SCHEMA_VERSION;
}

function enumValue<const T extends readonly string[]>(
  input: unknown,
  path: string,
  values: T,
): T[number] {
  if (typeof input !== 'string' || !values.includes(input)) {
    fail(path, `must be one of: ${values.join(', ')}`);
  }
  return input as T[number];
}

function array(input: unknown, path: string): readonly unknown[] {
  if (!Array.isArray(input)) fail(path, 'must be an array');
  return input;
}

function stringArray(
  input: unknown,
  path: string,
  options: { readonly allowEmpty: boolean; readonly maximumLength?: number } = {
    allowEmpty: true,
  },
): readonly string[] {
  const raw = array(input, path);
  if (!options.allowEmpty && raw.length === 0) fail(path, 'must not be empty');
  if (options.maximumLength !== undefined && raw.length > options.maximumLength) {
    fail(path, `must contain at most ${options.maximumLength} entries`);
  }
  const values = raw.map((value, index) => id(value, `${path}[${index}]`));
  if (new Set(values).size !== values.length) fail(path, 'must not contain duplicate IDs');
  return values;
}

function ensureUniqueById<T extends { readonly dimensionId: string }>(
  entries: readonly T[],
  path: string,
): void {
  if (new Set(entries.map((entry) => entry.dimensionId)).size !== entries.length) {
    fail(path, 'must not contain duplicate dimension IDs');
  }
}

function parseRawDimensionScore(input: unknown, path: string): RawDimensionScoreV1 {
  const value = record(input, path);
  const possibleMin = finiteNumber(value.possibleMin, `${path}.possibleMin`);
  const possibleMax = finiteNumber(value.possibleMax, `${path}.possibleMax`);
  const raw = finiteNumber(value.raw, `${path}.raw`);
  const coverage = boundedNumber(value.coverage, `${path}.coverage`, 0, 1);
  const measured = boolean(value.measured, `${path}.measured`);
  if (!measured && (raw !== 0 || possibleMin !== 0 || possibleMax !== 0 || coverage !== 0)) {
    fail(path, 'unmeasured raw, possibleMin, possibleMax, and coverage must all be zero');
  }
  if (measured && possibleMax <= possibleMin) {
    fail(`${path}.possibleMax`, 'measured dimension possibleMax must be greater than possibleMin');
  }
  if (raw < possibleMin || raw > possibleMax) {
    fail(`${path}.raw`, 'must remain inside the possible score range');
  }
  return {
    dimensionId: id(value.dimensionId, `${path}.dimensionId`),
    raw,
    possibleMin,
    possibleMax,
    coverage,
    measured,
  };
}

function parseNormalizedDimensionScore(input: unknown, path: string): NormalizedDimensionScoreV1 {
  const value = record(input, path);
  const normalized = boundedNumber(value.normalized, `${path}.normalized`, 0, 100);
  const coverage = boundedNumber(value.coverage, `${path}.coverage`, 0, 1);
  const measured = boolean(value.measured, `${path}.measured`);
  if (!measured && (normalized !== 50 || coverage !== 0)) {
    fail(path, 'unmeasured normalized score must equal 50 and coverage must be zero');
  }
  return {
    dimensionId: id(value.dimensionId, `${path}.dimensionId`),
    normalized,
    coverage,
    measured,
  };
}

function parseLocalDimensionScore(input: unknown, path: string): LocalDimensionScoreV1 {
  const raw = parseRawDimensionScore(input, path);
  const value = record(input, path);
  const normalized = boundedNumber(value.normalized, `${path}.normalized`, 0, 100);
  if (!raw.measured && normalized !== 50) {
    fail(path, 'unmeasured local normalized score must equal 50');
  }
  return {
    ...raw,
    normalized,
  };
}

function parseRawDimensionScores(input: unknown, path: string): RawDimensionScoresV1 {
  const value = record(input, path);
  const entries = array(value.entries, `${path}.entries`).map((entry, index) =>
    parseRawDimensionScore(entry, `${path}.entries[${index}]`),
  );
  if (entries.length === 0) fail(`${path}.entries`, 'must not be empty');
  ensureUniqueById(entries, `${path}.entries`);
  return {
    schemaVersion: literalOne(value.schemaVersion, `${path}.schemaVersion`),
    entries,
  };
}

function parseNormalizedDimensionScores(input: unknown, path: string): NormalizedDimensionScoresV1 {
  const value = record(input, path);
  const entries = array(value.entries, `${path}.entries`).map((entry, index) =>
    parseNormalizedDimensionScore(entry, `${path}.entries[${index}]`),
  );
  if (entries.length === 0) fail(`${path}.entries`, 'must not be empty');
  ensureUniqueById(entries, `${path}.entries`);
  return {
    schemaVersion: literalOne(value.schemaVersion, `${path}.schemaVersion`),
    entries,
  };
}

function parseLocalDimensionScores(input: unknown, path: string): LocalDimensionScoresV1 {
  const value = record(input, path);
  const entries = array(value.entries, `${path}.entries`).map((entry, index) =>
    parseLocalDimensionScore(entry, `${path}.entries[${index}]`),
  );
  ensureUniqueById(entries, `${path}.entries`);
  return {
    schemaVersion: literalOne(value.schemaVersion, `${path}.schemaVersion`),
    entries,
  };
}

function parseContribution(input: unknown, path: string): MatchDimensionContributionV1 {
  const value = record(input, path);
  return {
    dimensionId: id(value.dimensionId, `${path}.dimensionId`),
    scope: enumValue(value.scope, `${path}.scope`, ['global', 'local'] as const),
    userValue: boundedNumber(value.userValue, `${path}.userValue`, 0, 100),
    characterValue: boundedNumber(value.characterValue, `${path}.characterValue`, 0, 100),
    absoluteDifference: boundedNumber(
      value.absoluteDifference,
      `${path}.absoluteDifference`,
      0,
      100,
    ),
    weight: nonNegativeNumber(value.weight, `${path}.weight`),
    weightedContribution: nonNegativeNumber(
      value.weightedContribution,
      `${path}.weightedContribution`,
    ),
  };
}

function parseTopMatch(input: unknown, path: string): TopMatchV1 {
  const value = record(input, path);
  const participatingDimensions = stringArray(
    value.participatingDimensions,
    `${path}.participatingDimensions`,
    { allowEmpty: false },
  );
  const closestDimensions = stringArray(value.closestDimensions, `${path}.closestDimensions`, {
    allowEmpty: true,
    maximumLength: 3,
  });
  const largestGaps = stringArray(value.largestGaps, `${path}.largestGaps`, {
    allowEmpty: true,
    maximumLength: 3,
  });
  const participatingSet = new Set(participatingDimensions);
  if (![...closestDimensions, ...largestGaps].every((entry) => participatingSet.has(entry))) {
    fail(path, 'closestDimensions and largestGaps must participate in matching');
  }
  const dimensionContributions = array(
    value.dimensionContributions,
    `${path}.dimensionContributions`,
  ).map((entry, index) => parseContribution(entry, `${path}.dimensionContributions[${index}]`));
  if (
    dimensionContributions.length !== participatingDimensions.length ||
    dimensionContributions.some(
      (entry, index) => entry.dimensionId !== participatingDimensions[index],
    )
  ) {
    fail(path, 'dimensionContributions must align with participatingDimensions');
  }
  return {
    rank: nonNegativeInteger(value.rank, `${path}.rank`),
    characterId: id(value.characterId, `${path}.characterId`),
    distance: boundedNumber(value.distance, `${path}.distance`, 0, 100),
    similarity: boundedNumber(value.similarity, `${path}.similarity`, 0, 100),
    participatingDimensions,
    closestDimensions,
    largestGaps,
    dimensionContributions,
  };
}

function parseTopMatches(input: unknown, path: string): TopMatchesV1 {
  const value = record(input, path);
  const entries = array(value.entries, `${path}.entries`).map((entry, index) =>
    parseTopMatch(entry, `${path}.entries[${index}]`),
  );
  if (entries.length === 0) fail(`${path}.entries`, 'must not be empty');
  if (new Set(entries.map((entry) => entry.characterId)).size !== entries.length) {
    fail(`${path}.entries`, 'must not contain duplicate character IDs');
  }
  for (const [index, entry] of entries.entries()) {
    if (entry.rank !== index + 1) fail(`${path}.entries[${index}].rank`, 'must be consecutive');
    const previous = entries[index - 1];
    if (
      previous &&
      (previous.distance > entry.distance ||
        (previous.distance === entry.distance && previous.characterId > entry.characterId))
    ) {
      fail(`${path}.entries`, 'must preserve deterministic order');
    }
  }
  return {
    schemaVersion: literalOne(value.schemaVersion, `${path}.schemaVersion`),
    entries,
  };
}

function tupleStrings<const N extends number>(
  input: unknown,
  path: string,
  length: N,
): readonly string[] {
  const values = array(input, path).map((entry, index) =>
    nonEmptyString(entry, `${path}[${index}]`, MAX_LONG_TEXT_LENGTH),
  );
  if (values.length !== length) fail(path, `must contain exactly ${length} entries`);
  return values;
}

function parseResultContentSnapshot(input: unknown, path: string): ResultContentSnapshotV1 {
  const value = record(input, path);
  return {
    ...(value.experience == null
      ? {}
      : {
          experience: extension(
            resultExperienceSnapshotSchema,
            value.experience,
            `${path}.experience`,
          ),
        }),
    schemaVersion: literalOne(value.schemaVersion, `${path}.schemaVersion`),
    locale: nonEmptyString(value.locale, `${path}.locale`, 64),
    characterId: id(value.characterId, `${path}.characterId`),
    displayName: nonEmptyString(value.displayName, `${path}.displayName`),
    fourKeywords: tupleStrings(value.fourKeywords, `${path}.fourKeywords`, 4) as [
      string,
      string,
      string,
      string,
    ],
    oneLineResult: nonEmptyString(
      value.oneLineResult,
      `${path}.oneLineResult`,
      MAX_LONG_TEXT_LENGTH,
    ),
    threeReasons: tupleStrings(value.threeReasons, `${path}.threeReasons`, 3) as [
      string,
      string,
      string,
    ],
    ...(value.worldId === undefined ? {} : { worldId: id(value.worldId, `${path}.worldId`) }),
    ...(value.worldSlug === undefined
      ? {}
      : { worldSlug: id(value.worldSlug, `${path}.worldSlug`) }),
    ...(value.worldName === undefined
      ? {}
      : { worldName: nonEmptyString(value.worldName, `${path}.worldName`) }),
    ...(value.testId === undefined ? {} : { testId: id(value.testId, `${path}.testId`) }),
    ...(value.testSlug === undefined ? {} : { testSlug: id(value.testSlug, `${path}.testSlug`) }),
    ...(value.testName === undefined
      ? {}
      : { testName: nonEmptyString(value.testName, `${path}.testName`) }),
    ...(value.publicationId === undefined
      ? {}
      : { publicationId: nullableId(value.publicationId, `${path}.publicationId`) }),
    ...(value.publicationVersion === undefined
      ? {}
      : {
          publicationVersion: nonNegativeInteger(
            value.publicationVersion,
            `${path}.publicationVersion`,
          ),
        }),
    ...(value.characterTitle === undefined
      ? {}
      : { characterTitle: nonEmptyString(value.characterTitle, `${path}.characterTitle`) }),
    ...(value.shareLine === undefined
      ? {}
      : { shareLine: nonEmptyString(value.shareLine, `${path}.shareLine`) }),
    ...(value.portraitAsset === undefined
      ? {}
      : {
          portraitAsset:
            value.portraitAsset === null
              ? null
              : nonEmptyString(value.portraitAsset, `${path}.portraitAsset`, 2_048),
        }),
  };
}

function parseAnonymousIdentity(input: unknown): AnonymousIdentity {
  const value = record(input, 'AnonymousIdentity');
  const createdAt = instant(value.createdAt, 'AnonymousIdentity.createdAt');
  const lastSeenAt = instant(value.lastSeenAt, 'AnonymousIdentity.lastSeenAt');
  const expiresAt = instant(value.expiresAt, 'AnonymousIdentity.expiresAt');
  if (Date.parse(lastSeenAt) < Date.parse(createdAt)) {
    fail('AnonymousIdentity.lastSeenAt', 'must not precede createdAt');
  }
  if (Date.parse(expiresAt) <= Date.parse(createdAt)) {
    fail('AnonymousIdentity.expiresAt', 'must follow createdAt');
  }
  return {
    id: id(value.id, 'AnonymousIdentity.id'),
    status: enumValue(value.status, 'AnonymousIdentity.status', ANONYMOUS_IDENTITY_STATUSES),
    createdAt,
    lastSeenAt,
    expiresAt,
  };
}

function parseUser(input: unknown): User {
  const value = record(input, 'User');
  return {
    id: id(value.id, 'User.id'),
    status: enumValue(value.status, 'User.status', USER_STATUSES),
    createdAt: instant(value.createdAt, 'User.createdAt'),
  };
}

function parseAuthIdentity(input: unknown): AuthIdentity {
  const value = record(input, 'AuthIdentity');
  return {
    id: id(value.id, 'AuthIdentity.id'),
    userId: id(value.userId, 'AuthIdentity.userId'),
    provider: enumValue(value.provider, 'AuthIdentity.provider', AUTH_PROVIDERS),
    providerSubject: id(value.providerSubject, 'AuthIdentity.providerSubject'),
    verifiedAt: instant(value.verifiedAt, 'AuthIdentity.verifiedAt'),
    createdAt: instant(value.createdAt, 'AuthIdentity.createdAt'),
    disabledAt: nullableInstant(value.disabledAt, 'AuthIdentity.disabledAt'),
  };
}

function parseGuestSessionCredential(input: unknown): GuestSessionCredential {
  const value = record(input, 'GuestSessionCredential');
  const createdAt = instant(value.createdAt, 'GuestSessionCredential.createdAt');
  const lastUsedAt = instant(value.lastUsedAt, 'GuestSessionCredential.lastUsedAt');
  const expiresAt = instant(value.expiresAt, 'GuestSessionCredential.expiresAt');
  if (Date.parse(lastUsedAt) < Date.parse(createdAt)) {
    fail('GuestSessionCredential.lastUsedAt', 'must not precede createdAt');
  }
  if (Date.parse(expiresAt) <= Date.parse(createdAt)) {
    fail('GuestSessionCredential.expiresAt', 'must follow createdAt');
  }
  return {
    id: id(value.id, 'GuestSessionCredential.id'),
    anonymousIdentityId: id(
      value.anonymousIdentityId,
      'GuestSessionCredential.anonymousIdentityId',
    ),
    tokenHash: nonEmptyString(value.tokenHash, 'GuestSessionCredential.tokenHash'),
    tokenHashKeyVersion: nonEmptyString(
      value.tokenHashKeyVersion,
      'GuestSessionCredential.tokenHashKeyVersion',
    ),
    createdAt,
    lastUsedAt,
    expiresAt,
    revokedAt: nullableInstant(value.revokedAt, 'GuestSessionCredential.revokedAt'),
  };
}

function parseAuthSessionCredential(input: unknown): AuthSessionCredential {
  const value = record(input, 'AuthSessionCredential');
  const createdAt = instant(value.createdAt, 'AuthSessionCredential.createdAt');
  const expiresAt = instant(value.expiresAt, 'AuthSessionCredential.expiresAt');
  if (Date.parse(expiresAt) <= Date.parse(createdAt)) {
    fail('AuthSessionCredential.expiresAt', 'must follow createdAt');
  }
  return {
    id: id(value.id, 'AuthSessionCredential.id'),
    userId: id(value.userId, 'AuthSessionCredential.userId'),
    authIdentityId: id(value.authIdentityId, 'AuthSessionCredential.authIdentityId'),
    tokenHash: nonEmptyString(value.tokenHash, 'AuthSessionCredential.tokenHash'),
    tokenHashKeyVersion: nonEmptyString(
      value.tokenHashKeyVersion,
      'AuthSessionCredential.tokenHashKeyVersion',
    ),
    createdAt,
    expiresAt,
    revokedAt: nullableInstant(value.revokedAt, 'AuthSessionCredential.revokedAt'),
  };
}

function parseTestAttempt(input: unknown): TestAttempt {
  const value = record(input, 'TestAttempt');
  const candidate = {
    ...(value.genderPreference == null
      ? {}
      : {
          genderPreference: extension(
            genderPreferenceSchema,
            value.genderPreference,
            'TestAttempt.genderPreference',
          ),
        }),
    id: id(value.id, 'TestAttempt.id'),
    worldId: id(value.worldId, 'TestAttempt.worldId'),
    testId: id(value.testId, 'TestAttempt.testId'),
    testVersion: nonEmptyString(value.testVersion, 'TestAttempt.testVersion'),
    modelVersion: nonEmptyString(value.modelVersion, 'TestAttempt.modelVersion'),
    resultTemplateVersion: nonEmptyString(
      value.resultTemplateVersion,
      'TestAttempt.resultTemplateVersion',
    ),
    anonymousIdentityId: nullableId(value.anonymousIdentityId, 'TestAttempt.anonymousIdentityId'),
    userId: nullableId(value.userId, 'TestAttempt.userId'),
    originAnonymousIdentityId: nullableId(
      value.originAnonymousIdentityId,
      'TestAttempt.originAnonymousIdentityId',
    ),
    ownershipClaimId: nullableId(value.ownershipClaimId, 'TestAttempt.ownershipClaimId'),
    status: enumValue(value.status, 'TestAttempt.status', ATTEMPT_STATUSES),
    locale: nonEmptyString(value.locale, 'TestAttempt.locale', 64),
    startedAt: instant(value.startedAt, 'TestAttempt.startedAt'),
    completedAt: nullableInstant(value.completedAt, 'TestAttempt.completedAt'),
  } as TestAttempt;

  try {
    assertValidTestAttempt(candidate);
  } catch (error) {
    fail('TestAttempt', error instanceof Error ? error.message : 'violates ownership invariants');
  }
  return candidate;
}

function parseAnswer(input: unknown): Answer {
  const value = record(input, 'Answer');
  return {
    ...(value.response == null
      ? {}
      : { response: extension(typedResponseSchema, value.response, 'Answer.response') }),
    ...(value.presentationSnapshot == null
      ? {}
      : {
          presentationSnapshot: extension(
            questionPresentationSnapshotSchema,
            value.presentationSnapshot,
            'Answer.presentationSnapshot',
          ),
        }),
    id: id(value.id, 'Answer.id'),
    attemptId: id(value.attemptId, 'Answer.attemptId'),
    questionId: id(value.questionId, 'Answer.questionId'),
    optionId: id(value.optionId, 'Answer.optionId'),
    answeredAt: instant(value.answeredAt, 'Answer.answeredAt'),
  };
}

function parseIdentityClaim(input: unknown): IdentityClaim {
  const value = record(input, 'IdentityClaim');
  return {
    id: id(value.id, 'IdentityClaim.id'),
    anonymousIdentityId: id(value.anonymousIdentityId, 'IdentityClaim.anonymousIdentityId'),
    targetUserId: id(value.targetUserId, 'IdentityClaim.targetUserId'),
    idempotencyKey: nonEmptyString(value.idempotencyKey, 'IdentityClaim.idempotencyKey'),
    requestFingerprint: nonEmptyString(
      value.requestFingerprint,
      'IdentityClaim.requestFingerprint',
    ),
    claimedAttemptCount: nonNegativeInteger(
      value.claimedAttemptCount,
      'IdentityClaim.claimedAttemptCount',
    ),
    completedAt: instant(value.completedAt, 'IdentityClaim.completedAt'),
  };
}

function parseResultSnapshot(input: unknown): ResultSnapshot {
  const value = record(input, 'ResultSnapshot');
  const rawDimensionScores = parseRawDimensionScores(
    value.rawDimensionScores,
    'ResultSnapshot.rawDimensionScores',
  );
  const normalizedDimensionScores = parseNormalizedDimensionScores(
    value.normalizedDimensionScores,
    'ResultSnapshot.normalizedDimensionScores',
  );
  const rawIds = rawDimensionScores.entries.map((entry) => entry.dimensionId);
  const normalizedIds = normalizedDimensionScores.entries.map((entry) => entry.dimensionId);
  if (
    rawIds.length !== normalizedIds.length ||
    rawIds.some((entry, index) => entry !== normalizedIds[index])
  ) {
    fail(
      'ResultSnapshot.normalizedDimensionScores.entries',
      'must align with rawDimensionScores deterministic dimension order',
    );
  }
  const measuredMismatchIndex = rawDimensionScores.entries.findIndex(
    (entry, index) => entry.measured !== normalizedDimensionScores.entries[index].measured,
  );
  if (measuredMismatchIndex !== -1) {
    fail(
      `ResultSnapshot.normalizedDimensionScores.entries[${measuredMismatchIndex}].measured`,
      'measured must match rawDimensionScores',
    );
  }
  const coverageMismatchIndex = rawDimensionScores.entries.findIndex(
    (entry, index) => entry.coverage !== normalizedDimensionScores.entries[index].coverage,
  );
  if (coverageMismatchIndex !== -1) {
    fail(
      `ResultSnapshot.normalizedDimensionScores.entries[${coverageMismatchIndex}].coverage`,
      'coverage must match rawDimensionScores',
    );
  }
  const topMatches = parseTopMatches(value.topMatches, 'ResultSnapshot.topMatches');
  const resultContentSnapshot = parseResultContentSnapshot(
    value.resultContentSnapshot,
    'ResultSnapshot.resultContentSnapshot',
  );
  const finalCharacterId = id(value.finalCharacterId, 'ResultSnapshot.finalCharacterId');
  const matchScore = boundedNumber(value.matchScore, 'ResultSnapshot.matchScore', 0, 100);
  const experience = resultContentSnapshot.experience;
  const selectedMatch = topMatches.entries[experience ? experience.selectedRawRank - 1 : 0];
  if (
    experience &&
    (experience.rawTopMatches.length !== topMatches.entries.length ||
      experience.rawTopMatches.some(
        (entry, index) =>
          entry.characterId !== topMatches.entries[index]?.characterId ||
          entry.distance !== topMatches.entries[index]?.distance ||
          entry.similarity !== topMatches.entries[index]?.similarity,
      ) ||
      ((experience.preference === 'unrestricted' ||
        experience.worldExperience.genderPreferenceMode === 'notApplicable') &&
        experience.selectedRawRank !== 1))
  ) {
    fail('ResultSnapshot', 'preference must preserve the complete raw ranking and distances');
  }
  if (
    selectedMatch?.characterId !== finalCharacterId ||
    selectedMatch?.similarity !== matchScore ||
    resultContentSnapshot.characterId !== finalCharacterId
  ) {
    fail('ResultSnapshot', 'final result must match TOP 1 and the versioned result content');
  }
  return {
    schemaVersion: literalOne(value.schemaVersion, 'ResultSnapshot.schemaVersion'),
    id: id(value.id, 'ResultSnapshot.id'),
    attemptId: id(value.attemptId, 'ResultSnapshot.attemptId'),
    testVersion: nonEmptyString(value.testVersion, 'ResultSnapshot.testVersion'),
    modelVersion: nonEmptyString(value.modelVersion, 'ResultSnapshot.modelVersion'),
    resultTemplateVersion: nonEmptyString(
      value.resultTemplateVersion,
      'ResultSnapshot.resultTemplateVersion',
    ),
    answerSetDigest: nonEmptyString(value.answerSetDigest, 'ResultSnapshot.answerSetDigest'),
    rawDimensionScores,
    normalizedDimensionScores,
    localDimensionScores: parseLocalDimensionScores(
      value.localDimensionScores,
      'ResultSnapshot.localDimensionScores',
    ),
    topMatches,
    finalCharacterId,
    matchScore,
    resultContentSnapshot,
    supersedesResultSnapshotId: nullableId(
      value.supersedesResultSnapshotId,
      'ResultSnapshot.supersedesResultSnapshotId',
    ),
    createdAt: instant(value.createdAt, 'ResultSnapshot.createdAt'),
  };
}

export const anonymousIdentitySchema = defineRuntimeSchema(parseAnonymousIdentity);
export const userSchema = defineRuntimeSchema(parseUser);
export const authIdentitySchema = defineRuntimeSchema(parseAuthIdentity);
export const guestSessionCredentialSchema = defineRuntimeSchema(parseGuestSessionCredential);
export const authSessionCredentialSchema = defineRuntimeSchema(parseAuthSessionCredential);
export const testAttemptSchema = defineRuntimeSchema(parseTestAttempt);
export const answerSchema = defineRuntimeSchema(parseAnswer);
export const identityClaimSchema = defineRuntimeSchema(parseIdentityClaim);
export const rawDimensionScoresV1Schema = defineRuntimeSchema((input) =>
  parseRawDimensionScores(input, 'RawDimensionScoresV1'),
);
export const normalizedDimensionScoresV1Schema = defineRuntimeSchema((input) =>
  parseNormalizedDimensionScores(input, 'NormalizedDimensionScoresV1'),
);
export const localDimensionScoresV1Schema = defineRuntimeSchema((input) =>
  parseLocalDimensionScores(input, 'LocalDimensionScoresV1'),
);
export const topMatchesV1Schema = defineRuntimeSchema((input) =>
  parseTopMatches(input, 'TopMatchesV1'),
);
export const resultContentSnapshotV1Schema = defineRuntimeSchema((input) =>
  parseResultContentSnapshot(input, 'ResultContentSnapshotV1'),
);
export const resultSnapshotV1Schema = defineRuntimeSchema(parseResultSnapshot);
