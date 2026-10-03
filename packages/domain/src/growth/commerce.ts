export const PRODUCT_TYPES = ['TEST_ACCESS', 'REPORT_ACCESS', 'MEMBERSHIP', 'BUNDLE'] as const;
export type ProductType = (typeof PRODUCT_TYPES)[number];
export type EntitlementType = 'TEST_ACCESS' | 'REPORT_ACCESS' | 'MEMBERSHIP' | 'BUNDLE_ACCESS';
export interface EntitlementSpec {
  readonly type: EntitlementType;
  readonly resourceId: string;
  readonly durationDays: number | null;
}
export interface Product {
  readonly id: string;
  readonly type: ProductType;
  readonly title: string;
  readonly description: string;
  readonly priceCents: number;
  readonly currency: 'CNY';
  readonly status: 'DRAFT' | 'ACTIVE' | 'RETIRED';
  readonly entitlements: readonly EntitlementSpec[];
  readonly availability: 'FREE' | 'PAID' | 'MEMBERSHIP' | 'ENERGY' | 'CAMPAIGN';
  readonly energyCost: number | null;
  readonly membershipIncluded: boolean;
  readonly localTestOnly: boolean;
  readonly revision: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}
export interface Offer {
  readonly id: string;
  readonly productId: string;
  readonly title: string;
  readonly priceCents: number;
  readonly active: boolean;
  readonly startsAt: string;
  readonly expiresAt: string | null;
  readonly revision: number;
  readonly updatedAt: string;
}
export const ORDER_STATUSES = [
  'CREATED',
  'PENDING_PAYMENT',
  'PAID',
  'CANCELLED',
  'EXPIRED',
  'REFUNDED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export interface Order {
  readonly id: string;
  readonly buyerId: string;
  readonly productId: string;
  readonly offerId: string | null;
  readonly requestId: string;
  readonly fingerprint: string;
  readonly productSnapshot: Product;
  readonly amountCents: number;
  readonly currency: 'CNY';
  readonly status: OrderStatus;
  readonly createdAt: string;
  readonly expiresAt: string;
  readonly paidAt: string | null;
}
export interface PaymentAttempt {
  readonly id: string;
  readonly orderId: string;
  readonly provider: 'mock';
  readonly providerTransactionId: string;
  readonly status: 'PENDING' | 'COMPLETED';
  readonly createdAt: string;
  readonly completedAt: string | null;
}
export interface VerifiedPayment {
  readonly orderId: string;
  readonly buyerId: string;
  readonly provider: 'mock';
  readonly providerTransactionId: string;
  readonly amountCents: number;
  readonly currency: string;
}
export interface PaymentProvider {
  readonly name: string;
  createCallback(payment: VerifiedPayment): { readonly body: string; readonly signature: string };
  verifyCallback(body: string, signature: string): VerifiedPayment;
}
export interface Entitlement {
  readonly id: string;
  readonly ownerId: string;
  readonly productId: string;
  readonly type: EntitlementType;
  readonly resourceId: string;
  readonly startsAt: string;
  readonly expiresAt: string | null;
  readonly sourceType: 'ORDER' | 'ENERGY' | 'CAMPAIGN' | 'MANUAL';
  readonly sourceId: string;
  readonly revokedAt: string | null;
  readonly createdAt: string;
}
export interface AccessDecision {
  readonly allowed: boolean;
  readonly reason: 'FREE' | 'ENTITLEMENT' | 'MEMBERSHIP' | 'CAMPAIGN' | 'ENTITLEMENT_REQUIRED';
  readonly productId: string | null;
}
