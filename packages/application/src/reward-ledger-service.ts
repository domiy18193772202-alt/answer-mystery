import {
  GrowthApplicationError,
  type GrowthOwner,
  type GrowthRepositories,
  type GrowthUnitOfWork,
  type RewardLedgerEntry,
} from '@answer-mystery/domain/growth';
import { activeReferralRule } from '@answer-mystery/referrals';
import {
  growthId,
  recordGrowthEvent,
  requireGrowthOwner,
  requireRegistered,
  requireRequestId,
} from './growth-support';

export function energyBalance(entries: readonly RewardLedgerEntry[]): number {
  return entries.reduce((balance, entry) => balance + entry.amount, 0);
}
/** Caller holds the owner row lock; the database repeats the nonnegative and reversal guards. */
export async function appendReward(
  tx: GrowthRepositories,
  input: Omit<RewardLedgerEntry, 'id'>,
): Promise<RewardLedgerEntry> {
  if (
    !Number.isSafeInteger(input.amount) ||
    input.amount === 0 ||
    Math.abs(input.amount) > 2_147_483_647
  )
    throw new GrowthApplicationError('VALIDATION');
  if (
    (input.kind === 'EARN' && input.amount < 0) ||
    (input.kind === 'SPEND' && input.amount > 0) ||
    (input.kind !== 'REVERSAL' && input.reversesEntryId !== null)
  )
    throw new GrowthApplicationError('VALIDATION');
  requireRequestId(input.idempotencyKey);
  const prior = await tx.rewards.find(input.ownerId, input.idempotencyKey);
  if (prior) {
    if (
      prior.amount !== input.amount ||
      prior.sourceType !== input.sourceType ||
      prior.sourceId !== input.sourceId ||
      prior.kind !== input.kind ||
      prior.reversesEntryId !== input.reversesEntryId
    )
      throw new GrowthApplicationError('IDEMPOTENCY_CONFLICT');
    return prior;
  }
  const entries = await tx.rewards.list(input.ownerId);
  if (energyBalance(entries) + input.amount < 0)
    throw new GrowthApplicationError('INSUFFICIENT_ENERGY');
  if (input.kind === 'REVERSAL') {
    const original = entries.find((entry) => entry.id === input.reversesEntryId);
    if (
      !original ||
      original.kind === 'REVERSAL' ||
      original.amount !== -input.amount ||
      entries.some((entry) => entry.reversesEntryId === original.id)
    )
      throw new GrowthApplicationError('IDEMPOTENCY_CONFLICT');
  }
  const entry = await tx.rewards.append({ ...input, id: growthId() });
  await recordGrowthEvent(
    tx,
    input.amount > 0 ? 'reward_earned' : 'reward_spent',
    { kind: 'user', id: input.ownerId },
    entry.id,
    input.createdAt,
  );
  return entry;
}
export class RewardLedgerService {
  constructor(
    private readonly unitOfWork: GrowthUnitOfWork,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}
  async summary(owner: GrowthOwner) {
    const userId = requireRegistered(owner);
    return this.unitOfWork.run(async (tx) => {
      await requireGrowthOwner(tx, owner, this.now());
      const entries = await tx.rewards.list(userId);
      const rule = activeReferralRule(await tx.rewards.rules(), this.now());
      return {
        balance: energyBalance(entries),
        withdrawable: false as const,
        entries: [...entries].reverse(),
        referralReward: rule
          ? { amount: rule.amount, title: rule.title, perInviterLimit: rule.perInviterLimit }
          : null,
      };
    });
  }
}
