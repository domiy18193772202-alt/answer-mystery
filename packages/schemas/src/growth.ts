import { z } from 'zod';
import { CLIENT_ANALYTICS_EVENTS, PRODUCT_TYPES } from '@answer-mystery/domain/growth';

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
export const publicShareSnapshotSchema = z
  .object({
    schemaVersion: z.literal(1),
    kind: z.enum(['WORLD', 'RESULT', 'IDENTITY', 'PRODUCT']),
    brand: z.literal('答案秘境'),
    worldName: z.string().max(200).nullable(),
    worldSlug: id.nullable(),
    testSlug: id.nullable(),
    identityName: z.string().max(200).nullable(),
    description: z.string().max(1000),
    image: z.string().max(2000).nullable(),
    cta: z.enum(['看看你在这个世界是谁', '在不同世界里，发现不同侧面的自己']),
  })
  .strict();
