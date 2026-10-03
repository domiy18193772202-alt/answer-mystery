import { z } from 'zod';
const id = z.string().trim().min(1).max(200);
const accessIds = z
  .array(id)
  .max(100)
  .refine((values) => new Set(values).size === values.length, '权益资源不能重复');
export const operationsTierSchema = z
  .object({
    id: z.string().max(200),
    name: z.string().trim().min(1).max(80),
    enabled: z.boolean(),
    sortOrder: z.number().int().min(0).max(10000),
    revision: z.number().int().min(0),
    priceCents: z.number().int().min(0).max(10000000),
    days: z.number().int().min(1).max(3650),
    rights: z.string().trim().max(120),
    discountBps: z.number().int().min(0).max(10000),
    pointsMultiplierBps: z.number().int().min(10000).max(100000),
    testAccessIds: accessIds,
    contentAccessIds: accessIds,
  })
  .strict();
export const studioV2CommandSchema = z
  .object({
    action: z.enum([
      'saveTier',
      'savePlan',
      'createConversation',
      'claim',
      'reply',
      'note',
      'wait',
      'transfer',
      'accept',
      'reassign',
      'close',
      'requestRefund',
      'advanceRefund',
      'cancelRefund',
      'reconcile',
      'adjustMember',
      'revokeMember',
      'submitContent',
      'setChannel',
      'backfillNumbers',
    ]),
    requestId: z.string().uuid(),
    expectedRevision: z.number().int().min(0),
    id: id.optional(),
    target: id.optional(),
    text: z.string().trim().max(2000).optional(),
    confirmed: z.boolean().optional(),
    tier: operationsTierSchema.optional(),
    amountCents: z.number().int().min(1).max(10000000).optional(),
    startsAt: z.iso.datetime().optional(),
    expiresAt: z.iso.datetime().optional(),
    sourceOrderId: id.optional(),
    planId: id.optional(),
    membershipKind: z.enum(['GRANT', 'RENEW', 'UPGRADE', 'DOWNGRADE', 'ADJUST']).optional(),
    channel: z
      .object({
        status: z.enum(['NOT_CONFIGURED', 'CONFIG_INCOMPLETE', 'DISABLED', 'ENABLED', 'DEGRADED']),
        configurationPresent: z.boolean(),
        merchantLabel: z.string().trim().max(80),
      })
      .strict()
      .optional(),
    plan: z
      .object({
        id: z.string().max(200),
        tierId: id,
        priceCents: z.number().int().min(0).max(10000000),
        days: z.number().int().min(1).max(3650),
        enabled: z.boolean(),
        startsAt: z.iso.datetime(),
        expiresAt: z.iso.datetime().nullable(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .superRefine((c, ctx) => {
    const issue = (field: string, message = '此操作缺少必要字段。') =>
      ctx.addIssue({ code: 'custom', path: [field], message });
    if (c.action === 'saveTier') {
      if (!c.tier) issue('tier');
    } else if (c.action === 'savePlan') {
      if (!c.plan) issue('plan');
    } else if (!c.id) issue('id');
    if (['transfer', 'reassign', 'adjustMember'].includes(c.action) && !c.target) issue('target');
    if (
      [
        'saveTier',
        'savePlan',
        'adjustMember',
        'revokeMember',
        'reassign',
        'close',
        'requestRefund',
        'advanceRefund',
        'cancelRefund',
        'reconcile',
        'setChannel',
        'submitContent',
        'backfillNumbers',
      ].includes(c.action)
    ) {
      if (!c.confirmed) issue('confirmed', '请明确确认此操作。');
      if (!c.text || c.text.length < 2 || c.text.length > 500)
        issue('text', '请填写 2 至 500 字操作原因。');
    }
    if (['createConversation', 'reply', 'note'].includes(c.action) && !c.text) issue('text');
    if (c.action === 'createConversation' && (c.text!.length < 2 || c.text!.length > 120))
      issue('text');
    if (c.action === 'setChannel' && !c.channel) issue('channel');
    if (c.startsAt && c.expiresAt && c.expiresAt <= c.startsAt) issue('expiresAt');
    if (c.plan?.expiresAt && c.plan.expiresAt <= c.plan.startsAt) issue('plan');
  });
