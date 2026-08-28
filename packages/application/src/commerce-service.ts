import {
  GrowthApplicationError,
  type Entitlement,
  type GrowthOwner,
  type GrowthRepositories,
  type GrowthUnitOfWork,
  type Order,
  type OrderStatus,
  type PaymentProvider,
  type Product,
} from '@answer-mystery/domain/growth';
import { orderCreateSchema, redeemSchema } from '@answer-mystery/schemas';
import { entitlementActive, productVisible } from './access-resolver';
import {
  growthFingerprint,
  growthId,
  recordGrowthEvent,
  requireGrowthOwner,
  requireRegistered,
} from './growth-support';
import { appendReward, energyBalance } from './reward-ledger-service';

const TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  CREATED: ['PENDING_PAYMENT', 'CANCELLED', 'EXPIRED'],
  PENDING_PAYMENT: ['PAID', 'CANCELLED', 'EXPIRED'],
  PAID: ['REFUNDED'],
  CANCELLED: [],
  EXPIRED: [],
  REFUNDED: [],
};
export function orderCanTransition(from: OrderStatus, to: OrderStatus): boolean {
  return TRANSITIONS[from].includes(to);
}
async function transition(
  tx: GrowthRepositories,
  order: Order,
  to: OrderStatus,
  now: string,
): Promise<Order> {
  if (!orderCanTransition(order.status, to)) throw new GrowthApplicationError('ORDER_CONFLICT');
  return tx.commerce.transitionOrder(
    order.id,
    order.status,
    to,
    to === 'PAID' ? now : order.paidAt,
  );
}
async function grantProduct(
  tx: GrowthRepositories,
  product: Product,
  ownerId: string,
  sourceType: 'ORDER' | 'ENERGY',
  sourceId: string,
  now: string,
): Promise<readonly Entitlement[]> {
  const granted: Entitlement[] = [];
  for (const spec of product.entitlements) {
    const entitlement = await tx.commerce.grant({
      id: growthId(),
      ownerId,
      productId: product.id,
      type: spec.type,
      resourceId: spec.resourceId,
      startsAt: now,
      expiresAt:
        spec.durationDays === null
          ? null
          : new Date(Date.parse(now) + spec.durationDays * 86400000).toISOString(),
      sourceType,
      sourceId,
      revokedAt: null,
      createdAt: now,
    });
    granted.push(entitlement);
    await recordGrowthEvent(
      tx,
      'entitlement_granted',
      { kind: 'user', id: ownerId },
      entitlement.id,
      now,
    );
  }
  return granted;
}

export class CommerceService {
  constructor(
    private readonly unitOfWork: GrowthUnitOfWork,
    private readonly provider: PaymentProvider | null,
    private readonly environment: 'development' | 'test' | 'production',
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}
  async catalog() {
    return this.unitOfWork.run(async (tx) => {
      const products = (await tx.commerce.products()).filter((product) =>
        productVisible(product, this.environment),
      );
      const now = Date.parse(this.now());
      const offers = (await tx.commerce.offers()).filter(
        (offer) =>
          offer.active &&
          products.some((product) => product.id === offer.productId) &&
          Date.parse(offer.startsAt) <= now &&
          (offer.expiresAt === null || now < Date.parse(offer.expiresAt)),
      );
      return {
        products,
        offers,
        paymentAvailable: this.provider !== null && this.environment !== 'production',
        localPaymentOnly: this.environment !== 'production',
      };
    });
  }
  async account(owner: GrowthOwner) {
    const userId = requireRegistered(owner);
    return this.unitOfWork.run(async (tx) => {
      await requireGrowthOwner(tx, owner, this.now());
      const entitlements = await tx.commerce.entitlements(userId);
      return {
        orders: await tx.commerce.orders(userId),
        entitlements: entitlements.map((entitlement) => ({
          ...entitlement,
          status: entitlement.revokedAt
            ? ('REVOKED' as const)
            : entitlementActive(entitlement, this.now())
              ? ('ACTIVE' as const)
              : ('EXPIRED' as const),
        })),
      };
    });
  }
  async createOrder(owner: GrowthOwner, input: unknown): Promise<Order> {
    const buyerId = requireRegistered(owner);
    const parsed = orderCreateSchema.safeParse(input);
    if (!parsed.success) throw new GrowthApplicationError('VALIDATION');
    const command = parsed.data;
    return this.unitOfWork.run(async (tx) => {
      const now = this.now();
      await requireGrowthOwner(tx, owner, now);
      const fingerprint = growthFingerprint([command.productId, command.offerId ?? null]);
      const prior = await tx.commerce.findOrderByRequest(buyerId, command.requestId);
      if (prior) {
        if (prior.fingerprint !== fingerprint)
          throw new GrowthApplicationError('IDEMPOTENCY_CONFLICT');
        return prior;
      }
      const product = await tx.commerce.findProduct(command.productId);
      if (
        !product ||
        !productVisible(product, this.environment) ||
        product.availability === 'ENERGY' ||
        product.availability === 'CAMPAIGN'
      )
        throw new GrowthApplicationError('NOT_FOUND');
      const offer = command.offerId
        ? (await tx.commerce.offers()).find((entry) => entry.id === command.offerId)
        : null;
      if (
        command.offerId &&
        (!offer ||
          offer.productId !== product.id ||
          !offer.active ||
          Date.parse(offer.startsAt) > Date.parse(now) ||
          (offer.expiresAt !== null && Date.parse(offer.expiresAt) <= Date.parse(now)))
      )
        throw new GrowthApplicationError('VALIDATION');
      const order = await tx.commerce.createOrder({
        id: growthId(),
        buyerId,
        productId: product.id,
        offerId: offer?.id ?? null,
        requestId: command.requestId,
        fingerprint,
        productSnapshot: product,
        amountCents: offer?.priceCents ?? product.priceCents,
        currency: product.currency,
        status: 'CREATED',
        createdAt: now,
        expiresAt: new Date(Date.parse(now) + 30 * 60000).toISOString(),
        paidAt: null,
      });
      await recordGrowthEvent(tx, 'checkout_started', owner, order.id, now);
      await recordGrowthEvent(tx, 'order_created', owner, order.id, now);
      return order;
    });
  }
  async getOrder(owner: GrowthOwner, id: string): Promise<Order> {
    const buyerId = requireRegistered(owner);
    return this.unitOfWork.run(async (tx) => {
      await requireGrowthOwner(tx, owner, this.now());
      const order = await tx.commerce.findOrder(id, true);
      if (!order || order.buyerId !== buyerId) throw new GrowthApplicationError('NOT_FOUND');
      if (
        ['CREATED', 'PENDING_PAYMENT'].includes(order.status) &&
        Date.parse(order.expiresAt) <= Date.parse(this.now())
      )
        return transition(tx, order, 'EXPIRED', this.now());
      return order;
    });
  }
  async cancelOrder(owner: GrowthOwner, id: string): Promise<Order> {
    const buyerId = requireRegistered(owner);
    return this.unitOfWork.run(async (tx) => {
      await requireGrowthOwner(tx, owner, this.now());
      const order = await tx.commerce.findOrder(id, true);
      if (!order || order.buyerId !== buyerId) throw new GrowthApplicationError('NOT_FOUND');
      if (order.status === 'CANCELLED') return order;
      return transition(tx, order, 'CANCELLED', this.now());
    });
  }
  async mockPay(owner: GrowthOwner, id: string): Promise<Order> {
    if (!this.provider || this.environment === 'production')
      throw new GrowthApplicationError('PROVIDER_UNAVAILABLE');
    const buyerId = requireRegistered(owner);
    const payment = await this.unitOfWork.run(async (tx) => {
      await requireGrowthOwner(tx, owner, this.now());
      let order = await tx.commerce.findOrder(id, true);
      if (!order || order.buyerId !== buyerId) throw new GrowthApplicationError('NOT_FOUND');
      if (order.status !== 'PAID' && Date.parse(order.expiresAt) <= Date.parse(this.now()))
        throw new GrowthApplicationError('ORDER_CONFLICT');
      if (order.status === 'CREATED')
        order = await transition(tx, order, 'PENDING_PAYMENT', this.now());
      if (!['PENDING_PAYMENT', 'PAID'].includes(order.status))
        throw new GrowthApplicationError('ORDER_CONFLICT');
      let attempt = await tx.commerce.findPayment(id);
      if (!attempt) {
        attempt = {
          id: growthId(),
          orderId: id,
          provider: 'mock' as const,
          providerTransactionId: `mock-${id}`,
          status: 'PENDING' as const,
          createdAt: this.now(),
          completedAt: null,
        };
        await tx.commerce.savePayment(attempt);
      }
      return {
        orderId: id,
        buyerId,
        provider: 'mock' as const,
        providerTransactionId: attempt.providerTransactionId,
        amountCents: order.amountCents,
        currency: order.currency,
      };
    });
    // The browser cannot submit a success flag, amount or entitlement. Only this server adapter signs.
    const callback = this.provider.createCallback(payment);
    return this.acceptCallback(callback.body, callback.signature);
  }
  async acceptCallback(body: string, signature: string): Promise<Order> {
    if (!this.provider || this.environment === 'production')
      throw new GrowthApplicationError('PROVIDER_UNAVAILABLE');
    const payment = this.provider.verifyCallback(body, signature);
    return this.unitOfWork.run(async (tx) => {
      const initial = await tx.commerce.findOrder(payment.orderId);
      if (!initial || initial.buyerId !== payment.buyerId)
        throw new GrowthApplicationError('PAYMENT_INVALID');
      await requireGrowthOwner(tx, { kind: 'user', id: initial.buyerId }, this.now());
      const order = await tx.commerce.findOrder(initial.id, true);
      const attempt = await tx.commerce.findPayment(initial.id);
      if (
        !order ||
        !attempt ||
        attempt.provider !== payment.provider ||
        attempt.providerTransactionId !== payment.providerTransactionId ||
        order.amountCents !== payment.amountCents ||
        order.currency !== payment.currency
      )
        throw new GrowthApplicationError('PAYMENT_INVALID');
      if (order.status === 'PAID' && attempt.status === 'COMPLETED') return order;
      if (
        order.status !== 'PENDING_PAYMENT' ||
        attempt.status !== 'PENDING' ||
        Date.parse(order.expiresAt) <= Date.parse(this.now())
      )
        throw new GrowthApplicationError('ORDER_CONFLICT');
      const now = this.now();
      const paid = await transition(tx, order, 'PAID', now);
      await tx.commerce.savePayment({ ...attempt, status: 'COMPLETED', completedAt: now });
      await grantProduct(tx, order.productSnapshot, order.buyerId, 'ORDER', order.id, now);
      await recordGrowthEvent(
        tx,
        'mock_payment_completed',
        { kind: 'user', id: order.buyerId },
        attempt.id,
        now,
      );
      return paid;
    });
  }
  async redeem(owner: GrowthOwner, input: unknown) {
    const ownerId = requireRegistered(owner);
    const parsed = redeemSchema.safeParse(input);
    if (!parsed.success) throw new GrowthApplicationError('VALIDATION');
    const command = parsed.data;
    return this.unitOfWork.run(async (tx) => {
      const now = this.now();
      await requireGrowthOwner(tx, owner, now);
      const key = `redeem:${growthFingerprint(command.requestId)}`;
      const prior = await tx.rewards.find(ownerId, key);
      if (prior) {
        const entitlements = (await tx.commerce.entitlements(ownerId)).filter(
          (entry) => entry.sourceType === 'ENERGY' && entry.sourceId === prior.id,
        );
        if (
          !entitlements.length ||
          entitlements.some((entry) => entry.productId !== command.productId)
        )
          throw new GrowthApplicationError('IDEMPOTENCY_CONFLICT');
        return {
          entitlements,
          balance: energyBalance(await tx.rewards.list(ownerId)),
          replayed: true,
        };
      }
      const product = await tx.commerce.findProduct(command.productId);
      if (!product || !productVisible(product, this.environment) || product.energyCost === null)
        throw new GrowthApplicationError('NOT_FOUND');
      const entry = await appendReward(tx, {
        ownerId,
        kind: 'SPEND',
        amount: -product.energyCost,
        reason: `兑换 ${product.title}`,
        sourceType: 'REDEMPTION',
        sourceId: command.requestId,
        idempotencyKey: key,
        reversesEntryId: null,
        createdAt: now,
      });
      const entitlements = await grantProduct(tx, product, ownerId, 'ENERGY', entry.id, now);
      return {
        entitlements,
        balance: energyBalance(await tx.rewards.list(ownerId)),
        replayed: false,
      };
    });
  }
}
