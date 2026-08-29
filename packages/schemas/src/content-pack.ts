import { ANSWER_MYSTERY_GLOBAL_DIMENSION_IDS } from '@answer-mystery/domain/three-kingdoms';
import { z } from 'zod';
import { PLAYABLE_QUESTION_TYPES } from '@answer-mystery/domain';
import {
  worldExperienceSchema,
  questionPresentationSchema,
  characterProfileSchema,
  assetSourceMetadataSchema,
} from './world-experience';

const portableId = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .regex(/^[a-z][A-Za-z0-9]*(?:[.:_-][A-Za-z0-9]+)*$/);
const slug = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const shortText = z.string().trim().min(1).max(256);
const mediumText = z.string().trim().min(1).max(1_024);
const longText = z.string().trim().min(1).max(4_096);
const optionalText = z.string().max(1_024);
const sortOrder = z.number().int().min(0).max(100_000);
const boundedWeight = z.number().finite().min(-100).max(100);
const vectorValue = z.number().finite().min(0).max(100);
const globalDimensionId = z.enum(ANSWER_MYSTERY_GLOBAL_DIMENSION_IDS);
const dimensionId = z.union([globalDimensionId, portableId]);

export const contentPackAssetSchema = z
  .object({
    sourceMetadata: assetSourceMetadataSchema.optional(),
    id: portableId,
    stableKey: portableId,
    kind: z.enum(['image', 'video', 'audio', 'document']),
    url: z.string().trim().min(1).max(2_048),
    alt: z.string().max(512),
    width: z.number().int().positive().max(100_000).nullable(),
    height: z.number().int().positive().max(100_000).nullable(),
    usage: z.string().max(512),
    provenance: z
      .object({
        source: shortText,
        rights: shortText,
        note: z.string().max(1_024),
      })
      .strict(),
  })
  .strict();

const worldSchema = z
  .object({
    id: portableId,
    slug,
    name: shortText,
    shortDescription: z.string().trim().min(1).max(512),
    longDescription: longText,
    status: z.enum(['draft', 'active', 'offline']),
    themeKey: portableId,
    coverAsset: portableId.nullable(),
    heroAsset: portableId.nullable(),
    sortOrder,
  })
  .strict();

const testSchema = z
  .object({
    experience: worldExperienceSchema.optional(),
    id: portableId,
    worldId: portableId,
    slug,
    name: shortText,
    subtitle: shortText,
    description: longText,
    testType: z.enum(['mainline', 'side', 'social', 'stage']),
    status: z.literal('draft'),
    estimatedMinutes: z.number().int().min(1).max(180),
    coverAsset: portableId.nullable(),
    heroAsset: portableId.nullable(),
    locale: z.string().min(2).max(16),
    algorithmVersion: z.literal('answer-mystery-weighted-rms-v1'),
  })
  .strict();

const globalDimensionSchema = z
  .object({
    id: globalDimensionId,
    label: shortText,
    lowLabel: shortText,
    highLabel: shortText,
    sortOrder,
    readOnly: z.literal(true),
  })
  .strict();

const localDimensionSchema = z
  .object({
    id: portableId,
    testId: portableId,
    stableKey: portableId,
    label: shortText,
    lowLabel: shortText,
    highLabel: shortText,
    modelWeight: z.number().finite().min(0).max(100),
    sortOrder,
  })
  .strict();

const dimensionWeightSchema = z
  .object({
    dimensionId,
    weight: z.number().finite().min(0).max(100),
  })
  .strict();

const optionSchema = z
  .object({
    id: portableId,
    questionId: portableId,
    stableKey: portableId,
    sortOrder,
    label: shortText,
    description: z.string().max(512),
    asset: portableId.nullable(),
    weights: z
      .array(z.object({ optionId: portableId, dimensionId, weight: boundedWeight }).strict())
      .min(1)
      .max(24),
  })
  .strict();

const questionSchema = z
  .object({
    id: portableId,
    testId: portableId,
    stableKey: portableId,
    sortOrder,
    type: z.enum(PLAYABLE_QUESTION_TYPES),
    presentation: questionPresentationSchema.optional(),
    prompt: mediumText,
    context: optionalText,
    helperText: z.string().max(512),
    required: z.boolean(),
    questionWeight: z.number().finite().min(0.01).max(100),
    options: z.array(optionSchema).min(2).max(8),
  })
  .strict();

const resultTemplateSchema = z
  .object({
    id: portableId,
    characterId: portableId,
    locale: z.string().min(2).max(16),
    headline: shortText,
    tagline: mediumText,
    keywords: z.array(shortText).length(4),
    whyLines: z.array(mediumText).length(3),
    freeSummary: longText,
    deepReportPreview: longText,
    shareLine: mediumText,
  })
  .strict();

const characterSchema = z
  .object({
    profile: characterProfileSchema.optional(),
    id: portableId,
    worldId: portableId,
    testId: portableId,
    stableKey: portableId,
    name: shortText,
    shortTitle: shortText,
    summary: mediumText,
    keywords: z.array(shortText).length(4),
    freeExplanation: longText,
    portraitAsset: portableId.nullable(),
    shareAsset: portableId.nullable(),
    status: z.enum(['draft', 'active', 'offline']),
    sortOrder,
    globalVector: z.record(globalDimensionId, vectorValue),
    localVector: z.record(portableId, vectorValue),
    resultTemplate: resultTemplateSchema,
  })
  .strict();

const commercialSchema = z
  .object({
    freeResultEnabled: z.boolean(),
    deepReportEnabled: z.boolean(),
    displayPrice: z.number().int().min(0).max(100_000_000),
    currency: z.literal('CNY'),
    paywallTitle: shortText,
    paywallDescription: mediumText,
  })
  .strict();

export const contentPackSchema = z
  .object({
    packSchemaVersion: z.union([z.literal(1), z.literal(2)]),
    reuseWorldRevision: z.number().int().positive().optional(),
    packId: portableId,
    packRevision: z.number().int().positive().max(1_000_000),
    contentHash: z.string().regex(/^sha256:[a-f0-9]{64}$/),
    provenance: z
      .object({
        source: shortText,
        createdAt: z.string().datetime(),
        rights: shortText,
        authoringNote: z.string().max(2_048),
      })
      .strict(),
    assetProvenance: z
      .object({
        strategy: shortText,
        references: z.array(portableId).max(128),
      })
      .strict(),
    world: worldSchema,
    test: testSchema,
    globalDimensions: z.array(globalDimensionSchema).length(8),
    localDimensions: z.array(localDimensionSchema).max(32),
    dimensionWeights: z.array(dimensionWeightSchema).min(8).max(40),
    questions: z.array(questionSchema).min(1).max(256),
    characters: z.array(characterSchema).min(2).max(64),
    commercial: commercialSchema,
    assets: z.array(contentPackAssetSchema).max(128),
  })
  .strict();

export type ContentPack = z.infer<typeof contentPackSchema>;
