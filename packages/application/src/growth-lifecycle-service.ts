import {
  GrowthApplicationError,
  type GrowthOwner,
  type ProfileCheckpointReason,
  type GrowthRepositories,
  type GrowthUnitOfWork,
} from '@answer-mystery/domain/growth';
import { activeReferralRule, isNewInvitee } from '@answer-mystery/referrals';
import { clientAnalyticsSchema } from '@answer-mystery/schemas';
import type { TestAttempt } from '@answer-mystery/domain/cloud-identity';
import type { PublishedContentService } from './published-content-service';
import { ownedObservations, recordGrowthEvent, requireGrowthOwner } from './growth-support';
import { appendReward } from './reward-ledger-service';
import { ProfileCheckpointService } from './profile-checkpoint-service';

async function recordAttempt(tx: GrowthRepositories, owner: GrowthOwner, attempt: TestAttempt) {
  const context = {
    worldId: attempt.worldId,
    testId: attempt.testId,
    version: attempt.testVersion,
  };
  await recordGrowthEvent(tx, 'test_started', owner, attempt.id, attempt.startedAt, context);
  const referral = await tx.referrals.findByVisitor(owner);
  const referred =
    referral &&
    referral.status !== 'REJECTED' &&
    Date.parse(attempt.startedAt) >= Date.parse(referral.attributedAt);
  if (referred)
    await recordGrowthEvent(tx, 'share_test_started', owner, attempt.id, attempt.startedAt, {
      ...context,
      shareId: referral.sourceShareId,
    });
  if (attempt.status === 'completed' && attempt.completedAt) {
    const canonical = (await tx.identity.resultSnapshots.findByAttemptId(attempt.id)).find(
      (entry) => entry.supersedesResultSnapshotId === null,
    );
    if (!canonical) throw new GrowthApplicationError('INVARIANT_FAILURE');
    await recordGrowthEvent(tx, 'test_completed', owner, attempt.id, attempt.completedAt, context);
    if (referred)
      await recordGrowthEvent(tx, 'share_test_completed', owner, attempt.id, attempt.completedAt, {
        ...context,
        shareId: referral.sourceShareId,
      });
    const sameFamily = (await ownedObservations(tx, owner)).filter(
      (observation) => observation.attempt.testId === attempt.testId,
    );
    if (sameFamily.length > 1)
      await recordGrowthEvent(
        tx,
        'retake_completed',
        owner,
        attempt.id,
        attempt.completedAt,
        context,
      );
    return canonical.id;
  }
  return null;
}

/** Replays durable Attempt/Claim facts; failure never alters their existing transaction or ownership contract. */
export class GrowthLifecycleService {
  constructor(
    private readonly unitOfWork: GrowthUnitOfWork,
    private readonly published: PublishedContentService,
    private readonly checkpoints: ProfileCheckpointService,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}
  async recordAttempt(owner: GrowthOwner, attemptId: string): Promise<void> {
    const triggerResultId = await this.unitOfWork.run(async (tx) => {
      await requireGrowthOwner(tx, owner, this.now());
      const attempt = await tx.identity.testAttempts.findById(attemptId);
      if (
        !attempt ||
        (owner.kind === 'user'
          ? attempt.userId !== owner.id
          : attempt.anonymousIdentityId !== owner.id)
      )
        throw new GrowthApplicationError('NOT_FOUND');
      return recordAttempt(tx, owner, attempt);
    });
    if (triggerResultId)
      await this.checkpoints.ensure(owner, 'RESULT_COMPLETED', { triggerResultId });
    if (owner.kind === 'user') await this.reconcileUser(owner.id);
  }
  async view(owner: GrowthOwner, input: unknown): Promise<void> {
    const parsed = clientAnalyticsSchema.safeParse(input);
    if (!parsed.success) throw new GrowthApplicationError('VALIDATION');
    const event = parsed.data;
    const world = event.worldSlug
      ? (await this.published.catalog()).find((entry) => entry.world.slug === event.worldSlug)
      : undefined;
    if (event.worldSlug && !world) throw new GrowthApplicationError('VALIDATION');
    await this.unitOfWork.run(async (tx) => {
      await requireGrowthOwner(tx, owner, this.now());
      await recordGrowthEvent(
        tx,
        event.name,
        owner,
        `${owner.kind}:${owner.id}:${event.requestId}`,
        this.now(),
        world
          ? {
              worldId: world.world.id,
              testId: world.test.id,
              version: String(world.publicationVersion),
            }
          : {},
      );
    });
  }
  async reconcileUser(
    userId: string,
    profileReason: ProfileCheckpointReason = 'RECONCILIATION',
  ): Promise<void> {
    await this.unitOfWork.run(async (tx) => {
      // Referral qualification can lock two users; serialize only this small cross-owner operation.
      await tx.lock('gate6:referrals');
      const now = this.now();
      await requireGrowthOwner(tx, { kind: 'user', id: userId }, now);
      const observations = await ownedObservations(tx, { kind: 'user', id: userId });
      for (const { attempt } of observations) {
        await recordAttempt(tx, { kind: 'user', id: userId }, attempt);
        if (attempt.originAnonymousIdentityId) {
          const claim = await tx.identity.identityClaims.findByAnonymousIdentity(
            attempt.originAnonymousIdentityId,
          );
          if (claim?.targetUserId === userId)
            await recordGrowthEvent(
              tx,
              'identity_claimed',
              { kind: 'user', id: userId },
              claim.id,
              claim.completedAt,
            );
        }
      }
      for (const referral of await tx.referrals.listForReconciliation(userId)) {
        if (referral.status !== 'ATTRIBUTED') continue;
        const share = await tx.shares.findById(referral.sourceShareId);
        if (!share) throw new GrowthApplicationError('INVARIANT_FAILURE');
        const inviterId =
          share.owner.kind === 'user'
            ? share.owner.id
            : (await tx.identity.identityClaims.findByAnonymousIdentity(share.owner.id))
                ?.targetUserId;
        const claim = referral.inviteeAnonymousId
          ? await tx.identity.identityClaims.findByAnonymousIdentity(referral.inviteeAnonymousId)
          : null;
        const inviteeId = referral.inviteeId ?? claim?.targetUserId;
        if (!inviteeId || !inviterId) continue;
        const user = await tx.identity.users.findById(inviteeId);
        if (user?.status !== 'active') continue;
        const prior = await tx.referrals.findByUser(inviteeId);
        const history = await ownedObservations(tx, { kind: 'user', id: inviteeId });
        const newUser = isNewInvitee(
          user.createdAt,
          referral.attributedAt,
          history.some(
            ({ attempt }) => Date.parse(attempt.completedAt!) < Date.parse(referral.attributedAt),
          ),
        );
        if (inviterId === inviteeId || (prior && prior.id !== referral.id) || !newUser) {
          await tx.referrals.save({ ...referral, status: 'REJECTED' });
          continue;
        }
        const qualifying = history.find(
          ({ attempt }) => Date.parse(attempt.startedAt) >= Date.parse(referral.attributedAt),
        );
        if (!qualifying) continue;
        const inviter = await tx.identity.users.findByIdForUpdate(inviterId);
        if (inviter?.status !== 'active') continue;
        const previousQualifications = await tx.referrals.countQualified(inviterId);
        await tx.referrals.save({
          ...referral,
          inviterId,
          inviteeId,
          status: 'QUALIFIED',
          qualifiedAt: now,
          qualifyingAttemptId: qualifying.attempt.id,
        });
        const context = {
          shareId: share.id,
          worldId: qualifying.attempt.worldId,
          testId: qualifying.attempt.testId,
          version: qualifying.attempt.testVersion,
        };
        await recordGrowthEvent(
          tx,
          'share_test_started',
          { kind: 'user', id: inviteeId },
          qualifying.attempt.id,
          qualifying.attempt.startedAt,
          context,
        );
        await recordGrowthEvent(
          tx,
          'share_test_completed',
          { kind: 'user', id: inviteeId },
          qualifying.attempt.id,
          qualifying.attempt.completedAt!,
          context,
        );
        await recordGrowthEvent(
          tx,
          'share_claimed',
          { kind: 'user', id: inviteeId },
          referral.id,
          claim?.completedAt ?? now,
          context,
        );
        await recordGrowthEvent(
          tx,
          'referral_qualified',
          { kind: 'user', id: inviteeId },
          referral.id,
          now,
          context,
        );
        const rule = activeReferralRule(await tx.rewards.rules(), now);
        if (rule && previousQualifications < rule.perInviterLimit)
          await appendReward(tx, {
            ownerId: inviterId,
            kind: 'EARN',
            amount: rule.amount,
            reason: `${rule.title} (${rule.id}@${rule.revision})`,
            sourceType: 'REFERRAL',
            sourceId: referral.id,
            idempotencyKey: `referral-${referral.id}`,
            reversesEntryId: null,
            createdAt: now,
          });
      }
    });
    await this.checkpoints.ensure({ kind: 'user', id: userId }, profileReason);
  }
}
