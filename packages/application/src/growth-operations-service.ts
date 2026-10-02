import { summarizeAnalytics } from '@answer-mystery/analytics';
import {
  GrowthApplicationError,
  type GrowthRepositories,
  type GrowthUnitOfWork,
} from '@answer-mystery/domain/growth';
import {
  hasPermission,
  type AdminResource,
  type AuditAction,
  type StudioActor,
} from '@answer-mystery/domain/studio-authoring';
import { operationsCommandSchema } from '@answer-mystery/schemas';
import { growthId } from './growth-support';
import { entitlementActive } from './access-resolver';

async function authorize(
  tx: GrowthRepositories,
  actor: StudioActor,
  write: boolean,
  resource: AdminResource = 'GROWTH',
): Promise<void> {
  const admin = await tx.studio.findAdminById(actor.id);
  if (
    !admin ||
    admin.status !== 'active' ||
    admin.role !== actor.role ||
    !hasPermission(admin, resource, write ? 'UPDATE' : 'READ')
  )
    throw new GrowthApplicationError('FORBIDDEN');
}
export class GrowthOperationsService {
  constructor(
    private readonly unitOfWork: GrowthUnitOfWork,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}
  async snapshot(actor: StudioActor) {
    return this.unitOfWork.run(async (tx) => {
      await authorize(tx, actor, false);
      const analytics = summarizeAnalytics(
        await tx.analytics.list(),
        await tx.analytics.identityAliases(),
        this.now(),
      );
      const totals = await tx.rewards.totals();
      const entitlements = await tx.commerce.entitlements();
      return {
        analytics,
        growth: {
          shares: analytics.eventCounts.share_created ?? 0,
          opens: analytics.eventCounts.share_opened ?? 0,
          qualified: analytics.eventCounts.referral_qualified ?? 0,
          ...totals,
        },
        products: await tx.commerce.products(),
        offers: await tx.commerce.offers(),
        rewardRules: await tx.rewards.rules(),
        orders: (await tx.commerce.orders()).map((order) => ({
          id: order.id,
          title: order.productSnapshot.title,
          amountCents: order.amountCents,
          currency: order.currency,
          status: order.status,
          createdAt: order.createdAt,
        })),
        entitlements: {
          total: entitlements.length,
          active: entitlements.filter((entry) => entitlementActive(entry, this.now())).length,
          memberships: entitlements.filter(
            (entry) => entry.type === 'MEMBERSHIP' && entitlementActive(entry, this.now()),
          ).length,
        },
        profiles: {
          snapshotCount: await tx.profiles.count(),
          versionDistribution: await tx.profiles.versionDistribution(),
          confidenceDistribution: await tx.profiles.confidenceDistribution(),
          coverageDistribution: await tx.profiles.coverageDistribution(),
          diagnostics: await tx.profiles.diagnostics(),
          enginePolicy: {
            current: 'STAGE_PROFILE_V2',
            sourceModel: 'CANONICAL_TEST_FAMILY_WORLD_NORMALIZED_V1',
            mutableInStudio: false,
          },
        },
      };
    });
  }
  async execute(actor: StudioActor, input: unknown) {
    const parsed = operationsCommandSchema.safeParse(input);
    if (!parsed.success) throw new GrowthApplicationError('VALIDATION');
    const command = parsed.data;
    return this.unitOfWork.run(async (tx) => {
      await authorize(tx, actor, true, command.action === 'saveRewardRule' ? 'GROWTH' : 'PRODUCT');
      await tx.lock('gate6:configuration');
      const now = this.now();
      const before =
        command.action === 'saveProduct'
          ? await tx.commerce.findProduct(command.value.id)
          : command.action === 'saveOffer'
            ? (await tx.commerce.offers()).find((entry) => entry.id === command.value.id)
            : (await tx.rewards.rules()).find((entry) => entry.id === command.value.id);
      if ((before?.revision ?? 0) !== command.expectedRevision)
        throw new GrowthApplicationError('IDEMPOTENCY_CONFLICT');
      const revision = command.expectedRevision + 1;
      let after: unknown;
      let action: AuditAction;
      if (command.action === 'saveProduct') {
        const priorProduct = await tx.commerce.findProduct(command.value.id);
        const product = {
          ...command.value,
          revision,
          createdAt: priorProduct?.createdAt ?? now,
          updatedAt: now,
        };
        if (product.entitlements.some((entry) => entry.type === 'TEST_ACCESS')) {
          const content = await tx.studio.readSnapshot();
          if (
            product.entitlements.some(
              (entry) =>
                entry.type === 'TEST_ACCESS' &&
                !content.tests.some((test) => test.id === entry.resourceId),
            )
          )
            throw new GrowthApplicationError('VALIDATION');
        }
        await tx.commerce.saveProduct(product);
        after = product;
        action = 'SAVE_PRODUCT';
      } else if (command.action === 'saveOffer') {
        if (!(await tx.commerce.findProduct(command.value.productId)))
          throw new GrowthApplicationError('NOT_FOUND');
        const offer = { ...command.value, revision, updatedAt: now };
        await tx.commerce.saveOffer(offer);
        after = offer;
        action = 'SAVE_OFFER';
      } else {
        if (command.value.active && command.value.event !== 'REFERRAL_QUALIFIED')
          throw new GrowthApplicationError('VALIDATION');
        const rule = { ...command.value, revision, updatedAt: now };
        await tx.rewards.saveRule(rule);
        after = rule;
        action = 'SAVE_REWARD_RULE';
      }
      await tx.studio.appendAudit({
        id: growthId(),
        actorId: actor.id,
        roleSnapshot: actor.role,
        requestId: actor.requestId ?? crypto.randomUUID(),
        action,
        entityType: command.action,
        entityId: command.value.id,
        before: before ?? null,
        after,
        reason: command.reason,
        createdAt: now,
      });
      return { revision };
    });
  }
  async refundLocalOrder(actor: StudioActor, orderId: string, reason: string, confirmed: boolean) {
    if (!confirmed || reason.trim().length < 5 || reason.length > 300)
      throw new GrowthApplicationError('VALIDATION');
    return this.unitOfWork.run(async (tx) => {
      await authorize(tx, actor, true, 'ORDER');
      const initial = await tx.commerce.findOrder(orderId);
      if (!initial) throw new GrowthApplicationError('NOT_FOUND');
      await tx.identity.users.findByIdForUpdate(initial.buyerId);
      const order = await tx.commerce.findOrder(orderId, true);
      const payment = await tx.commerce.findPayment(orderId);
      if (!order || payment?.provider !== 'mock' || !['PAID', 'REFUNDED'].includes(order.status))
        throw new GrowthApplicationError('ORDER_CONFLICT');
      if (order.status === 'REFUNDED') return order;
      const refunded = await tx.commerce.transitionOrder(
        order.id,
        'PAID',
        'REFUNDED',
        order.paidAt,
      );
      await tx.commerce.revokeOrderEntitlements(order.id, this.now());
      await tx.studio.appendAudit({
        id: growthId(),
        actorId: actor.id,
        roleSnapshot: actor.role,
        requestId: actor.requestId ?? crypto.randomUUID(),
        action: 'REFUND_ORDER',
        entityType: 'order',
        entityId: order.id,
        before: { status: 'PAID' },
        after: { status: 'REFUNDED' },
        reason,
        createdAt: this.now(),
      });
      return refunded;
    });
  }
}
