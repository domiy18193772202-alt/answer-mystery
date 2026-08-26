import type { AuthPrincipal } from '@answer-mystery/auth';
import {
  CloudIdentityRepositoryError,
  type CloudIdentityUnitOfWork,
  type ResultSnapshot,
  type TestAttempt,
} from '@answer-mystery/domain/cloud-identity';
import {
  userAttemptHistoryDtoSchema,
  userCollectionDtoSchema,
  type UserAttemptHistoryDto,
  type UserAttemptHistoryItemDto,
  type UserCollectionDto,
} from '@answer-mystery/schemas';
import { FORMAL_THREE_KINGDOMS_CONTENT } from './three-kingdoms';

export type UserArchiveErrorCode =
  'AUTH_REQUIRED' | 'ARCHIVE_INVARIANT_FAILURE' | 'PERSISTENCE_UNAVAILABLE';

export class UserArchiveApplicationError extends Error {
  readonly code: UserArchiveErrorCode;
  readonly retryable: boolean;

  constructor(code: UserArchiveErrorCode) {
    super(code === 'PERSISTENCE_UNAVAILABLE' ? 'Archive is temporarily unavailable' : code);
    this.name = 'UserArchiveApplicationError';
    this.code = code;
    this.retryable = code === 'PERSISTENCE_UNAVAILABLE';
  }
}

export interface UserArchiveService {
  getHistory(principal: AuthPrincipal | null): Promise<UserAttemptHistoryDto>;
  getCollection(principal: AuthPrincipal | null): Promise<UserCollectionDto>;
}

function archiveFailure(code: UserArchiveErrorCode): never {
  throw new UserArchiveApplicationError(code);
}

function canonicalSnapshotsByAttempt(
  snapshots: readonly ResultSnapshot[],
): ReadonlyMap<string, ResultSnapshot> {
  const canonical = new Map<string, ResultSnapshot>();
  for (const snapshot of snapshots) {
    if (snapshot.supersedesResultSnapshotId === null) {
      if (canonical.has(snapshot.attemptId)) archiveFailure('ARCHIVE_INVARIANT_FAILURE');
      canonical.set(snapshot.attemptId, snapshot);
    }
  }
  return canonical;
}

function isCompleted(attempt: TestAttempt): attempt is TestAttempt & { completedAt: string } {
  return attempt.status === 'completed' && attempt.completedAt !== null;
}

export function createUserArchiveService(unitOfWork: CloudIdentityUnitOfWork): UserArchiveService {
  async function history(principal: AuthPrincipal | null): Promise<UserAttemptHistoryDto> {
    if (!principal) archiveFailure('AUTH_REQUIRED');
    try {
      return await unitOfWork.run(async (repositories) => {
        const user = await repositories.users.findById(principal.userId);
        if (user?.status !== 'active') archiveFailure('AUTH_REQUIRED');
        const attempts = (await repositories.testAttempts.findByUserOwner(principal.userId))
          .filter(isCompleted)
          .sort((left, right) =>
            left.completedAt === right.completedAt
              ? right.id.localeCompare(left.id)
              : right.completedAt.localeCompare(left.completedAt),
          );
        const snapshots = canonicalSnapshotsByAttempt(
          await repositories.resultSnapshots.findByAttemptIds(
            attempts.map((attempt) => attempt.id),
          ),
        );
        const items: UserAttemptHistoryItemDto[] = attempts.map((attempt) => {
          const snapshot = snapshots.get(attempt.id);
          if (!snapshot) archiveFailure('ARCHIVE_INVARIANT_FAILURE');
          const content = snapshot.resultContentSnapshot;
          return {
            attemptId: attempt.id,
            worldId: attempt.worldId,
            worldName:
              content.worldName ??
              (attempt.worldId === FORMAL_THREE_KINGDOMS_CONTENT.versions.worldId
                ? FORMAL_THREE_KINGDOMS_CONTENT.world.displayName
                : attempt.worldId),
            testId: attempt.testId,
            ...(content.worldSlug ? { worldSlug: content.worldSlug } : {}),
            ...(content.testSlug ? { testSlug: content.testSlug } : {}),
            ...(content.testName ? { testName: content.testName } : {}),
            ...(content.publicationVersion
              ? { publicationVersion: content.publicationVersion }
              : {}),
            testVersion: attempt.testVersion,
            completedAt: attempt.completedAt,
            finalCharacterId: snapshot.finalCharacterId,
            displayName: snapshot.resultContentSnapshot.displayName,
            matchScore: snapshot.matchScore,
            fourKeywords: snapshot.resultContentSnapshot.fourKeywords,
            oneLineResult: snapshot.resultContentSnapshot.oneLineResult,
          };
        });
        return userAttemptHistoryDtoSchema.parse({
          total: items.length,
          exploredWorldCount: new Set(items.map((item) => item.worldId)).size,
          attempts: items,
        });
      });
    } catch (error) {
      if (error instanceof UserArchiveApplicationError) throw error;
      if (error instanceof CloudIdentityRepositoryError) {
        archiveFailure('PERSISTENCE_UNAVAILABLE');
      }
      archiveFailure('ARCHIVE_INVARIANT_FAILURE');
    }
  }

  return {
    getHistory: history,

    async getCollection(principal) {
      const archive = await history(principal);
      const aggregate = new Map<
        string,
        {
          characterId: string;
          displayName: string;
          worldId: string;
          worldName: string;
          worldSlug?: string;
          highestMatchScore: number;
          firstAcquiredAt: string;
          acquiredCount: number;
        }
      >();
      for (const attempt of archive.attempts) {
        const key = `${attempt.worldId}\u0000${attempt.finalCharacterId}`;
        const current = aggregate.get(key);
        if (!current) {
          aggregate.set(key, {
            characterId: attempt.finalCharacterId,
            displayName: attempt.displayName,
            worldId: attempt.worldId,
            worldName: attempt.worldName,
            ...(attempt.worldSlug ? { worldSlug: attempt.worldSlug } : {}),
            highestMatchScore: attempt.matchScore,
            firstAcquiredAt: attempt.completedAt,
            acquiredCount: 1,
          });
        } else {
          current.highestMatchScore = Math.max(current.highestMatchScore, attempt.matchScore);
          current.firstAcquiredAt =
            attempt.completedAt < current.firstAcquiredAt
              ? attempt.completedAt
              : current.firstAcquiredAt;
          current.acquiredCount += 1;
        }
      }
      const entries = [...aggregate.values()].sort((left, right) =>
        left.firstAcquiredAt === right.firstAcquiredAt
          ? left.characterId.localeCompare(right.characterId)
          : left.firstAcquiredAt.localeCompare(right.firstAcquiredAt),
      );
      return userCollectionDtoSchema.parse({ totalIdentities: entries.length, entries });
    },
  };
}
