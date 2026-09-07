import { z } from 'zod';
import { CLIENT_ANALYTICS_EVENTS, PRODUCT_TYPES } from '@answer-mystery/domain/growth';
import { resultExperienceSnapshotSchema } from './world-experience';

const id = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9._:-]+$/);
const requestId = z
  .string()
  .min(16)
  .max(128)
  .regex(/^[A-Za-z0-9._:-]+$/);
const cents = z.number().int().min(0).max(2_147_483_647);
const instant = z.iso.datetime();
export const shareCodeSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const shareCreateSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('WORLD'), worldSlug: id, requestId }).strict(),
  z.object({ kind: z.literal('RESULT'), attemptId: id, requestId }).strict(),
  z.object({ kind: z.literal('IDENTITY'), attemptId: id, requestId }).strict(),
  z.object({ kind: z.literal('PRODUCT'), requestId }).strict(),
  z.object({ kind: z.literal('PROFILE'), requestId }).strict(),
]);
export type ShareCreateInput = z.infer<typeof shareCreateSchema>;
export const clientAnalyticsSchema = z
  .object({ name: z.enum(CLIENT_ANALYTICS_EVENTS), requestId, worldSlug: id.optional() })
  .strict();
export const orderCreateSchema = z
  .object({ productId: id, offerId: id.optional(), requestId })
  .strict();
export const redeemSchema = z.object({ productId: id, requestId }).strict();
export const entitlementSpecSchema = z
  .object({
    type: z.enum(['TEST_ACCESS', 'REPORT_ACCESS', 'MEMBERSHIP', 'BUNDLE_ACCESS']),
    resourceId: id,
    durationDays: z.number().int().min(1).max(3660).nullable(),
  })
  .strict();
export const productValueSchema = z
  .object({
    id,
    type: z.enum(PRODUCT_TYPES),
    title: z.string().min(1).max(120),
    description: z.string().min(1).max(1000),
    priceCents: cents,
    currency: z.literal('CNY'),
    status: z.enum(['DRAFT', 'ACTIVE', 'RETIRED']),
    entitlements: z.array(entitlementSpecSchema).min(1).max(20),
    availability: z.enum(['FREE', 'PAID', 'MEMBERSHIP', 'ENERGY', 'CAMPAIGN']),
    energyCost: z.number().int().positive().max(2_147_483_647).nullable(),
    membershipIncluded: z.boolean(),
    localTestOnly: z.boolean(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.availability === 'FREE' && value.priceCents !== 0)
      ctx.addIssue({ code: 'custom', message: 'Free products must have a zero price' });
    if (value.availability === 'ENERGY' && value.energyCost === null)
      ctx.addIssue({ code: 'custom', message: 'Energy products require an energy cost' });
    const resources = value.entitlements.map((entry) => `${entry.type}:${entry.resourceId}`);
    if (new Set(resources).size !== resources.length)
      ctx.addIssue({ code: 'custom', message: 'Duplicate entitlement' });
    if (
      value.type === 'MEMBERSHIP' &&
      value.entitlements.some((entry) => entry.type !== 'MEMBERSHIP' || entry.durationDays === null)
    )
      ctx.addIssue({ code: 'custom', message: 'Membership requires a finite duration' });
  });
export const offerValueSchema = z
  .object({
    id,
    productId: id,
    title: z.string().min(1).max(120),
    priceCents: cents,
    active: z.boolean(),
    startsAt: instant,
    expiresAt: instant.nullable(),
  })
  .strict()
  .refine((v) => v.expiresAt === null || v.expiresAt > v.startsAt, 'Invalid offer interval');
export const rewardRuleValueSchema = z
  .object({
    id,
    title: z.string().min(1).max(120),
    event: z.enum([
      'REFERRAL_QUALIFIED',
      'IDENTITY_BOUND',
      'PURCHASE',
      'CAMPAIGN',
      'OFFICIAL_GIFT',
    ]),
    amount: z.number().int().positive().max(1000000),
    active: z.boolean(),
    startsAt: instant,
    expiresAt: instant.nullable(),
    perInviterLimit: z.number().int().positive().max(1000000),
  })
  .strict()
  .refine((v) => v.expiresAt === null || v.expiresAt > v.startsAt, 'Invalid reward interval');
const operationFields = {
  expectedRevision: z.number().int().min(0),
  confirmed: z.literal(true),
  reason: z.string().min(5).max(300),
};
export const operationsCommandSchema = z.discriminatedUnion('action', [
  z
    .object({ action: z.literal('saveProduct'), value: productValueSchema, ...operationFields })
    .strict(),
  z
    .object({ action: z.literal('saveOffer'), value: offerValueSchema, ...operationFields })
    .strict(),
  z
    .object({
      action: z.literal('saveRewardRule'),
      value: rewardRuleValueSchema,
      ...operationFields,
    })
    .strict(),
]);
export type OperationsCommand = z.infer<typeof operationsCommandSchema>;
const publicShareBase = {
  brand: z.literal('答案秘境'),
  worldName: z.string().max(200).nullable(),
  worldSlug: id.nullable(),
  testSlug: id.nullable(),
  identityName: z.string().max(200).nullable(),
  description: z.string().max(1000),
  image: z.string().max(2000).nullable(),
};
export const publicShareSnapshotSchema = z.discriminatedUnion('kind', [
  z
    .object({
      ...publicShareBase,
      schemaVersion: z.literal(1),
      kind: z.enum(['WORLD', 'RESULT', 'IDENTITY', 'PRODUCT']),
      cta: z.enum(['看看你在这个世界是谁', '在不同世界里，发现不同侧面的自己']),
    })
    .strict(),
  z
    .object({
      ...publicShareBase,
      schemaVersion: z.literal(2),
      kind: z.literal('PROFILE'),
      cta: z.literal('看看不同世界如何拼出此刻的我'),
      profileSummary: z
        .object({
          dimensions: z
            .array(z.object({ dimensionId: id, value: z.number().min(0).max(100) }).strict())
            .max(8),
          exploredWorldCount: z.number().int().min(0).max(1000),
          completedTestFamilyCount: z.number().int().min(0).max(10000),
          maturity: z.enum(['LOW_OBSERVATION', 'GROWING', 'MULTI_WORLD', 'ESTABLISHED']),
          identities: z
            .array(
              z
                .object({ displayName: z.string().max(200), worldName: z.string().max(200) })
                .strict(),
            )
            .max(3),
        })
        .strict(),
    })
    .strict(),
]);

const profileConfidenceSchema = z.enum([
  'LOW_OBSERVATION',
  'GROWING',
  'MULTI_WORLD',
  'ESTABLISHED',
]);
const profileChangeSchema = z.enum(['NO_MATERIAL_CHANGE', 'SMALL_CHANGE', 'NOTABLE_CHANGE']);
const checkpointReasonSchema = z.enum([
  'RESULT_COMPLETED',
  'CLAIM_RECONCILIATION',
  'LEGACY_BASELINE',
  'RECONCILIATION',
]);
const boundedCount = z.number().int().min(0).max(1_000_000);
const boundedProfileValue = z.number().min(0).max(100);
const profileIdentitySchema = z
  .object({
    attemptId: id,
    characterId: id,
    displayName: z.string().min(1).max(200),
    worldId: id,
    worldSlug: id.nullable(),
    worldName: z.string().min(1).max(200),
    testSlug: id.nullable(),
    completedAt: instant,
    oneLineResult: z.string().min(1).max(4096),
    portraitAsset: z.string().max(2000).nullable(),
  })
  .strict();
const profileDimensionChangeSchema = z
  .object({
    dimensionId: id,
    before: boundedProfileValue,
    after: boundedProfileValue,
    delta: z.number().min(-100).max(100),
    classification: profileChangeSchema,
  })
  .strict();
const profileDimensionV2Schema = z
  .object({
    dimensionId: id,
    value: boundedProfileValue.nullable(),
    observationCount: boundedCount,
    recentDelta: z.number().min(-100).max(100).nullable(),
    contributingWorldCount: boundedCount,
    contributingTestFamilyCount: boundedCount,
    canonicalResultCount: boundedCount,
    coverageLevel: profileConfidenceSchema,
    crossWorldConsistency: z.enum(['EVIDENCE_LOW', 'CONSISTENT', 'MIXED', 'CONTEXT_VARIATION']),
    crossWorldConsistencyScore: boundedProfileValue.nullable(),
    longitudinalStability: z.enum(['EVIDENCE_LOW', 'STABLE', 'CHANGING', 'VARIABLE']),
    longitudinalStabilityScore: boundedProfileValue.nullable(),
  })
  .strict();
const profileRecommendationSchema = z
  .object({
    worldId: id,
    worldSlug: id,
    worldName: z.string().min(1).max(200),
    testFamilyId: id,
    testSlug: id,
    reason: z.enum([
      'UNEXPLORED_WORLD',
      'COVERAGE_GAIN',
      'RETAKE_FOR_CHANGE',
      'ALL_WORLDS_EXPLORED',
    ]),
  })
  .strict();

export const stageProfileV2Schema = z
  .object({
    profileId: id,
    ownerId: id,
    ownerKind: z.enum(['user', 'anonymous']),
    profileVersion: z.literal('STAGE_PROFILE_V2'),
    checkpointReason: checkpointReasonSchema,
    triggerResultId: id.nullable(),
    previousProfileId: id.nullable(),
    legacyBaseline: z.boolean(),
    generatedAt: instant,
    sourceFingerprint: z
      .string()
      .length(64)
      .regex(/^[a-f0-9]+$/),
    sourceResultIds: z.array(id).max(10_000),
    canonicalResultIds: z.array(id).max(10_000),
    completedTestCount: boundedCount,
    completedTestFamilyCount: boundedCount,
    exploredWorldCount: boundedCount,
    globalDimensions: z.array(profileDimensionV2Schema).length(8),
    dimensionObservationCount: boundedCount,
    recentIdentities: z.array(profileIdentitySchema).max(12),
    worldDistribution: z
      .array(
        z
          .object({
            worldId: id,
            worldName: z.string().min(1).max(200),
            worldSlug: id.nullable(),
            count: z.number().int().positive().max(1_000_000),
          })
          .strict(),
      )
      .max(1000),
    profileConfidence: profileConfidenceSchema,
    trendAvailability: z.enum(['AVAILABLE', 'TREND_NOT_ENOUGH_DATA']),
    overallChange: profileChangeSchema,
    dimensionChanges: z.array(profileDimensionChangeSchema).max(8),
    stableDimensionIds: z.array(id).max(8),
    contextVariationDimensionIds: z.array(id).max(8),
    recommendation: profileRecommendationSchema.nullable(),
  })
  .strict();

export const stageProfileResponseSchema = z
  .object({ profile: stageProfileV2Schema.nullable(), authenticated: z.boolean() })
  .strict();
export type StageProfileResponse = z.infer<typeof stageProfileResponseSchema>;

const retakeDimensionDeltaSchema = z
  .object({
    dimensionId: id,
    scope: z.enum(['global', 'local']),
    before: boundedProfileValue,
    after: boundedProfileValue,
    delta: z.number().min(-100).max(100),
    classification: profileChangeSchema,
  })
  .strict();
const retakeComparisonSchema = z
  .object({
    testFamilyId: id,
    worldId: id,
    currentAttemptId: id,
    previousAttemptId: id,
    currentCompletedAt: instant,
    previousCompletedAt: instant,
    currentTestVersion: id,
    previousTestVersion: id,
    currentCharacter: z.object({ id, displayName: z.string().min(1).max(200) }).strict(),
    previousCharacter: z.object({ id, displayName: z.string().min(1).max(200) }).strict(),
    dimensionDeltas: z.array(retakeDimensionDeltaSchema).max(1000),
  })
  .strict();

export const resultProfileEvolutionSchema = z
  .object({
    attemptId: id,
    checkpointProfileId: id.nullable(),
    checkpointReason: checkpointReasonSchema.nullable(),
    firstObservationForTestFamily: z.boolean(),
    retake: retakeComparisonSchema.nullable(),
    longTermChange: profileChangeSchema.nullable(),
    longTermDimensionChanges: z.array(profileDimensionChangeSchema).max(8),
  })
  .strict();
export type ResultProfileEvolutionResponse = z.infer<typeof resultProfileEvolutionSchema>;

const timelineEventSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.enum(['TEST_COMPLETED', 'RETAKE']),
      id: z.string().min(1).max(256),
      occurredAt: instant,
      attemptId: id,
      testFamilyId: id,
      testVersion: id,
      worldId: id,
      worldName: z.string().min(1).max(200),
      worldSlug: id.nullable(),
      testSlug: id.nullable(),
      identityName: z.string().min(1).max(200),
      resultPath: z.string().min(1).max(512).startsWith('/my-mystery/results/'),
      profileChange: profileChangeSchema.nullable(),
    })
    .strict(),
  z
    .object({
      type: z.literal('PROFILE_CHECKPOINT'),
      id: z.string().min(1).max(256),
      occurredAt: instant,
      profileId: id,
      reason: checkpointReasonSchema,
      overallChange: profileChangeSchema,
      legacyBaseline: z.boolean(),
    })
    .strict(),
  z
    .object({
      type: z.literal('CLAIM_CONTINUITY'),
      id: z.string().min(1).max(256),
      occurredAt: instant,
      claimedAttemptCount: boundedCount,
    })
    .strict(),
]);

export const profileTimelinePageSchema = z
  .object({
    events: z.array(timelineEventSchema).max(50),
    nextCursor: z
      .string()
      .min(8)
      .max(1024)
      .regex(/^[A-Za-z0-9_-]+$/)
      .nullable(),
  })
  .strict();
export type ProfileTimelinePageResponse = z.infer<typeof profileTimelinePageSchema>;
export const profileTimelineQuerySchema = z
  .object({
    cursor: z
      .string()
      .min(8)
      .max(1024)
      .regex(/^[A-Za-z0-9_-]+$/)
      .optional(),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict();

const attemptResultViewSchema = z
  .object({
    characterId: id,
    displayName: z.string().min(1).max(4096),
    similarity: boundedProfileValue,
    displaySimilarity: boundedProfileValue,
    fourKeywords: z.tuple([
      z.string().min(1).max(4096),
      z.string().min(1).max(4096),
      z.string().min(1).max(4096),
      z.string().min(1).max(4096),
    ]),
    oneLineResult: z.string().min(1).max(4096),
    threeReasons: z.tuple([
      z.string().min(1).max(4096),
      z.string().min(1).max(4096),
      z.string().min(1).max(4096),
    ]),
    characterTitle: z.string().min(1).max(4096).optional(),
    shareLine: z.string().min(1).max(4096).optional(),
    portraitAsset: z.string().min(1).max(4096).nullable().optional(),
    experience: resultExperienceSnapshotSchema.optional(),
  })
  .strict();

export const historicalResultViewSchema = z
  .object({
    attemptId: id,
    worldId: id,
    worldSlug: id,
    worldName: z.string().min(1).max(4096),
    testId: id,
    testSlug: id,
    testName: z.string().min(1).max(4096),
    testVersion: id,
    modelVersion: id,
    resultTemplateVersion: id,
    publicationId: id.nullable(),
    completedAt: instant,
    saved: z.boolean(),
    claimedFromGuest: z.boolean(),
    result: attemptResultViewSchema,
  })
  .strict();
export type HistoricalResultView = z.infer<typeof historicalResultViewSchema>;
