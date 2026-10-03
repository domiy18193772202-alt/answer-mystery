import { z } from 'zod';
import { contentPackSchema } from './content-pack';
import {
  worldExperienceSchema,
  questionPresentationSchema,
  characterProfileSchema,
  assetSourceMetadataSchema,
} from './world-experience';

const id = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/);
const slug = z
  .string()
  .min(2)
  .max(64)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const stableKey = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/);
const shortText = z.string().max(256);
const requiredShortText = z.string().trim().min(1).max(256);
const longText = z.string().max(4_096);
const revision = z.number().int().nonnegative();
const sortOrder = z.number().int().min(0).max(100_000);
const assetReference = z.string().max(2_048).nullable();
const keywords = z.array(z.string().trim().min(1).max(64)).max(16);
const reason = z.string().trim().min(1).max(512);

const worldFields = {
  slug,
  name: requiredShortText,
  shortDescription: z.string().max(512),
  longDescription: longText,
  status: z.enum(['draft', 'active', 'offline']),
  themeKey: stableKey,
  coverAsset: assetReference,
  heroAsset: assetReference,
  sortOrder,
} as const;

const testEditableFields = {
  experience: worldExperienceSchema.nullable().optional(),
  slug,
  name: requiredShortText,
  subtitle: shortText,
  description: longText,
  testType: z.enum(['mainline', 'side', 'social', 'stage']),
  estimatedMinutes: z.number().int().min(1).max(180),
  coverAsset: assetReference,
  heroAsset: assetReference,
  locale: z
    .string()
    .min(2)
    .max(16)
    .regex(/^[a-z]{2}(?:-[A-Z]{2})?$/),
  algorithmVersion: z.literal('answer-mystery-weighted-rms-v1'),
} as const;

const createTestFields = { worldId: id, ...testEditableFields } as const;

const questionFields = {
  stableKey,
  sortOrder,
  type: z.enum([
    'single-choice',
    'binary',
    'slider',
    'image-choice',
    'ranking',
    'allocation',
    'multi-select',
  ]),
  presentation: questionPresentationSchema.nullable().optional(),
  prompt: requiredShortText,
  context: longText,
  helperText: z.string().max(512),
  required: z.boolean(),
  questionWeight: z.number().finite().min(0).max(100),
} as const;

const optionFields = {
  stableKey,
  sortOrder,
  label: requiredShortText,
  description: z.string().max(512),
  asset: assetReference,
} as const;

const characterEditableFields = {
  profile: characterProfileSchema.nullable().optional(),
  stableKey,
  name: requiredShortText,
  shortTitle: shortText,
  summary: longText,
  keywords,
  freeExplanation: longText,
  portraitAsset: assetReference,
  shareAsset: assetReference,
  status: z.enum(['draft', 'active', 'offline']),
} as const;

const createCharacterFields = { worldId: id, ...characterEditableFields } as const;

const vector = z
  .object({ dimensionId: stableKey, value: z.number().finite().min(0).max(100) })
  .strict();

export const studioCommandSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('importThreeKingdoms') }).strict(),
  z.object({ action: z.literal('validateContentPack'), pack: contentPackSchema }).strict(),
  z.object({ action: z.literal('dryRunContentPack'), pack: contentPackSchema }).strict(),
  z.object({ action: z.literal('importContentPack'), pack: contentPackSchema }).strict(),
  z
    .object({
      action: z.literal('exportContentPack'),
      testId: id,
      value: z
        .object({
          packId: id,
          packRevision: z.number().int().positive().max(1_000_000),
          source: requiredShortText,
          rights: requiredShortText,
          authoringNote: z.string().max(2_048),
        })
        .strict(),
    })
    .strict(),
  z.object({ action: z.literal('createWorld'), value: z.object(worldFields).strict() }).strict(),
  z
    .object({
      action: z.literal('updateWorld'),
      id,
      expectedRevision: revision,
      value: z.object(worldFields).strict(),
    })
    .strict(),
  z
    .object({
      action: z.literal('createTest'),
      value: z.object(createTestFields).strict(),
    })
    .strict(),
  z
    .object({
      action: z.literal('updateTest'),
      id,
      expectedRevision: revision,
      value: z.object(testEditableFields).strict(),
    })
    .strict(),
  z
    .object({
      action: z.literal('duplicateTest'),
      id,
      expectedRevision: revision,
      newSlug: slug,
      newName: requiredShortText,
    })
    .strict(),
  z
    .object({
      action: z.literal('createQuestion'),
      testId: id,
      value: z.object(questionFields).strict(),
    })
    .strict(),
  z
    .object({
      action: z.literal('updateQuestion'),
      id,
      expectedRevision: revision,
      value: z.object(questionFields).strict(),
    })
    .strict(),
  z
    .object({
      action: z.literal('duplicateQuestion'),
      id,
      expectedRevision: revision,
    })
    .strict(),
  z
    .object({ action: z.literal('deleteQuestion'), id, expectedRevision: revision, reason })
    .strict(),
  z
    .object({
      action: z.literal('reorderQuestions'),
      testId: id,
      orderedQuestionIds: z.array(id).min(1).max(256),
    })
    .strict(),
  z
    .object({
      action: z.literal('createOption'),
      questionId: id,
      value: z.object(optionFields).strict(),
    })
    .strict(),
  z
    .object({
      action: z.literal('updateOption'),
      id,
      expectedRevision: revision,
      value: z.object(optionFields).strict(),
    })
    .strict(),
  z.object({ action: z.literal('deleteOption'), id, expectedRevision: revision, reason }).strict(),
  z
    .object({
      action: z.literal('replaceOptionWeights'),
      optionId: id,
      expectedRevision: revision,
      weights: z
        .array(
          z
            .object({ dimensionId: stableKey, weight: z.number().finite().min(-100).max(100) })
            .strict(),
        )
        .max(32),
    })
    .strict(),
  z
    .object({
      action: z.literal('createLocalDimension'),
      testId: id,
      value: z
        .object({
          stableKey,
          label: requiredShortText,
          lowLabel: requiredShortText,
          highLabel: requiredShortText,
          modelWeight: z.number().finite().min(0).max(100),
          sortOrder,
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      action: z.literal('createCharacter'),
      testId: id,
      value: z.object(createCharacterFields).strict(),
    })
    .strict(),
  z
    .object({
      action: z.literal('updateCharacter'),
      id,
      expectedRevision: revision,
      value: z.object(characterEditableFields).strict(),
    })
    .strict(),
  z
    .object({
      action: z.literal('replaceCharacterVectors'),
      characterId: id,
      testId: id,
      expectedRevision: revision,
      globalVectors: z.array(vector).length(8),
      localVectors: z.array(vector).max(32),
    })
    .strict(),
  z
    .object({
      action: z.literal('upsertResultTemplate'),
      characterId: id,
      locale: z.string().min(2).max(16),
      expectedRevision: revision,
      value: z
        .object({
          headline: requiredShortText,
          tagline: shortText,
          keywords,
          whyLines: z.array(z.string().trim().min(1).max(512)).min(1).max(8),
          freeSummary: longText,
          deepReportPreview: longText,
          shareLine: z.string().max(512),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      action: z.literal('upsertCommercialConfig'),
      testId: id,
      expectedRevision: revision,
      value: z
        .object({
          freeResultEnabled: z.boolean(),
          deepReportEnabled: z.boolean(),
          displayPrice: z.number().int().min(0).max(100_000_000),
          currency: z.literal('CNY'),
          paywallTitle: requiredShortText,
          paywallDescription: longText,
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      action: z.literal('createAsset'),
      value: z
        .object({
          sourceMetadata: assetSourceMetadataSchema.nullable().optional(),
          stableKey,
          kind: z.enum(['image', 'video', 'audio', 'document']),
          url: z.string().trim().min(1).max(2_048),
          alt: z.string().max(512),
          width: z.number().int().positive().max(100_000).nullable(),
          height: z.number().int().positive().max(100_000).nullable(),
          usage: z.string().max(512),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      action: z.literal('simulate'),
      testId: id,
      sampleCount: z.union([z.literal(100), z.literal(1_000), z.literal(10_000)]),
      seed: z.number().int().min(0).max(0xffff_ffff),
      strategy: z.enum(['random_uniform', 'structured_profiles']),
    })
    .strict(),
  z.object({ action: z.literal('validateTest'), testId: id }).strict(),
  z
    .object({
      action: z.literal('publishTest'),
      testId: id,
      expectedRevision: revision,
      idempotencyKey: z
        .string()
        .min(8)
        .max(128)
        .regex(/^[A-Za-z0-9._:-]+$/),
      notes: z.string().trim().min(1, '请填写发布理由').max(1_024),
      status: z.enum(['internal', 'published']),
    })
    .strict(),
  z
    .object({
      action: z.literal('offlineTest'),
      testId: id,
      expectedRevision: revision,
      reason,
    })
    .strict(),
]);

export type StudioCommandInput = z.infer<typeof studioCommandSchema>;

export const studioMockLoginSchema = z.object({}).strict();

export const studioAuditQuerySchema = z
  .object({
    before: z.string().datetime().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();
