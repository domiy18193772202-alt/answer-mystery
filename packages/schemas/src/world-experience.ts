import { z } from 'zod';
import { GENDER_PREFERENCES, PLAYABLE_QUESTION_TYPES } from '@answer-mystery/domain';

const key = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/);
const text = z.string().trim().min(1).max(1024);
const detail = z.string().trim().min(1).max(4096);
const strings = z.array(text).max(32);
const state = z.record(key, z.number().finite().min(-1000000).max(1000000));
const color = z.string().regex(/^#[a-fA-F0-9]{6}$/);
const publicSourceUrl = z
  .url()
  .max(2048)
  .refine((value) => {
    const url = new URL(value);
    return (
      ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      ![...url.searchParams.keys()].some((key) =>
        /token|secret|password|credential|signature|api.?key|authorization|session/i.test(key),
      )
    );
  }, '来源必须是没有凭据的公开 HTTP(S) 页面。');
export const genderPreferenceSchema = z.enum(GENDER_PREFERENCES);
export const revealThemeSchema = z
  .object({
    version: z.literal(1),
    id: key,
    motif: z.enum(['scroll', 'atlas', 'pilgrimage', 'tactical', 'signal', 'oracle']),
    opening: text,
    phases: z.array(text).length(6),
    durationMs: z.number().int().min(800).max(7000),
    accent: color,
    secondary: color,
    background: color,
  })
  .strict();
export const worldExperienceSchema = z
  .object({
    schemaVersion: z.literal(1),
    worldId: key,
    thesis: detail,
    acts: z
      .array(
        z
          .object({
            id: key,
            title: text,
            introduction: detail,
            startQuestion: z.number().int().positive(),
            endQuestion: z.number().int().positive(),
          })
          .strict(),
      )
      .length(3),
    questionCount: z.number().int().min(3).max(256),
    questionTypeMix: z.partialRecord(
      z.enum(PLAYABLE_QUESTION_TYPES),
      z.number().int().nonnegative(),
    ),
    localDimensions: z.array(key).min(1).max(32),
    scenarioGrammar: strings.min(3),
    shareCardLanguage: text,
    genderPreferenceMode: z.enum(['enabled', 'notApplicable']),
    minPreferredGenderCandidates: z.number().int().min(6).max(64),
    initialBranchState: state,
    reveal: revealThemeSchema,
    contentVersion: key,
    predecessorTestId: key.optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.acts[0].startQuestion !== 1 ||
      value.acts[2].endQuestion !== value.questionCount ||
      value.acts.some(
        (act, index) =>
          act.endQuestion < act.startQuestion ||
          (index > 0 && act.startQuestion !== value.acts[index - 1].endQuestion + 1),
      ) ||
      new Set(value.acts.map((act) => act.id)).size !== 3
    ) {
      context.addIssue({
        code: 'custom',
        path: ['acts'],
        message: '三幕必须连续覆盖完整题目序列。',
      });
    }
    if (Object.values(value.questionTypeMix).reduce((sum, n) => sum + n, 0) !== value.questionCount)
      context.addIssue({
        code: 'custom',
        path: ['questionTypeMix'],
        message: '题型数量之和必须等于题量。',
      });
  });
export const questionPresentationSchema = z
  .object({
    version: z.literal(1),
    actId: key,
    sceneKind: text,
    decisionStructure: text,
    slider: z
      .object({
        min: z.number().finite(),
        max: z.number().finite(),
        step: z.number().positive(),
        lowLabel: text,
        highLabel: text,
      })
      .strict()
      .refine((v) => v.max > v.min && v.max - v.min <= 100000 && v.step <= v.max - v.min)
      .optional(),
    ranking: z
      .object({ multipliers: z.array(z.number().finite().min(0).max(100)).min(2).max(8) })
      .strict()
      .refine((v) => new Set(v.multipliers).size > 1 && v.multipliers.some((n) => n > 0))
      .optional(),
    allocation: z
      .object({
        total: z.number().int().positive().max(10000),
        step: z.number().int().positive(),
        unit: text,
      })
      .strict()
      .refine((v) => v.total % v.step === 0)
      .optional(),
    branch: z
      .object({
        effects: z.array(z.object({ optionId: key, delta: state }).strict()).max(8),
        variants: z
          .array(
            z
              .object({
                id: key,
                when: z
                  .array(
                    z
                      .object({
                        key,
                        operator: z.enum(['gte', 'lte', 'eq']),
                        value: z.number().finite(),
                      })
                      .strict(),
                  )
                  .min(1)
                  .max(8),
                prompt: text,
                context: detail,
              })
              .strict(),
          )
          .max(8),
      })
      .strict()
      .optional(),
  })
  .strict();
export const typedResponseSchema = z.discriminatedUnion('type', [
  z.object({ type: z.enum(['single-choice', 'binary', 'image-choice']), optionId: key }).strict(),
  z
    .object({ type: z.literal('slider'), value: z.number().finite().min(-100000).max(100000) })
    .strict(),
  z.object({ type: z.literal('ranking'), optionIds: z.array(key).min(2).max(8) }).strict(),
  z
    .object({
      type: z.literal('allocation'),
      allocations: z.record(key, z.number().finite().int().min(0).max(10000)),
    })
    .strict(),
]);
export const questionPresentationSnapshotSchema = z
  .object({
    schemaVersion: z.literal(1),
    testVersion: key,
    questionId: key,
    variantId: key,
    prompt: detail,
    context: z.string().max(4096),
    stateBefore: state,
    stateAfter: state,
  })
  .strict();
export const assetSourceMetadataSchema = z
  .object({
    sourceUrl: publicSourceUrl.nullable(),
    sourceReference: text,
    sourceOwner: text,
    assetName: text,
    usageScope: detail,
    retrievedAt: z.iso.datetime(),
    versionOrDate: text,
    notes: detail,
    assetMode: z.enum([
      'original-generated',
      'public-domain-reference',
      'official-fan-creation-guideline',
    ]),
    reviewStatus: z.enum(['pending-human-review', 'source-verified', 'draft-art-slot']),
    commercialUseApproved: z.boolean(),
  })
  .strict();
export const characterArtDirectionSchema = z
  .object({
    version: z.literal(1),
    pose: text,
    silhouette: text,
    bodyShape: text,
    costumeMass: text,
    signatureProps: strings.min(1),
    backgroundSymbols: strings.min(1),
    lighting: text,
    cameraAngle: text,
    composition: text,
    negativeSpace: text,
    mobileCrop: text,
    shareCardCrop: text,
    revealMotion: text,
    forbiddenSimilarityTo: z.array(key).min(1).max(32),
    status: z.enum(['DRAFT_ART_SLOT', 'ART_READY_FOR_REVIEW']),
  })
  .strict();
export const characterProfileSchema = z
  .object({
    schemaVersion: z.literal(1),
    characterId: key,
    worldId: key,
    displayName: text,
    aliases: strings,
    resultTitle: text,
    identityLine: text,
    faction: text,
    speciesOrType: text,
    genderPresentation: z.enum(['male', 'female', 'neutral', 'notApplicable', 'unknown']),
    genderPreferenceEligibility: z.array(z.enum(['preferMale', 'preferFemale'])).max(1),
    sourceLens: z.enum([
      'historical',
      'romance-literature',
      'mythological',
      'religious-literary',
      'official-game-lore',
      'original-fiction',
      'mixed-with-notes',
    ]),
    sourceNotes: z
      .array(z.object({ reference: text, url: publicSourceUrl.nullable(), note: detail }).strict())
      .min(1)
      .max(16),
    biographySummary: z.string().trim().min(80).max(4096),
    representativeEvents: z
      .array(z.object({ title: text, description: detail, sourceReference: text }).strict())
      .min(2)
      .max(12),
    traits: strings.min(4),
    strengths: strings.min(2),
    blindSpots: strings.min(2),
    values: strings.min(2),
    relationships: strings.min(1),
    keywords: z.array(text).length(4),
    traitDimensions: z.record(key, strings.min(1)),
    freeResultSummary: detail,
    premiumHooks: strings,
    visualDirection: characterArtDirectionSchema,
    assetRefs: z.array(key).max(8),
    vectorVersion: key,
  })
  .strict()
  .superRefine((value, context) => {
    const eligible =
      value.genderPresentation === 'male'
        ? 'preferMale'
        : value.genderPresentation === 'female'
          ? 'preferFemale'
          : undefined;
    if (value.genderPreferenceEligibility.some((preference) => preference !== eligible))
      context.addIssue({
        code: 'custom',
        path: ['genderPreferenceEligibility'],
        message: '偏好候选必须符合明确的角色性别呈现。',
      });
    for (const traits of Object.values(value.traitDimensions)) {
      if (traits.some((trait) => !value.traits.includes(trait)))
        context.addIssue({
          code: 'custom',
          path: ['traitDimensions'],
          message: '证据映射只能引用该人物已有特点。',
        });
    }
  });
const resultEvidenceSchema = z
  .object({
    dimensionId: key,
    label: text,
    userValue: z.number().min(0).max(100),
    characterValue: z.number().min(0).max(100),
    difference: z.number().min(-100).max(100),
    trait: text,
    questionId: key,
    questionPrompt: detail,
    answerLabel: detail,
    explanation: detail,
  })
  .strict();
export const resultExperienceSnapshotSchema = z
  .object({
    schemaVersion: z.literal(1),
    characterProfile: characterProfileSchema,
    worldExperience: worldExperienceSchema,
    preference: genderPreferenceSchema,
    selectedPrimaryCharacterId: key,
    selectedRawRank: z.number().int().positive().max(128),
    preferenceDiagnostics: strings,
    rawTopMatches: z
      .array(
        z
          .object({
            characterId: key,
            distance: z.number().min(0).max(100),
            similarity: z.number().min(0).max(100),
          })
          .strict(),
      )
      .min(2)
      .max(128),
    matchEvidence: z.array(resultEvidenceSchema).min(2).max(4),
    contrastEvidence: z.array(resultEvidenceSchema).min(1).max(3),
    vectorComparison: z
      .array(
        z
          .object({
            dimensionId: key,
            label: text,
            userValue: z.number().min(0).max(100),
            characterValue: z.number().min(0).max(100),
          })
          .strict(),
      )
      .min(8)
      .max(40),
    relatedCharacters: z
      .array(
        z
          .object({
            characterId: key,
            displayName: text,
            identityLine: text,
            similarity: z.number().min(0).max(100),
            portraitAsset: z.string().nullable(),
            keywords: strings,
          })
          .strict(),
      )
      .min(2)
      .max(3),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.characterProfile.characterId !== value.selectedPrimaryCharacterId ||
      value.rawTopMatches[value.selectedRawRank - 1]?.characterId !==
        value.selectedPrimaryCharacterId
    )
      context.addIssue({
        code: 'custom',
        path: ['selectedPrimaryCharacterId'],
        message: '偏好选择必须来自原始排名及同一人物快照。',
      });
  });
