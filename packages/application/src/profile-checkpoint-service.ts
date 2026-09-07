import {
  GrowthApplicationError,
  type GrowthOwner,
  type GrowthUnitOfWork,
  type ProfileCatalogEntry,
  type ProfileCheckpointReason,
  type StageProfileV2,
} from '@answer-mystery/domain/growth';
import type { PublishedContentService } from './published-content-service';
import {
  growthFingerprint,
  ownedObservations,
  recordGrowthEvent,
  requireGrowthOwner,
} from './growth-support';
import { aggregateStageProfileV2 } from './stage-profile-v2';

export async function profileCatalog(
  published: PublishedContentService,
): Promise<readonly ProfileCatalogEntry[]> {
  return (await published.catalog()).map((entry, sortOrder) => ({
    worldId: entry.world.id,
    worldSlug: entry.world.slug,
    worldName: entry.world.name,
    testFamilyId: entry.test.id,
    testSlug: entry.test.slug,
    sortOrder,
  }));
}

export class ProfileCheckpointService {
  constructor(
    private readonly unitOfWork: GrowthUnitOfWork,
    private readonly published: PublishedContentService,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}

  async ensure(
    owner: GrowthOwner,
    requestedReason: ProfileCheckpointReason,
    context: { readonly triggerResultId?: string | null } = {},
  ): Promise<StageProfileV2> {
    const catalog = await profileCatalog(this.published);
    return this.unitOfWork.run(async (tx) => {
      await tx.lock(`gate8:profile:${owner.kind}:${growthFingerprint(owner.id)}`);
      const generatedAt = this.now();
      await requireGrowthOwner(tx, owner, generatedAt);
      const observations = await ownedObservations(tx, owner);
      if (
        context.triggerResultId &&
        !observations.some((observation) => observation.snapshot.id === context.triggerResultId)
      )
        throw new GrowthApplicationError('INVARIANT_FAILURE');
      // Baseline migration fixtures intentionally load the pre-Gate-8 repository adapter.
      // It can project the current profile, but it must not pretend to persist V2 history.
      const supportsCheckpointHistory = typeof tx.profiles.latest === 'function';
      const latest = supportsCheckpointHistory
        ? await tx.profiles.latest(owner, 'STAGE_PROFILE_V2')
        : undefined;
      const previous = latest?.profileVersion === 'STAGE_PROFILE_V2' ? latest : null;
      const checkpointReason: ProfileCheckpointReason =
        !previous && observations.length > 0 && requestedReason === 'RECONCILIATION'
          ? 'LEGACY_BASELINE'
          : requestedReason;
      const candidate = aggregateStageProfileV2({
        owner,
        observations,
        catalog,
        generatedAt,
        checkpointReason,
        triggerResultId: context.triggerResultId ?? null,
        previous,
      });
      if (!observations.length || !supportsCheckpointHistory) return candidate;
      const existing = await tx.profiles.find(owner, candidate.sourceFingerprint);
      if (existing) {
        if (existing.profileVersion !== 'STAGE_PROFILE_V2')
          throw new GrowthApplicationError('INVARIANT_FAILURE');
        return existing;
      }
      const appended = await tx.profiles.append(candidate);
      if (appended.profileVersion !== 'STAGE_PROFILE_V2')
        throw new GrowthApplicationError('INVARIANT_FAILURE');
      await recordGrowthEvent(
        tx,
        'profile_checkpoint_created',
        owner,
        appended.profileId,
        appended.generatedAt,
      );
      return appended;
    });
  }
}
