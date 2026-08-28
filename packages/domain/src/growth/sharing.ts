import type { GrowthOwner } from './profile';

export type ShareKind = 'WORLD' | 'RESULT' | 'IDENTITY' | 'PRODUCT';
/** Deliberate allowlist. Never serialize a ResultSnapshot into a public response. */
export interface PublicShareSnapshot {
  readonly schemaVersion: 1;
  readonly kind: ShareKind;
  readonly brand: '答案秘境';
  readonly worldName: string | null;
  readonly worldSlug: string | null;
  readonly testSlug: string | null;
  readonly identityName: string | null;
  readonly description: string;
  readonly image: string | null;
  readonly cta: '看看你在这个世界是谁' | '在不同世界里，发现不同侧面的自己';
}
export interface ShareLink {
  readonly id: string;
  readonly publicCode: string;
  readonly owner: GrowthOwner;
  readonly requestId: string;
  readonly fingerprint: string;
  readonly snapshot: PublicShareSnapshot;
  readonly sourceResultId: string | null;
  readonly createdAt: string;
}
export interface ReferralAttribution {
  readonly id: string;
  readonly sourceShareId: string;
  readonly inviterId: string | null;
  readonly inviteeAnonymousId: string | null;
  readonly inviteeId: string | null;
  readonly attributedAt: string;
  readonly qualifiedAt: string | null;
  readonly qualifyingAttemptId: string | null;
  readonly status: 'ATTRIBUTED' | 'QUALIFIED' | 'REJECTED';
}
export type RewardEvent =
  'REFERRAL_QUALIFIED' | 'IDENTITY_BOUND' | 'PURCHASE' | 'CAMPAIGN' | 'OFFICIAL_GIFT';
export interface RewardRule {
  readonly id: string;
  readonly title: string;
  readonly event: RewardEvent;
  readonly amount: number;
  readonly active: boolean;
  readonly startsAt: string;
  readonly expiresAt: string | null;
  readonly perInviterLimit: number;
  readonly revision: number;
  readonly updatedAt: string;
}
export interface RewardLedgerEntry {
  readonly id: string;
  readonly ownerId: string;
  readonly kind: 'EARN' | 'SPEND' | 'REVERSAL' | 'EXPIRE' | 'ADJUST';
  readonly amount: number;
  readonly reason: string;
  readonly sourceType: 'REFERRAL' | 'REDEMPTION' | 'REVERSAL' | 'OFFICIAL_GIFT' | 'EXPIRY';
  readonly sourceId: string;
  readonly idempotencyKey: string;
  readonly reversesEntryId: string | null;
  readonly createdAt: string;
}
