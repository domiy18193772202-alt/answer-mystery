import { createHash } from 'node:crypto';
import {
  AccountLifecyclePersistenceError,
  type AccountDeletionReceipt,
  type AccountLifecyclePersistence,
} from '@answer-mystery/domain/cloud-identity';
import type { Sql, TransactionSql } from 'postgres';

interface DeletionReceiptRow {
  readonly requestId: string;
  readonly completedAt: Date | string;
  readonly deletedAttemptCount: number;
  readonly deletedResultSnapshotCount: number;
  readonly revokedSessionCount: number;
}

function deletionId(userId: string, idempotencyKey: string): string {
  return `accountDeletion-${createHash('sha256')
    .update(`${userId}\u0000${idempotencyKey}`)
    .digest('hex')}`;
}

function deletedProviderSubject(identityId: string): string {
  return `deleted-${createHash('sha256').update(identityId).digest('hex')}`;
}

function deletedSharePublicCode(shareId: string): string {
  return createHash('sha256').update(`deleted-share-code\u0000${shareId}`).digest('base64url');
}

function deletedShareMarker(kind: 'request' | 'fingerprint', shareId: string): string {
  return `deleted-${kind}-${createHash('sha256')
    .update(`deleted-share-${kind}\u0000${shareId}`)
    .digest('hex')}`;
}

function receipt(row: DeletionReceiptRow, outcome: AccountDeletionReceipt['outcome']) {
  const completedAt =
    row.completedAt instanceof Date
      ? row.completedAt.toISOString()
      : new Date(row.completedAt).toISOString();
  return {
    requestId: row.requestId,
    state: 'ACCOUNT_DELETED' as const,
    outcome,
    completedAt,
    deletedAttemptCount: row.deletedAttemptCount,
    deletedResultSnapshotCount: row.deletedResultSnapshotCount,
    revokedSessionCount: row.revokedSessionCount,
  };
}

function errorCode(error: unknown): string {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current; depth += 1) {
    if (typeof current === 'object' && 'code' in current && current.code) {
      return String(current.code);
    }
    current = typeof current === 'object' && 'cause' in current ? current.cause : undefined;
  }
  return '';
}

function lifecycleFailure(error: unknown): never {
  if (error instanceof AccountLifecyclePersistenceError) throw error;
  const code = errorCode(error);
  if (code === '23505') throw new AccountLifecyclePersistenceError('IDEMPOTENCY_CONFLICT');
  if (/^(08|53|57|58)/.test(code) || code === 'ECONNREFUSED' || code === 'CONNECT_TIMEOUT') {
    throw new AccountLifecyclePersistenceError('PERSISTENCE_UNAVAILABLE');
  }
  throw error;
}

async function completedReceipt(
  sql: Sql | TransactionSql,
  authorityTokenHashes: readonly string[],
  idempotencyKey: string,
): Promise<AccountDeletionReceipt | undefined> {
  if (authorityTokenHashes.length === 0) return undefined;
  const rows = await sql<DeletionReceiptRow[]>`
    select
      id as "requestId",
      completed_at as "completedAt",
      deleted_attempt_count as "deletedAttemptCount",
      deleted_result_snapshot_count as "deletedResultSnapshotCount",
      revoked_session_count as "revokedSessionCount"
    from account_deletion_requests
    where authority_token_hash = any(${authorityTokenHashes})
      and idempotency_key = ${idempotencyKey}
      and status = 'completed'
    limit 1
  `;
  return rows[0] ? receipt(rows[0], 'already_deleted') : undefined;
}

export function createPostgresAccountLifecyclePersistence(
  client: Sql,
): AccountLifecyclePersistence {
  return {
    async findCompletedDeletion({ authorityTokenHashes, idempotencyKey }) {
      try {
        return await completedReceipt(client, authorityTokenHashes, idempotencyKey);
      } catch (error) {
        return lifecycleFailure(error);
      }
    },

    async deleteAccount(command) {
      try {
        return await client.begin(async (transaction) => {
          const raced = await completedReceipt(
            transaction,
            [command.authorityTokenHash],
            command.idempotencyKey,
          );
          if (raced) return raced;

          const authority = await transaction<
            { readonly sessionId: string; readonly identityId: string }[]
          >`
            select s.id as "sessionId", i.id as "identityId"
            from auth_session_credentials s
            join users u on u.id = s.user_id
            join auth_identities i on i.id = s.auth_identity_id and i.user_id = u.id
            where s.token_hash = ${command.authorityTokenHash}
              and s.user_id = ${command.userId}
              and s.auth_identity_id = ${command.authIdentityId}
              and s.revoked_at is null
              and s.expires_at > ${command.requestedAt}
              and u.status = 'active'
              and i.provider = ${command.provider}
              and i.disabled_at is null
            for update of s, u, i
          `;
          if (!authority[0]) throw new AccountLifecyclePersistenceError('AUTHORITY_INVALID');

          const requestId = deletionId(command.userId, command.idempotencyKey);
          const inserted = await transaction<{ readonly id: string }[]>`
            insert into account_deletion_requests (
              id, user_id, idempotency_key, authority_token_hash, request_fingerprint,
              status, requested_at, completed_at, deleted_attempt_count,
              deleted_result_snapshot_count, revoked_session_count
            ) values (
              ${requestId}, ${command.userId}, ${command.idempotencyKey},
              ${command.authorityTokenHash}, ${command.requestFingerprint}, 'requested',
              ${command.requestedAt}, null, 0, 0, 0
            )
            on conflict (authority_token_hash, idempotency_key) do nothing
            returning id
          `;
          if (inserted.length === 0) {
            const completed = await completedReceipt(
              transaction,
              [command.authorityTokenHash],
              command.idempotencyKey,
            );
            if (completed) return completed;
            throw new AccountLifecyclePersistenceError('IDEMPOTENCY_CONFLICT');
          }

          await transaction`select set_config('answer_mystery.account_deletion_user_id', ${command.userId}, true)`;
          await transaction`
            update users set status = 'deletion_requested' where id = ${command.userId}
          `;
          await transaction`
            update account_deletion_requests set status = 'pending' where id = ${requestId}
          `;
          await transaction`
            update users set status = 'deletion_pending' where id = ${command.userId}
          `;

          const claimedRows = await transaction<{ readonly id: string }[]>`
            select anonymous_identity_id as id
            from identity_claims
            where target_user_id = ${command.userId}
          `;
          const claimedAnonymousIds = claimedRows.map((row) => row.id);
          const attemptRows = await transaction<{ readonly id: string }[]>`
            select id from test_attempts where user_id = ${command.userId}
          `;
          const attemptIds = attemptRows.map((row) => row.id);
          const resultRows =
            attemptIds.length === 0
              ? []
              : await transaction<{ readonly id: string }[]>`
                  select id from result_snapshots where attempt_id = any(${attemptIds})
                `;
          const resultIds = resultRows.map((row) => row.id);
          const profileRows = await transaction<{ readonly id: string }[]>`
            select id from profile_snapshots
            where owner_id = ${command.userId}
              or anonymous_owner_id = any(${claimedAnonymousIds})
          `;
          const profileIds = profileRows.map((row) => row.id);
          const shareRows = await transaction<{ readonly id: string }[]>`
            select id from share_links
            where owner_id = ${command.userId}
              or anonymous_owner_id = any(${claimedAnonymousIds})
              or source_result_id = any(${resultIds})
              or source_profile_id = any(${profileIds})
          `;
          const shareIds = shareRows.map((row) => row.id);

          await transaction`
            update entitlements
            set revoked_at = coalesce(revoked_at, ${command.requestedAt})
            where owner_id = ${command.userId} and revoked_at is null
          `;
          await transaction`
            update orders
            set status = 'CANCELLED'
            where buyer_id = ${command.userId}
              and status in ('CREATED', 'PENDING_PAYMENT')
          `;
          await transaction`
            delete from analytics_events
            where user_id = ${command.userId}
              or anonymous_id = any(${claimedAnonymousIds})
              or share_id = any(${shareIds})
          `;
          await transaction`
            update referral_attributions
            set inviter_id = case when inviter_id = ${command.userId} then null else inviter_id end,
                invitee_id = case when invitee_id = ${command.userId} then null else invitee_id end,
                invitee_anonymous_id = case
                  when invitee_anonymous_id = any(${claimedAnonymousIds}) then null
                  else invitee_anonymous_id
                end,
                qualifying_attempt_id = case
                  when qualifying_attempt_id = any(${attemptIds}) then null
                  else qualifying_attempt_id
                end,
                redacted_at = ${command.requestedAt}
            where inviter_id = ${command.userId}
              or invitee_id = ${command.userId}
              or invitee_anonymous_id = any(${claimedAnonymousIds})
              or source_share_id = any(${shareIds})
              or qualifying_attempt_id = any(${attemptIds})
          `;
          for (const share of shareRows) {
            await transaction`
              update share_links
              set public_code = ${deletedSharePublicCode(share.id)},
                  owner_id = null,
                  anonymous_owner_id = null,
                  request_id = ${deletedShareMarker('request', share.id)},
                  fingerprint = ${deletedShareMarker('fingerprint', share.id)},
                  snapshot = ${JSON.stringify({ schemaVersion: 1, kind: 'RESULT' })}::jsonb,
                  source_result_id = null,
                  source_profile_id = null,
                  revoked_at = ${command.requestedAt}
              where id = ${share.id}
            `;
          }
          if (profileIds.length > 0 || resultIds.length > 0) {
            await transaction`
              delete from profile_sources
              where profile_id = any(${profileIds}) or result_id = any(${resultIds})
            `;
          }
          if (profileIds.length > 0) {
            await transaction`delete from profile_snapshots where id = any(${profileIds})`;
          }

          let deletedResultSnapshotCount = 0;
          if (attemptIds.length > 0) {
            for (;;) {
              const deleted = await transaction<{ readonly id: string }[]>`
                delete from result_snapshots parent
                where parent.attempt_id = any(${attemptIds})
                  and not exists (
                    select 1 from result_snapshots child
                    where child.supersedes_result_snapshot_id = parent.id
                  )
                returning parent.id
              `;
              if (deleted.length === 0) break;
              deletedResultSnapshotCount += deleted.length;
            }
            if (deletedResultSnapshotCount !== resultIds.length) {
              throw new Error('Account deletion could not remove every ResultSnapshot');
            }
            await transaction`delete from answers where attempt_id = any(${attemptIds})`;
            // Publication bindings are immutable when addressed directly. Deleting the owning
            // attempt removes its binding through the guarded ON DELETE CASCADE path instead.
            await transaction`delete from test_attempts where id = any(${attemptIds})`;
          }

          await transaction`
            delete from identity_claim_requests where target_user_id = ${command.userId}
          `;
          await transaction`delete from identity_claims where target_user_id = ${command.userId}`;
          if (claimedAnonymousIds.length > 0) {
            await transaction`
              delete from guest_session_credentials
              where anonymous_identity_id = any(${claimedAnonymousIds})
            `;
            await transaction`
              delete from anonymous_identities where id = any(${claimedAnonymousIds})
            `;
          }

          const revokedSessions = await transaction<{ readonly id: string }[]>`
            update auth_session_credentials
            set revoked_at = coalesce(revoked_at, ${command.requestedAt})
            where user_id = ${command.userId} and revoked_at is null
            returning id
          `;
          await transaction`
            delete from auth_session_credentials where user_id = ${command.userId}
          `;
          const identityRows = await transaction<{ readonly id: string }[]>`
            select id from auth_identities where user_id = ${command.userId} order by id
          `;
          if (identityRows.length > 0) {
            const identityIds = identityRows.map((row) => row.id);
            await transaction`
              delete from local_mock_credentials where auth_identity_id = any(${identityIds})
            `;
            await transaction`
              delete from web_credentials where auth_identity_id = any(${identityIds})
            `;
            for (const identity of identityRows) {
              await transaction`
                update auth_identities
                set provider_subject = ${deletedProviderSubject(identity.id)},
                    disabled_at = coalesce(disabled_at, ${command.requestedAt})
                where id = ${identity.id} and user_id = ${command.userId}
              `;
            }
          }
          await transaction`update users set status = 'deleted' where id = ${command.userId}`;
          const completedRows = await transaction<DeletionReceiptRow[]>`
            update account_deletion_requests
            set status = 'completed',
                completed_at = ${command.requestedAt},
                deleted_attempt_count = ${attemptIds.length},
                deleted_result_snapshot_count = ${deletedResultSnapshotCount},
                revoked_session_count = ${revokedSessions.length}
            where id = ${requestId}
            returning
              id as "requestId",
              completed_at as "completedAt",
              deleted_attempt_count as "deletedAttemptCount",
              deleted_result_snapshot_count as "deletedResultSnapshotCount",
              revoked_session_count as "revokedSessionCount"
          `;
          const completed = completedRows[0];
          if (!completed) throw new Error('Account deletion receipt was not completed');
          return receipt(completed, 'deleted');
        });
      } catch (error) {
        return lifecycleFailure(error);
      }
    },
  };
}
