import type {
  GrowthOwner,
  GrowthRepositories,
  GrowthUnitOfWork,
  StageProfile,
  StageProfileV2,
  StudioUserDirectoryEntry,
} from '@answer-mystery/domain/growth';
import {
  hasPermission,
  LEGACY_PERMISSION_TARGETS,
  type StudioActor,
  type StudioPermission,
} from '@answer-mystery/domain/studio-authoring';
import { StudioApplicationError } from './studio-errors';

export interface StudioUserDirectoryQuery {
  readonly query?: string;
  readonly status?: 'ALL' | 'GUEST' | 'REGISTERED';
  readonly limit?: number;
  readonly offset?: number;
}

export interface StudioUserProfileSummary {
  readonly available: boolean;
  readonly exploredWorldCount: number;
  readonly completedTestFamilyCount: number;
  readonly profileConfidence: string | null;
  readonly recentIdentities: readonly { worldName: string; displayName: string }[];
  readonly overallChange: string | null;
  readonly checkpointCount: number;
  readonly generatedAt: string | null;
}

export type StudioUserLifecycleEvent =
  | {
      readonly type: 'FIRST_SEEN' | 'REGISTERED';
      readonly id: string;
      readonly occurredAt: string;
    }
  | {
      readonly type: 'TEST_COMPLETED' | 'RETAKE';
      readonly id: string;
      readonly occurredAt: string;
      readonly attemptId: string;
      readonly worldName: string;
      readonly identityName: string;
      readonly testVersion: string;
    }
  | {
      readonly type: 'PROFILE_CHECKPOINT';
      readonly id: string;
      readonly occurredAt: string;
      readonly profileId: string;
      readonly reason: string;
      readonly overallChange: string;
    }
  | {
      readonly type: 'CLAIM_CONTINUITY';
      readonly id: string;
      readonly occurredAt: string;
      readonly claimedAttemptCount: number;
    }
  | {
      readonly type: 'REWARD' | 'ORDER';
      readonly id: string;
      readonly occurredAt: string;
      readonly label: string;
      readonly value: number;
      readonly status: string;
    };

export interface StudioUserDetail {
  readonly summary: StudioUserDirectoryEntry;
  readonly profile: StudioUserProfileSummary;
  readonly lifecycle: readonly StudioUserLifecycleEvent[];
  readonly rewards: readonly {
    id: string;
    kind: string;
    amount: number;
    reason: string;
    createdAt: string;
  }[];
  readonly orders: readonly {
    id: string;
    title: string;
    amountCents: number;
    currency: 'CNY';
    status: string;
    createdAt: string;
  }[];
  readonly entitlements: readonly {
    id: string;
    type: string;
    resourceId: string;
    startsAt: string;
    expiresAt: string | null;
    revokedAt: string | null;
  }[];
  readonly privacy: {
    readonly answersExposed: false;
    readonly credentialsExposed: false;
    readonly sessionSecretsExposed: false;
  };
}

export type SupportUserSummaryDto = Pick<
  StudioUserDirectoryEntry,
  | 'ownerKind'
  | 'ownerId'
  | 'lifecycleStatus'
  | 'accountStatus'
  | 'displayName'
  | 'loginName'
  | 'firstSeenAt'
  | 'registeredAt'
  | 'lastActiveAt'
>;
export type StudioUserSummaryDto = SupportUserSummaryDto & Partial<StudioUserDirectoryEntry>;
export type StudioUserDetailDto = Omit<StudioUserDetail, 'summary' | 'profile'> & {
  readonly summary: StudioUserSummaryDto;
  readonly profile: Omit<StudioUserProfileSummary, 'profileConfidence'> & {
    readonly profileConfidence?: string | null;
  };
};

/** Construct the Support DTO from an explicit whitelist; never copy the source object. */
export function supportUserSummaryDto(entry: StudioUserDirectoryEntry): SupportUserSummaryDto {
  return {
    ownerKind: entry.ownerKind,
    ownerId: entry.ownerId,
    lifecycleStatus: entry.lifecycleStatus,
    accountStatus: entry.accountStatus,
    displayName: entry.displayName,
    loginName: entry.loginName,
    firstSeenAt: entry.firstSeenAt,
    registeredAt: entry.registeredAt,
    lastActiveAt: entry.lastActiveAt,
  };
}

async function authorize(
  tx: GrowthRepositories,
  actor: StudioActor,
  permission: StudioPermission,
): Promise<void> {
  const admin = await tx.studio.findAdminById(actor.id);
  if (
    !admin ||
    admin.status !== 'active' ||
    admin.role !== actor.role ||
    !hasPermission(
      admin,
      LEGACY_PERMISSION_TARGETS[permission].resource,
      LEGACY_PERMISSION_TARGETS[permission].action,
      LEGACY_PERMISSION_TARGETS[permission].scope,
    )
  ) {
    throw new StudioApplicationError('PERMISSION_DENIED', '当前管理员没有查看这些用户信息的权限。');
  }
}

function validatedQuery(input: StudioUserDirectoryQuery) {
  const query = (input.query ?? '').trim().toLowerCase();
  const status = input.status ?? 'ALL';
  const limit = input.limit ?? 30;
  const offset = input.offset ?? 0;
  if (
    query.length > 80 ||
    !['ALL', 'GUEST', 'REGISTERED'].includes(status) ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    !Number.isInteger(offset) ||
    offset < 0
  ) {
    throw new StudioApplicationError('VALIDATION_FAILED', '用户筛选条件不正确。');
  }
  return { query, status, limit, offset } as const;
}

function profileSummary(
  profile: StageProfile | undefined,
  checkpointCount: number,
): StudioUserProfileSummary {
  if (!profile) {
    return {
      available: false,
      exploredWorldCount: 0,
      completedTestFamilyCount: 0,
      profileConfidence: null,
      recentIdentities: [],
      overallChange: null,
      checkpointCount,
      generatedAt: null,
    };
  }
  if (profile.profileVersion === 'STAGE_PROFILE_V2') {
    const v2: StageProfileV2 = profile;
    return {
      available: true,
      exploredWorldCount: v2.exploredWorldCount,
      completedTestFamilyCount: v2.completedTestFamilyCount,
      profileConfidence: v2.profileConfidence,
      recentIdentities: v2.recentIdentities.map(({ worldName, displayName }) => ({
        worldName,
        displayName,
      })),
      overallChange: v2.overallChange,
      checkpointCount,
      generatedAt: v2.generatedAt,
    };
  }
  return {
    available: true,
    exploredWorldCount: profile.exploredWorldCount,
    completedTestFamilyCount: profile.completedTestCount,
    profileConfidence: profile.profileConfidence,
    recentIdentities: profile.recentIdentities.map(({ worldName, displayName }) => ({
      worldName,
      displayName,
    })),
    overallChange: null,
    checkpointCount,
    generatedAt: profile.generatedAt,
  };
}

export class StudioUserDirectoryService {
  constructor(private readonly unitOfWork: GrowthUnitOfWork) {}

  async list(actor: StudioActor, input: StudioUserDirectoryQuery = {}) {
    const parsed = validatedQuery(input);
    return this.unitOfWork.run(async (tx) => {
      await authorize(tx, actor, 'VIEW_USERS');
      const page = await tx.userDirectory.list(parsed);
      if (hasPermission(actor, 'USER', 'READ', 'ALL')) return page;
      return { entries: page.entries.map(supportUserSummaryDto), total: page.total };
    });
  }

  async detail(
    actor: StudioActor,
    ownerKind: 'anonymous' | 'user',
    ownerId: string,
  ): Promise<StudioUserDetailDto> {
    if (!['anonymous', 'user'].includes(ownerKind) || ownerId.length < 1 || ownerId.length > 200) {
      throw new StudioApplicationError('VALIDATION_FAILED', '用户标识不正确。');
    }
    return this.unitOfWork.run(async (tx) => {
      await authorize(tx, actor, 'VIEW_USER_LIFECYCLE');
      const summary = await tx.userDirectory.find(ownerKind, ownerId);
      if (!summary) throw new StudioApplicationError('NOT_FOUND', '没有找到这条用户记录。');

      const owner: GrowthOwner = { kind: ownerKind, id: ownerId };
      const facts = await tx.profiles.listTimelineFacts(owner, { limit: 200 });
      const profiles = await tx.profiles.list(owner, { version: 'STAGE_PROFILE_V2', limit: 200 });
      const latestProfile = profiles[0] ?? (await tx.profiles.latest(owner, 'STAGE_PROFILE_V1'));
      const rewards = ownerKind === 'user' ? await tx.rewards.list(ownerId) : [];
      const orders = ownerKind === 'user' ? await tx.commerce.orders(ownerId) : [];
      const entitlements = ownerKind === 'user' ? await tx.commerce.entitlements(ownerId) : [];

      const identityEvents: StudioUserLifecycleEvent[] = [
        {
          type: 'FIRST_SEEN',
          id: `first-seen:${ownerKind}:${ownerId}`,
          occurredAt: summary.firstSeenAt,
        },
      ];
      if (summary.registeredAt) {
        identityEvents.push({
          type: 'REGISTERED',
          id: `registered:${ownerId}`,
          occurredAt: summary.registeredAt,
        });
      }
      const lifecycle: StudioUserLifecycleEvent[] = [
        ...identityEvents,
        ...facts.map((fact): StudioUserLifecycleEvent => {
          if (fact.kind === 'COMPLETION') {
            return {
              type: fact.isRetake ? 'RETAKE' : 'TEST_COMPLETED',
              id: fact.key,
              occurredAt: fact.occurredAt,
              attemptId: fact.attemptId,
              worldName: fact.worldName,
              identityName: fact.identityName,
              testVersion: fact.testVersion,
            };
          }
          if (fact.kind === 'PROFILE') {
            return {
              type: 'PROFILE_CHECKPOINT',
              id: fact.key,
              occurredAt: fact.occurredAt,
              profileId: fact.profile.profileId,
              reason: fact.profile.checkpointReason,
              overallChange: fact.profile.overallChange,
            };
          }
          return {
            type: 'CLAIM_CONTINUITY',
            id: fact.key,
            occurredAt: fact.occurredAt,
            claimedAttemptCount: fact.claimedAttemptCount,
          };
        }),
        ...rewards.map((reward): StudioUserLifecycleEvent => ({
          type: 'REWARD',
          id: `reward:${reward.id}`,
          occurredAt: reward.createdAt,
          label: reward.reason,
          value: reward.amount,
          status: reward.kind,
        })),
        ...orders.map((order): StudioUserLifecycleEvent => ({
          type: 'ORDER',
          id: `order:${order.id}`,
          occurredAt: order.createdAt,
          label: order.productSnapshot.title,
          value: order.amountCents,
          status: order.status,
        })),
      ].sort(
        (left, right) =>
          right.occurredAt.localeCompare(left.occurredAt) || right.id.localeCompare(left.id),
      );

      return scopeStudioUserDetail(actor, {
        summary,
        profile: profileSummary(latestProfile, profiles.length),
        lifecycle,
        rewards: rewards.map(({ id, kind, amount, reason, createdAt }) => ({
          id,
          kind,
          amount,
          reason,
          createdAt,
        })),
        orders: orders.map(({ id, productSnapshot, amountCents, currency, status, createdAt }) => ({
          id,
          title: productSnapshot.title,
          amountCents,
          currency,
          status,
          createdAt,
        })),
        entitlements: entitlements.map(
          ({ id, type, resourceId, startsAt, expiresAt, revokedAt }) => ({
            id,
            type,
            resourceId,
            startsAt,
            expiresAt,
            revokedAt,
          }),
        ),
        privacy: {
          answersExposed: false,
          credentialsExposed: false,
          sessionSecretsExposed: false,
        },
      });
    });
  }
}

export function scopeStudioUserDetail(
  actor: StudioActor,
  detail: StudioUserDetail,
): StudioUserDetailDto {
  if (hasPermission(actor, 'USER', 'READ', 'ALL')) return detail;
  return {
    summary: supportUserSummaryDto(detail.summary),
    profile: {
      available: false,
      exploredWorldCount: 0,
      completedTestFamilyCount: 0,
      recentIdentities: [],
      overallChange: null,
      checkpointCount: 0,
      generatedAt: null,
    },
    lifecycle: detail.lifecycle.flatMap((event): StudioUserLifecycleEvent[] => {
      if (event.type === 'FIRST_SEEN' || event.type === 'REGISTERED')
        return [{ type: event.type, id: event.id, occurredAt: event.occurredAt }];
      if (event.type === 'CLAIM_CONTINUITY')
        return [
          {
            type: event.type,
            id: event.id,
            occurredAt: event.occurredAt,
            claimedAttemptCount: event.claimedAttemptCount,
          },
        ];
      return [];
    }),
    rewards: [],
    orders: [],
    entitlements: detail.entitlements.map((entry) => ({
      id: entry.id,
      type: entry.type,
      resourceId: entry.resourceId,
      startsAt: entry.startsAt,
      expiresAt: entry.expiresAt,
      revokedAt: entry.revokedAt,
    })),
    privacy: {
      answersExposed: false,
      credentialsExposed: false,
      sessionSecretsExposed: false,
    },
  };
}
