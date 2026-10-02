import type { StageProfileV1, StudioUserDirectoryEntry } from '../../packages/domain/src/growth';

/** Repository-shaped data: sensitive values must survive for Owner/Admin only. */
export const sensitiveUserEntry: StudioUserDirectoryEntry = {
  ownerKind: 'user',
  ownerId: 'user:scope-fixture',
  lifecycleStatus: 'REGISTERED',
  accountStatus: 'active',
  displayName: '客服范围测试用户',
  loginName: 'scope-fixture',
  firstSeenAt: '2026-10-01T00:00:00Z',
  registeredAt: '2026-10-01T01:00:00Z',
  lastActiveAt: '2026-10-02T00:00:00Z',
  completedWorldCount: 6,
  completedTestCount: 12,
  recentWorldName: '敏感世界',
  recentTestName: '敏感测评',
  recentIdentityName: '敏感测评身份',
  profileConfidence: 'PRIVATE_CONFIDENCE',
  energyBalance: 777,
  orderCount: 9,
  paidOrderCount: 4,
  invitedCount: 3,
  claimedGuestCount: 2,
};

export const sensitiveUserProfile: StageProfileV1 = {
  profileVersion: 'STAGE_PROFILE_V1',
  profileId: 'profile:scope-fixture',
  ownerId: sensitiveUserEntry.ownerId,
  ownerKind: 'user',
  generatedAt: sensitiveUserEntry.lastActiveAt,
  sourceFingerprint: 'fixture-fingerprint',
  sourceResultIds: ['result:scope-fixture'],
  completedTestCount: 12,
  exploredWorldCount: 6,
  dimensionObservationCount: 12,
  recentIdentities: [],
  worldDistribution: [],
  profileConfidence: 'ESTABLISHED',
  trendAvailability: 'AVAILABLE',
  globalDimensions: [],
};

export const supportSummaryKeys = [
  'ownerKind',
  'ownerId',
  'lifecycleStatus',
  'accountStatus',
  'displayName',
  'loginName',
  'firstSeenAt',
  'registeredAt',
  'lastActiveAt',
];
export const forbiddenSupportKeys = [
  'profileConfidence',
  'recentIdentityName',
  'energyBalance',
  'orderCount',
  'paidOrderCount',
];

export function responseKeys(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(responseKeys);
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, child]) => [key, ...responseKeys(child)]);
}
