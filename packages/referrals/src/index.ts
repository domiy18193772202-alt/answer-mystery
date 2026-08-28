import type { GrowthOwner, RewardRule } from '@answer-mystery/domain/growth';

export function sameIdentity(left: GrowthOwner, right: GrowthOwner): boolean {
  return left.kind === right.kind && left.id === right.id;
}
export function activeReferralRule(rules: readonly RewardRule[], at: string): RewardRule | null {
  return (
    rules.find(
      (rule) =>
        rule.active &&
        rule.event === 'REFERRAL_QUALIFIED' &&
        Date.parse(rule.startsAt) <= Date.parse(at) &&
        (rule.expiresAt === null || Date.parse(at) < Date.parse(rule.expiresAt)),
    ) ?? null
  );
}
/** A saved user must be new to the product at attribution, not an old account returning. */
export function isNewInvitee(
  createdAt: string,
  attributedAt: string,
  hasEarlierCompletedAttempt: boolean,
): boolean {
  return Date.parse(createdAt) >= Date.parse(attributedAt) && !hasEarlierCompletedAttempt;
}
