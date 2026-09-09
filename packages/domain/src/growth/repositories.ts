import type { CloudIdentityRepositories } from '../cloud-identity/repositories';
import type { StudioRepositories } from '../studio-authoring/repositories';
import type { AnalyticsEvent } from './analytics';
import type { Entitlement, Offer, Order, OrderStatus, PaymentAttempt, Product } from './commerce';
import type { GrowthOwner, StageProfile, StageProfileV2, StageProfileVersion } from './profile';
import type { ReferralAttribution, RewardLedgerEntry, RewardRule, ShareLink } from './sharing';

export type StudioUserLifecycleStatus = 'GUEST' | 'REGISTERED';

export interface StudioUserDirectoryEntry {
  readonly ownerKind: 'anonymous' | 'user';
  readonly ownerId: string;
  readonly lifecycleStatus: StudioUserLifecycleStatus;
  readonly accountStatus: string;
  readonly displayName: string | null;
  readonly loginName: string | null;
  readonly firstSeenAt: string;
  readonly registeredAt: string | null;
  readonly lastActiveAt: string;
  readonly completedWorldCount: number;
  readonly completedTestCount: number;
  readonly recentWorldName: string | null;
  readonly recentTestName: string | null;
  readonly recentIdentityName: string | null;
  readonly profileConfidence: string | null;
  readonly energyBalance: number;
  readonly orderCount: number;
  readonly paidOrderCount: number;
  readonly invitedCount: number;
  readonly claimedGuestCount: number;
}

export interface StudioUserDirectoryPage {
  readonly entries: readonly StudioUserDirectoryEntry[];
  readonly total: number;
}

export interface StudioUserDirectoryRepository {
  list(input: {
    readonly query: string;
    readonly status: 'ALL' | StudioUserLifecycleStatus;
    readonly limit: number;
    readonly offset: number;
  }): Promise<StudioUserDirectoryPage>;
  find(
    ownerKind: 'anonymous' | 'user',
    ownerId: string,
  ): Promise<StudioUserDirectoryEntry | undefined>;
}

export interface ProfileRepository {
  find(owner: GrowthOwner, fingerprint: string): Promise<StageProfile | undefined>;
  findById(owner: GrowthOwner, profileId: string): Promise<StageProfile | undefined>;
  findByTriggerResult(owner: GrowthOwner, resultId: string): Promise<StageProfileV2 | undefined>;
  latest(owner: GrowthOwner, version: StageProfileVersion): Promise<StageProfile | undefined>;
  list(
    owner: GrowthOwner,
    input: {
      version?: StageProfileVersion;
      before?: { generatedAt: string; profileId: string };
      limit: number;
    },
  ): Promise<readonly StageProfile[]>;
  listSources(profileId: string): Promise<readonly string[]>;
  listTimelineFacts(
    owner: GrowthOwner,
    input: {
      before?: { occurredAt: string; key: string };
      limit: number;
    },
  ): Promise<
    readonly (
      | {
          kind: 'COMPLETION';
          key: string;
          occurredAt: string;
          attemptId: string;
          resultId: string;
          testFamilyId: string;
          testVersion: string;
          worldId: string;
          worldName: string;
          worldSlug: string | null;
          testSlug: string | null;
          identityName: string;
          isRetake: boolean;
        }
      | {
          kind: 'PROFILE';
          key: string;
          occurredAt: string;
          profile: StageProfileV2;
        }
      | {
          kind: 'CLAIM';
          key: string;
          occurredAt: string;
          claimId: string;
          claimedAttemptCount: number;
        }
    )[]
  >;
  append(profile: StageProfile): Promise<StageProfile>;
  count(): Promise<number>;
  versionDistribution(): Promise<readonly { version: string; count: number }[]>;
  confidenceDistribution(): Promise<readonly { confidence: string; count: number }[]>;
  coverageDistribution(): Promise<readonly { bucket: string; count: number }[]>;
  diagnostics(): Promise<{
    duplicateFingerprints: number;
    missingSources: number;
    orphanSources: number;
    ownerInconsistencies: number;
    usersWithRetakes: number;
    retakeCount: number;
    canonicalSelectionIssues: number;
    checkpointLinkageIssues: number;
  }>;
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
  readonly userDirectory: StudioUserDirectoryRepository;
  /** A transaction-scoped PostgreSQL advisory lock for deterministic multi-owner mutations. */
  lock(key: string): Promise<void>;
}
export interface GrowthUnitOfWork {
  run<T>(work: (repositories: GrowthRepositories) => Promise<T>): Promise<T>;
}
export interface GrowthPersistence {
  readonly unitOfWork: GrowthUnitOfWork;
  /** Read-only health probe. Implementations must not create or mutate application data. */
  ping(): Promise<void>;
  close(): Promise<void>;
}
