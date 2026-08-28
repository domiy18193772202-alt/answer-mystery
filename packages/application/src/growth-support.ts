import { createHash, randomUUID } from 'node:crypto';
import {
  GrowthApplicationError,
  type AnalyticsEventName,
  type GrowthOwner,
  type GrowthRepositories,
  type ProfileObservation,
} from '@answer-mystery/domain/growth';

export const growthId = () => randomUUID();
export const growthFingerprint = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function requireRequestId(value: string): void {
  if (!/^[A-Za-z0-9._:-]{16,128}$/.test(value)) throw new GrowthApplicationError('VALIDATION');
}
export async function requireGrowthOwner(
  tx: GrowthRepositories,
  owner: GrowthOwner,
  now: string,
): Promise<void> {
  if (owner.kind === 'user') {
    const user = await tx.identity.users.findByIdForUpdate(owner.id);
    if (user?.status !== 'active') throw new GrowthApplicationError('AUTH_REQUIRED');
  } else {
    const guest = await tx.identity.anonymousIdentities.findByIdForUpdate(owner.id);
    if (guest?.status !== 'active' || Date.parse(guest.expiresAt) <= Date.parse(now))
      throw new GrowthApplicationError('AUTH_REQUIRED');
  }
}
export function requireRegistered(owner: GrowthOwner): string {
  if (owner.kind !== 'user') throw new GrowthApplicationError('AUTH_REQUIRED');
  return owner.id;
}
export async function ownedObservations(
  tx: GrowthRepositories,
  owner: GrowthOwner,
): Promise<readonly ProfileObservation[]> {
  const attempts = (
    owner.kind === 'user'
      ? await tx.identity.testAttempts.findByUserOwner(owner.id)
      : await tx.identity.testAttempts.findByAnonymousOwner(owner.id)
  ).filter((attempt) => attempt.status === 'completed' && attempt.completedAt !== null);
  const snapshots = (
    await tx.identity.resultSnapshots.findByAttemptIds(attempts.map((attempt) => attempt.id))
  ).filter((snapshot) => snapshot.supersedesResultSnapshotId === null);
  const byAttempt = new Map(snapshots.map((snapshot) => [snapshot.attemptId, snapshot]));
  if (byAttempt.size !== snapshots.length || byAttempt.size !== attempts.length)
    throw new GrowthApplicationError('INVARIANT_FAILURE');
  return attempts
    .map((attempt) => ({ attempt, snapshot: byAttempt.get(attempt.id)! }))
    .sort(
      (a, b) =>
        a.attempt.completedAt!.localeCompare(b.attempt.completedAt!) ||
        a.attempt.id.localeCompare(b.attempt.id),
    );
}
export async function recordGrowthEvent(
  tx: GrowthRepositories,
  name: AnalyticsEventName,
  owner: GrowthOwner,
  sourceKey: string,
  now: string,
  context: { worldId?: string; testId?: string; version?: string; shareId?: string } = {},
): Promise<void> {
  await tx.analytics.append({
    id: growthId(),
    name,
    userId: owner.kind === 'user' ? owner.id : null,
    anonymousId: owner.kind === 'anonymous' ? owner.id : null,
    worldId: context.worldId ?? null,
    testId: context.testId ?? null,
    version: context.version ?? null,
    shareId: context.shareId ?? null,
    dedupeKey: growthFingerprint([name, sourceKey]),
    occurredAt: now,
  });
}
