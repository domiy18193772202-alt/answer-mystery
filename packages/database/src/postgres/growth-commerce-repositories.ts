import { and, eq } from 'drizzle-orm';
import {
  GrowthApplicationError,
  type CommerceRepository,
  type Entitlement,
  type Offer,
  type Order,
  type PaymentAttempt,
  type Product,
} from '@answer-mystery/domain/growth';
import { entitlements, offers, orders, paymentAttempts, products } from './growth-schema';
import { growthModel, type GrowthDatabase } from './growth-repositories';

export function createGrowthCommerceRepository(db: GrowthDatabase): CommerceRepository {
  const date = (value: string | null) => (value === null ? null : new Date(value));
  return {
    async products() {
      return growthModel<readonly Product[]>(await db.select().from(products).orderBy(products.id));
    },
    async findProduct(id) {
      const [row] = await db.select().from(products).where(eq(products.id, id));
      return row ? growthModel<Product>(row) : undefined;
    },
    async saveProduct(product) {
      const value = {
        ...product,
        createdAt: new Date(product.createdAt),
        updatedAt: new Date(product.updatedAt),
      };
      await db
        .insert(products)
        .values(value)
        .onConflictDoUpdate({ target: products.id, set: value });
    },
    async offers() {
      return growthModel<readonly Offer[]>(await db.select().from(offers).orderBy(offers.id));
    },
    async saveOffer(offer) {
      const value = {
        ...offer,
        startsAt: new Date(offer.startsAt),
        expiresAt: date(offer.expiresAt),
        updatedAt: new Date(offer.updatedAt),
      };
      await db.insert(offers).values(value).onConflictDoUpdate({ target: offers.id, set: value });
    },
    async findOrder(id, lock = false) {
      const query = db.select().from(orders).where(eq(orders.id, id));
      const [row] = await (lock ? query.for('update') : query);
      return row ? growthModel<Order>(row) : undefined;
    },
    async findOrderByRequest(buyerId, requestId) {
      const [row] = await db
        .select()
        .from(orders)
        .where(and(eq(orders.buyerId, buyerId), eq(orders.requestId, requestId)));
      return row ? growthModel<Order>(row) : undefined;
    },
    async createOrder(order) {
      const [row] = await db
        .insert(orders)
        .values({
          ...order,
          createdAt: new Date(order.createdAt),
          expiresAt: new Date(order.expiresAt),
          paidAt: date(order.paidAt),
        })
        .returning();
      return growthModel<Order>(row);
    },
    async transitionOrder(id, from, to, paidAt) {
      const [row] = await db
        .update(orders)
        .set({ status: to, paidAt: date(paidAt) })
        .where(and(eq(orders.id, id), eq(orders.status, from)))
        .returning();
      if (!row) throw new GrowthApplicationError('ORDER_CONFLICT');
      return growthModel<Order>(row);
    },
    async orders(ownerId) {
      return growthModel<readonly Order[]>(
        await db
          .select()
          .from(orders)
          .where(ownerId ? eq(orders.buyerId, ownerId) : undefined)
          .orderBy(orders.createdAt),
      );
    },
    async findPayment(orderId) {
      const [row] = await db
        .select()
        .from(paymentAttempts)
        .where(eq(paymentAttempts.orderId, orderId));
      return row ? growthModel<PaymentAttempt>(row) : undefined;
    },
    async savePayment(payment) {
      const value = {
        ...payment,
        createdAt: new Date(payment.createdAt),
        completedAt: date(payment.completedAt),
      };
      await db
        .insert(paymentAttempts)
        .values(value)
        .onConflictDoUpdate({
          target: paymentAttempts.id,
          set: { status: payment.status, completedAt: value.completedAt },
        });
    },
    async entitlements(ownerId) {
      return growthModel<readonly Entitlement[]>(
        await db
          .select()
          .from(entitlements)
          .where(ownerId ? eq(entitlements.ownerId, ownerId) : undefined)
          .orderBy(entitlements.createdAt),
      );
    },
    async grant(entitlement) {
      const value = {
        ...entitlement,
        startsAt: new Date(entitlement.startsAt),
        expiresAt: date(entitlement.expiresAt),
        revokedAt: date(entitlement.revokedAt),
        createdAt: new Date(entitlement.createdAt),
      };
      const [inserted] = await db
        .insert(entitlements)
        .values(value)
        .onConflictDoNothing()
        .returning();
      if (inserted) return growthModel<Entitlement>(inserted);
      const [existing] = await db
        .select()
        .from(entitlements)
        .where(
          and(
            eq(entitlements.ownerId, entitlement.ownerId),
            eq(entitlements.sourceType, entitlement.sourceType),
            eq(entitlements.sourceId, entitlement.sourceId),
            eq(entitlements.type, entitlement.type),
            eq(entitlements.resourceId, entitlement.resourceId),
          ),
        );
      if (!existing) throw new GrowthApplicationError('INVARIANT_FAILURE');
      return growthModel<Entitlement>(existing);
    },
    async revokeOrderEntitlements(orderId, at) {
      await db
        .update(entitlements)
        .set({ revokedAt: new Date(at) })
        .where(and(eq(entitlements.sourceType, 'ORDER'), eq(entitlements.sourceId, orderId)));
    },
  };
}
