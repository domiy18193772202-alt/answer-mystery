import { randomBytes } from 'node:crypto';
import {
  GrowthApplicationError,
  type GrowthOwner,
  type GrowthUnitOfWork,
  type PublicShareSnapshot,
  type ShareLink,
} from '@answer-mystery/domain/growth';
import { sameIdentity } from '@answer-mystery/referrals';
import {
  publicShareSnapshotSchema,
  shareCodeSchema,
  shareCreateSchema,
  type ShareCreateInput,
} from '@answer-mystery/schemas';
import type { PublishedContentService } from './published-content-service';
import { isSafeAssetUrl } from './asset-url-security';
import {
  growthFingerprint,
  growthId,
  recordGrowthEvent,
  requireGrowthOwner,
} from './growth-support';

export class SharingService {
  constructor(
    private readonly unitOfWork: GrowthUnitOfWork,
    private readonly published: PublishedContentService,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}
  async create(
    owner: GrowthOwner,
    input: ShareCreateInput,
  ): Promise<{ code: string; snapshot: PublicShareSnapshot }> {
    const parsed = shareCreateSchema.safeParse(input);
    if (!parsed.success) throw new GrowthApplicationError('VALIDATION');
    const command = parsed.data;
    const world =
      command.kind === 'WORLD'
        ? (await this.published.catalog()).find((entry) => entry.world.slug === command.worldSlug)
        : null;
    if (command.kind === 'WORLD' && !world) throw new GrowthApplicationError('NOT_FOUND');
    return this.unitOfWork.run(async (tx) => {
      const now = this.now();
      await requireGrowthOwner(tx, owner, now);
      const fingerprint = growthFingerprint(command);
      const existing = await tx.shares.findByRequest(owner, command.requestId);
      if (existing) {
        if (existing.fingerprint !== fingerprint)
          throw new GrowthApplicationError('IDEMPOTENCY_CONFLICT');
        return {
          code: existing.publicCode,
          snapshot: publicShareSnapshotSchema.parse(existing.snapshot),
        };
      }
      let snapshot: PublicShareSnapshot = {
        schemaVersion: 1,
        kind: command.kind,
        brand: '答案秘境',
        worldName: null,
        worldSlug: null,
        testSlug: null,
        identityName: null,
        description: '每一次选择，留下一种此刻的自己。',
        image: null,
        cta: '在不同世界里，发现不同侧面的自己',
      };
      let sourceResultId: string | null = null;
      if (world)
        snapshot = {
          ...snapshot,
          worldName: world.world.name,
          worldSlug: world.world.slug,
          testSlug: world.test.slug,
          description: world.world.shortDescription,
          image:
            world.world.coverAsset && isSafeAssetUrl(world.world.coverAsset)
              ? world.world.coverAsset
              : null,
          cta: '看看你在这个世界是谁',
        };
      if (command.kind === 'RESULT' || command.kind === 'IDENTITY') {
        const attempt = await tx.identity.testAttempts.findById(command.attemptId);
        const owned =
          attempt &&
          (owner.kind === 'user'
            ? attempt.userId === owner.id
            : attempt.anonymousIdentityId === owner.id);
        if (!attempt || !owned || attempt.status !== 'completed')
          throw new GrowthApplicationError('NOT_FOUND');
        const result = (await tx.identity.resultSnapshots.findByAttemptId(attempt.id)).find(
          (entry) => entry.supersedesResultSnapshotId === null,
        );
        if (!result) throw new GrowthApplicationError('INVARIANT_FAILURE');
        const content = result.resultContentSnapshot;
        sourceResultId = result.id;
        snapshot = {
          ...snapshot,
          worldName: content.worldName ?? null,
          worldSlug: content.worldSlug ?? null,
          testSlug: content.testSlug ?? null,
          identityName: content.displayName,
          description: content.oneLineResult,
          image:
            content.portraitAsset && isSafeAssetUrl(content.portraitAsset)
              ? content.portraitAsset
              : null,
          cta: '看看你在这个世界是谁',
        };
      }
      snapshot = publicShareSnapshotSchema.parse(snapshot);
      const share: ShareLink = {
        id: growthId(),
        publicCode: randomBytes(32).toString('base64url'),
        owner,
        requestId: command.requestId,
        fingerprint,
        snapshot,
        sourceResultId,
        createdAt: now,
      };
      await tx.shares.create(share);
      await recordGrowthEvent(tx, 'share_created', owner, share.id, now, { shareId: share.id });
      return { code: share.publicCode, snapshot };
    });
  }
  async publicSnapshot(code: string): Promise<PublicShareSnapshot> {
    if (!shareCodeSchema.safeParse(code).success) throw new GrowthApplicationError('NOT_FOUND');
    return this.unitOfWork.run(async (tx) => {
      const share = await tx.shares.findByCode(code);
      if (!share) throw new GrowthApplicationError('NOT_FOUND');
      return publicShareSnapshotSchema.parse(share.snapshot);
    });
  }
  async open(
    owner: GrowthOwner,
    code: string,
  ): Promise<{ attribution: 'attributed' | 'already_attributed' | 'not_eligible' }> {
    if (!shareCodeSchema.safeParse(code).success) throw new GrowthApplicationError('NOT_FOUND');
    return this.unitOfWork.run(async (tx) => {
      await tx.lock('gate6:referrals');
      const now = this.now();
      await requireGrowthOwner(tx, owner, now);
      const share = await tx.shares.findByCode(code);
      if (!share) throw new GrowthApplicationError('NOT_FOUND');
      const inviterId =
        share.owner.kind === 'user'
          ? share.owner.id
          : ((await tx.identity.identityClaims.findByAnonymousIdentity(share.owner.id))
              ?.targetUserId ?? null);
      if (sameIdentity(owner, share.owner) || (owner.kind === 'user' && inviterId === owner.id))
        return { attribution: 'not_eligible' };
      const source = `${share.id}:${owner.kind}:${owner.id}`;
      await recordGrowthEvent(tx, 'share_opened', owner, source, now, { shareId: share.id });
      await recordGrowthEvent(tx, 'share_landing_viewed', owner, source, now, {
        shareId: share.id,
      });
      await recordGrowthEvent(tx, 'landing_view', owner, `share:${source}`, now, {
        shareId: share.id,
      });
      const existing = await tx.referrals.findByVisitor(owner);
      if (existing) {
        if (existing.sourceShareId !== share.id)
          throw new GrowthApplicationError('REFERRAL_CONFLICT');
        return { attribution: 'already_attributed' };
      }
      // Existing registered accounts and guests who have already completed a test are not new invitees.
      if (
        owner.kind === 'user' ||
        (await tx.identity.testAttempts.findByAnonymousOwner(owner.id)).some(
          (attempt) => attempt.status === 'completed',
        )
      )
        return { attribution: 'not_eligible' };
      await tx.referrals.save({
        id: growthId(),
        sourceShareId: share.id,
        inviterId,
        inviteeAnonymousId: owner.id,
        inviteeId: null,
        attributedAt: now,
        qualifiedAt: null,
        qualifyingAttemptId: null,
        status: 'ATTRIBUTED',
      });
      return { attribution: 'attributed' };
    });
  }
}
