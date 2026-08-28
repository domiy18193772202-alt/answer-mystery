import type { CloudIdentityRepositories } from '../cloud-identity/repositories';
import type { StudioRepositories } from '../studio-authoring/repositories';
import type { AnalyticsEvent } from './analytics';
import type { Entitlement, Offer, Order, OrderStatus, PaymentAttempt, Product } from './commerce';
import type { GrowthOwner, StageProfile } from './profile';
import type { ReferralAttribution, RewardLedgerEntry, RewardRule, ShareLink } from './sharing';

export interface ProfileRepository {
  find(owner: GrowthOwner, fingerprint: string): Promise<StageProfile | undefined>;
  append(profile: StageProfile): Promise<StageProfile>;
  count(): Promise<number>;
  confidenceDistribution(): Promise<readonly { confidence: string; count: number }[]>;
}
export interface ShareRepository {
  findByCode(code: string): Promise<ShareLink | undefined>;
  findById(id: string): Promise<ShareLink | undefined>;
  findByRequest(owner: GrowthOwner, requestId: string): Promise<ShareLink | undefined>;
  create(share: ShareLink): Promise<ShareLink>;
}
export interface ReferralRepository {
  findByVisitor(owner: GrowthOwner): Promise<ReferralAttribution | undefined>;
  findByUser(id: string): Promise<ReferralAttribution | undefined>;
  listForReconciliation(userId: string): Promise<readonly ReferralAttribution[]>;
  save(attribution: ReferralAttribution): Promise<void>;
  countQualified(inviterId: string): Promise<number>;
}
export interface RewardRepository {
  list(ownerId: string): Promise<readonly RewardLedgerEntry[]>;
  find(ownerId: string, key: string): Promise<RewardLedgerEntry | undefined>;
  append(entry: RewardLedgerEntry): Promise<RewardLedgerEntry>;
  rules(): Promise<readonly RewardRule[]>;
  saveRule(rule: RewardRule): Promise<void>;
  totals(): Promise<{ outstanding: number; earned: number; spent: number }>;
}
export interface CommerceRepository {
  products(): Promise<readonly Product[]>;
  findProduct(id: string): Promise<Product | undefined>;
  saveProduct(product: Product): Promise<void>;
  offers(): Promise<readonly Offer[]>;
  saveOffer(offer: Offer): Promise<void>;
  findOrder(id: string, lock?: boolean): Promise<Order | undefined>;
  findOrderByRequest(buyerId: string, requestId: string): Promise<Order | undefined>;
  createOrder(order: Order): Promise<Order>;
  transitionOrder(
    id: string,
    from: OrderStatus,
    to: OrderStatus,
    paidAt: string | null,
  ): Promise<Order>;
  orders(ownerId?: string): Promise<readonly Order[]>;
  findPayment(orderId: string): Promise<PaymentAttempt | undefined>;
  savePayment(payment: PaymentAttempt): Promise<void>;
  entitlements(ownerId?: string): Promise<readonly Entitlement[]>;
  grant(entitlement: Entitlement): Promise<Entitlement>;
  revokeOrderEntitlements(orderId: string, at: string): Promise<void>;
}
export interface AnalyticsRepository {
  append(event: AnalyticsEvent): Promise<void>;
  list(): Promise<readonly AnalyticsEvent[]>;
  identityAliases(): Promise<readonly { anonymousId: string; userId: string }[]>;
}
export interface GrowthRepositories {
  readonly identity: CloudIdentityRepositories;
  readonly studio: StudioRepositories;
  readonly profiles: ProfileRepository;
  readonly shares: ShareRepository;
  readonly referrals: ReferralRepository;
  readonly rewards: RewardRepository;
  readonly commerce: CommerceRepository;
  readonly analytics: AnalyticsRepository;
  /** A transaction-scoped PostgreSQL advisory lock for deterministic multi-owner mutations. */
  lock(key: string): Promise<void>;
}
export interface GrowthUnitOfWork {
  run<T>(work: (repositories: GrowthRepositories) => Promise<T>): Promise<T>;
}
export interface GrowthPersistence {
  readonly unitOfWork: GrowthUnitOfWork;
  close(): Promise<void>;
}
