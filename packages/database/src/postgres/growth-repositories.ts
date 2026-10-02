import { and, count, desc, eq, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type {
  AnalyticsEvent,
  GrowthOwner,
  GrowthRepositories,
  ReferralAttribution,
  RewardLedgerEntry,
  RewardRule,
  ShareLink,
} from '@answer-mystery/domain/growth';
import type { ResultContentSnapshotV1 } from '@answer-mystery/domain/cloud-identity';
import {
  createPostgresCloudIdentityRepositories,
  type Gate3cPostgresDatabase,
} from './repositories';
import {
  createPostgresStudioRepositories,
  type StudioPostgresDatabase,
} from './studio-repositories';
import { answerMysterySchema, identityClaims, resultSnapshots, testAttempts } from './schema';
import {
  analyticsEvents,
  growthSchema,
  profileSnapshots,
  profileSources,
  referralAttributions,
  rewardLedger,
  rewardRules,
  shareLinks,
} from './growth-schema';
import { createGrowthCommerceRepository } from './growth-commerce-repositories';
import { createStudioUserDirectoryRepository } from './studio-user-directory-repository';

export const growthDatabaseSchema = { ...answerMysterySchema, ...growthSchema };
export type GrowthDatabase = PostgresJsDatabase<typeof growthDatabaseSchema>;
/** Drizzle validates row types; this boundary converts Date columns to domain UTC instants. */
export function growthModel<T>(row: unknown): T {
  return JSON.parse(JSON.stringify(row)) as T;
}

const shareOwner = (owner: GrowthOwner) =>
  owner.kind === 'user'
    ? eq(shareLinks.ownerId, owner.id)
    : eq(shareLinks.anonymousOwnerId, owner.id);
const profileOwner = (owner: GrowthOwner) =>
  owner.kind === 'user'
    ? eq(profileSnapshots.ownerId, owner.id)
    : eq(profileSnapshots.anonymousOwnerId, owner.id);
const beforeTimeline = (
  occurredAt: Parameters<typeof lt>[0],
  key: ReturnType<typeof sql<string>>,
  before?: { occurredAt: string; key: string },
) =>
  before
    ? or(
        lt(occurredAt, new Date(before.occurredAt)),
        and(eq(occurredAt, new Date(before.occurredAt)), sql`${key} < ${before.key}`),
      )
    : undefined;
function shareModel(row: typeof shareLinks.$inferSelect): ShareLink {
  return {
    id: row.id,
    publicCode: row.publicCode,
    owner: { kind: row.ownerId ? 'user' : 'anonymous', id: row.ownerId ?? row.anonymousOwnerId! },
    requestId: row.requestId,
    fingerprint: row.fingerprint,
    snapshot: row.snapshot,
    sourceResultId: row.sourceResultId,
    sourceProfileId: row.sourceProfileId,
    createdAt: row.createdAt.toISOString(),
  };
}

export function createGrowthRepositories(db: GrowthDatabase): GrowthRepositories {
  return {
    identity: createPostgresCloudIdentityRepositories(db as unknown as Gate3cPostgresDatabase),
    studio: createPostgresStudioRepositories(db as unknown as StudioPostgresDatabase),
    userDirectory: createStudioUserDirectoryRepository(db),
    async lock(key) {
      await db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
    },
    profiles: {
      async find(owner, fingerprint) {
        const [row] = await db
          .select()
          .from(profileSnapshots)
          .where(
            and(
              owner.kind === 'user'
                ? eq(profileSnapshots.ownerId, owner.id)
                : eq(profileSnapshots.anonymousOwnerId, owner.id),
              eq(profileSnapshots.sourceFingerprint, fingerprint),
            ),
          );
        return row?.data;
      },
      async findById(owner, profileId) {
        const [row] = await db
          .select({ data: profileSnapshots.data })
          .from(profileSnapshots)
          .where(and(profileOwner(owner), eq(profileSnapshots.id, profileId)));
        return row?.data;
      },
      async findByTriggerResult(owner, resultId) {
        const [row] = await db
          .select({ data: profileSnapshots.data })
          .from(profileSnapshots)
          .where(
            and(
              profileOwner(owner),
              eq(profileSnapshots.profileVersion, 'STAGE_PROFILE_V2'),
              sql`${profileSnapshots.data}->>'triggerResultId' = ${resultId}`,
            ),
          )
          .orderBy(desc(profileSnapshots.generatedAt), desc(profileSnapshots.id))
          .limit(1);
        return row?.data.profileVersion === 'STAGE_PROFILE_V2' ? row.data : undefined;
      },
      async latest(owner, version) {
        const [row] = await db
          .select({ data: profileSnapshots.data })
          .from(profileSnapshots)
          .where(and(profileOwner(owner), eq(profileSnapshots.profileVersion, version)))
          .orderBy(desc(profileSnapshots.generatedAt), desc(profileSnapshots.id))
          .limit(1);
        return row?.data;
      },
      async list(owner, input) {
        const rows = await db
          .select({ data: profileSnapshots.data })
          .from(profileSnapshots)
          .where(
            and(
              profileOwner(owner),
              input.version ? eq(profileSnapshots.profileVersion, input.version) : undefined,
              input.before
                ? or(
                    lt(profileSnapshots.generatedAt, new Date(input.before.generatedAt)),
                    and(
                      eq(profileSnapshots.generatedAt, new Date(input.before.generatedAt)),
                      lt(profileSnapshots.id, input.before.profileId),
                    ),
                  )
                : undefined,
            ),
          )
          .orderBy(desc(profileSnapshots.generatedAt), desc(profileSnapshots.id))
          .limit(input.limit);
        return rows.map((row) => row.data);
      },
      async listSources(profileId) {
        const rows = await db
          .select({ resultId: profileSources.resultId })
          .from(profileSources)
          .where(eq(profileSources.profileId, profileId))
          .orderBy(profileSources.resultId);
        return rows.map((row) => row.resultId);
      },
      async listTimelineFacts(owner, input) {
        const completionKey = sql<string>`'completion:' || ${testAttempts.id}`;
        const completionRows = await db
          .select({
            attemptId: testAttempts.id,
            resultId: resultSnapshots.id,
            testFamilyId: testAttempts.testId,
            testVersion: testAttempts.testVersion,
            worldId: testAttempts.worldId,
            occurredAt: testAttempts.completedAt,
            content: resultSnapshots.resultContentSnapshot,
            isRetake:
              owner.kind === 'user'
                ? sql<boolean>`exists(select 1 from test_attempts prior where prior.user_id=${owner.id} and prior.test_id=${testAttempts.testId} and prior.status='completed' and (prior.completed_at < ${testAttempts.completedAt} or (prior.completed_at = ${testAttempts.completedAt} and prior.id < ${testAttempts.id})))`
                : sql<boolean>`exists(select 1 from test_attempts prior where prior.anonymous_identity_id=${owner.id} and prior.test_id=${testAttempts.testId} and prior.status='completed' and (prior.completed_at < ${testAttempts.completedAt} or (prior.completed_at = ${testAttempts.completedAt} and prior.id < ${testAttempts.id})))`,
          })
          .from(testAttempts)
          .innerJoin(
            resultSnapshots,
            and(
              eq(resultSnapshots.attemptId, testAttempts.id),
              isNull(resultSnapshots.supersedesResultSnapshotId),
            ),
          )
          .where(
            and(
              owner.kind === 'user'
                ? eq(testAttempts.userId, owner.id)
                : eq(testAttempts.anonymousIdentityId, owner.id),
              eq(testAttempts.status, 'completed'),
              beforeTimeline(testAttempts.completedAt, completionKey, input.before),
            ),
          )
          .orderBy(desc(testAttempts.completedAt), desc(completionKey))
          .limit(input.limit);
        const profileKey = sql<string>`'profile:' || ${profileSnapshots.id}`;
        const profileRows = await db
          .select({ data: profileSnapshots.data, occurredAt: profileSnapshots.generatedAt })
          .from(profileSnapshots)
          .where(
            and(
              profileOwner(owner),
              eq(profileSnapshots.profileVersion, 'STAGE_PROFILE_V2'),
              beforeTimeline(profileSnapshots.generatedAt, profileKey, input.before),
            ),
          )
          .orderBy(desc(profileSnapshots.generatedAt), desc(profileKey))
          .limit(input.limit);
        const claimKey = sql<string>`'claim:' || ${identityClaims.id}`;
        const claimRows =
          owner.kind === 'user'
            ? await db
                .select({
                  id: identityClaims.id,
                  occurredAt: identityClaims.completedAt,
                  claimedAttemptCount: identityClaims.claimedAttemptCount,
                })
                .from(identityClaims)
                .where(
                  and(
                    eq(identityClaims.targetUserId, owner.id),
                    beforeTimeline(identityClaims.completedAt, claimKey, input.before),
                  ),
                )
                .orderBy(desc(identityClaims.completedAt), desc(claimKey))
                .limit(input.limit)
            : [];
        return [
          ...completionRows.map((row) => {
            const content = growthModel<ResultContentSnapshotV1>(row.content);
            return {
              kind: 'COMPLETION' as const,
              key: `completion:${row.attemptId}`,
              occurredAt: row.occurredAt!.toISOString(),
              attemptId: row.attemptId,
              resultId: row.resultId,
              testFamilyId: row.testFamilyId,
              testVersion: row.testVersion,
              worldId: row.worldId,
              worldName: content.worldName ?? row.worldId,
              worldSlug: content.worldSlug ?? null,
              testSlug: content.testSlug ?? null,
              identityName: content.displayName,
              isRetake: row.isRetake,
            };
          }),
          ...profileRows.flatMap((row) =>
            row.data.profileVersion === 'STAGE_PROFILE_V2'
              ? [
                  {
                    kind: 'PROFILE' as const,
                    key: `profile:${row.data.profileId}`,
                    occurredAt: row.occurredAt.toISOString(),
                    profile: row.data,
                  },
                ]
              : [],
          ),
          ...claimRows.map((row) => ({
            kind: 'CLAIM' as const,
            key: `claim:${row.id}`,
            occurredAt: row.occurredAt.toISOString(),
            claimId: row.id,
            claimedAttemptCount: row.claimedAttemptCount,
          })),
        ]
          .sort(
            (left, right) =>
              right.occurredAt.localeCompare(left.occurredAt) || right.key.localeCompare(left.key),
          )
          .slice(0, input.limit);
      },
      async append(profile) {
        await db.insert(profileSnapshots).values({
          id: profile.profileId,
          ownerId: profile.ownerKind === 'user' ? profile.ownerId : null,
          anonymousOwnerId: profile.ownerKind === 'anonymous' ? profile.ownerId : null,
          profileVersion: profile.profileVersion,
          sourceFingerprint: profile.sourceFingerprint,
          data: profile,
          generatedAt: new Date(profile.generatedAt),
        });
        if (profile.sourceResultIds.length)
          await db.insert(profileSources).values(
            profile.sourceResultIds.map((resultId) => ({
              profileId: profile.profileId,
              resultId,
            })),
          );
        return profile;
      },
      async count() {
        const [row] = await db.select({ count: count() }).from(profileSnapshots);
        return row?.count ?? 0;
      },
      async versionDistribution() {
        return db
          .select({ version: profileSnapshots.profileVersion, count: count() })
          .from(profileSnapshots)
          .groupBy(profileSnapshots.profileVersion)
          .orderBy(profileSnapshots.profileVersion);
      },
      async confidenceDistribution() {
        const confidence = sql<string>`${profileSnapshots.data}->>'profileConfidence'`;
        return db
          .select({ confidence, count: count() })
          .from(profileSnapshots)
          .where(eq(profileSnapshots.profileVersion, 'STAGE_PROFILE_V2'))
          .groupBy(confidence)
          .orderBy(confidence);
      },
      async coverageDistribution() {
        const bucket = sql<string>`case
          when coalesce((${profileSnapshots.data}->>'exploredWorldCount')::int,0) <= 1 then '1_WORLD'
          when coalesce((${profileSnapshots.data}->>'exploredWorldCount')::int,0) <= 3 then '2_3_WORLDS'
          when coalesce((${profileSnapshots.data}->>'exploredWorldCount')::int,0) <= 5 then '4_5_WORLDS'
          else '6_WORLDS' end`;
        return db
          .select({ bucket, count: count() })
          .from(profileSnapshots)
          .where(eq(profileSnapshots.profileVersion, 'STAGE_PROFILE_V2'))
          .groupBy(bucket)
          .orderBy(bucket);
      },
      async diagnostics() {
        const [row] = await db.execute<{
          duplicate_fingerprints: number;
          missing_sources: number;
          orphan_sources: number;
          owner_inconsistencies: number;
          users_with_retakes: number;
          retake_count: number;
          canonical_selection_issues: number;
          checkpoint_linkage_issues: number;
        }>(sql`
          with duplicate_fingerprints as (
            select coalesce(sum(rows - 1),0)::int value from (
              select count(*) rows from profile_snapshots
              group by coalesce(owner_id, 'guest:' || anonymous_owner_id), source_fingerprint
              having count(*) > 1
            ) grouped
          ), source_counts as (
            select p.id, p.data, count(ps.result_id)::int actual
            from profile_snapshots p left join profile_sources ps on ps.profile_id=p.id
            where p.profile_version='STAGE_PROFILE_V2'
            group by p.id
          ), retakes as (
            select coalesce(user_id, 'guest:' || anonymous_identity_id) owner_key,
                   test_id, count(*)::int attempts from test_attempts
            where status='completed'
            group by coalesce(user_id, 'guest:' || anonymous_identity_id), test_id
            having count(*) > 1
          )
          select
            (select value from duplicate_fingerprints) duplicate_fingerprints,
            (select count(*)::int from source_counts where actual <> jsonb_array_length(data->'sourceResultIds')) missing_sources,
            (select count(*)::int from profile_sources ps left join profile_snapshots p on p.id=ps.profile_id left join result_snapshots r on r.id=ps.result_id where p.id is null or r.id is null) orphan_sources,
            (select count(*)::int from profile_sources ps join profile_snapshots p on p.id=ps.profile_id join result_snapshots r on r.id=ps.result_id join test_attempts a on a.id=r.attempt_id where not ((p.owner_id is not null and p.owner_id=a.user_id) or (p.anonymous_owner_id is not null and p.anonymous_owner_id=a.anonymous_identity_id))) owner_inconsistencies,
            (select count(distinct owner_key)::int from retakes) users_with_retakes,
            (select coalesce(sum(attempts - 1),0)::int from retakes) retake_count,
            (select count(*)::int from source_counts where jsonb_array_length(data->'canonicalResultIds') <> coalesce((data->>'completedTestFamilyCount')::int,-1) or exists (select 1 from jsonb_array_elements_text(data->'canonicalResultIds') canonical where not (data->'sourceResultIds' ? canonical))) canonical_selection_issues,
            (select count(*)::int from profile_snapshots p where p.profile_version='STAGE_PROFILE_V2' and (
              (p.data->>'checkpointReason'='RESULT_COMPLETED' and (p.data->>'triggerResultId' is null or not (p.data->'sourceResultIds' ? (p.data->>'triggerResultId'))))
              or
              (p.data->>'previousProfileId' is not null and not exists (
                select 1 from profile_snapshots previous where previous.id=p.data->>'previousProfileId' and previous.profile_version='STAGE_PROFILE_V2' and ((p.owner_id is not null and previous.owner_id=p.owner_id) or (p.anonymous_owner_id is not null and previous.anonymous_owner_id=p.anonymous_owner_id))
              ))
            )) checkpoint_linkage_issues
        `);
        return {
          duplicateFingerprints: row?.duplicate_fingerprints ?? 0,
          missingSources: row?.missing_sources ?? 0,
          orphanSources: row?.orphan_sources ?? 0,
          ownerInconsistencies: row?.owner_inconsistencies ?? 0,
          usersWithRetakes: row?.users_with_retakes ?? 0,
          retakeCount: row?.retake_count ?? 0,
          canonicalSelectionIssues: row?.canonical_selection_issues ?? 0,
          checkpointLinkageIssues: row?.checkpoint_linkage_issues ?? 0,
        };
      },
    },
    shares: {
      async findByCode(code) {
        const [row] = await db
          .select()
          .from(shareLinks)
          .where(and(eq(shareLinks.publicCode, code), isNull(shareLinks.revokedAt)));
        return row ? shareModel(row) : undefined;
      },
      async findById(id) {
        const [row] = await db
          .select()
          .from(shareLinks)
          .where(and(eq(shareLinks.id, id), isNull(shareLinks.revokedAt)));
        return row ? shareModel(row) : undefined;
      },
      async findByRequest(owner, requestId) {
        const [row] = await db
          .select()
          .from(shareLinks)
          .where(
            and(
              shareOwner(owner),
              eq(shareLinks.requestId, requestId),
              isNull(shareLinks.revokedAt),
            ),
          );
        return row ? shareModel(row) : undefined;
      },
      async create(share) {
        await db.insert(shareLinks).values({
          id: share.id,
          publicCode: share.publicCode,
          ownerId: share.owner.kind === 'user' ? share.owner.id : null,
          anonymousOwnerId: share.owner.kind === 'anonymous' ? share.owner.id : null,
          requestId: share.requestId,
          fingerprint: share.fingerprint,
          snapshot: share.snapshot,
          sourceResultId: share.sourceResultId,
          sourceProfileId: share.sourceProfileId ?? null,
          createdAt: new Date(share.createdAt),
        });
        return share;
      },
    },
    referrals: {
      async findByVisitor(owner) {
        const [row] = await db
          .select()
          .from(referralAttributions)
          .where(
            and(
              owner.kind === 'user'
                ? eq(referralAttributions.inviteeId, owner.id)
                : eq(referralAttributions.inviteeAnonymousId, owner.id),
              isNull(referralAttributions.redactedAt),
            ),
          );
        return row ? growthModel<ReferralAttribution>(row) : undefined;
      },
      async findByUser(id) {
        const [row] = await db
          .select()
          .from(referralAttributions)
          .where(
            and(eq(referralAttributions.inviteeId, id), isNull(referralAttributions.redactedAt)),
          );
        return row ? growthModel<ReferralAttribution>(row) : undefined;
      },
      async listForReconciliation(userId) {
        const guests = db
          .select({ id: identityClaims.anonymousIdentityId })
          .from(identityClaims)
          .where(eq(identityClaims.targetUserId, userId));
        const ownShares = db
          .select({ id: shareLinks.id })
          .from(shareLinks)
          .where(or(eq(shareLinks.ownerId, userId), inArray(shareLinks.anonymousOwnerId, guests)));
        return growthModel<readonly ReferralAttribution[]>(
          await db
            .select()
            .from(referralAttributions)
            .where(
              and(
                or(
                  eq(referralAttributions.inviteeId, userId),
                  eq(referralAttributions.inviterId, userId),
                  inArray(referralAttributions.inviteeAnonymousId, guests),
                  inArray(referralAttributions.sourceShareId, ownShares),
                ),
                isNull(referralAttributions.redactedAt),
              ),
            )
            .orderBy(referralAttributions.attributedAt, referralAttributions.id),
        );
      },
      async save(referral) {
        const value = {
          ...referral,
          attributedAt: new Date(referral.attributedAt),
          qualifiedAt: referral.qualifiedAt ? new Date(referral.qualifiedAt) : null,
        };
        await db
          .insert(referralAttributions)
          .values(value)
          .onConflictDoUpdate({
            target: referralAttributions.id,
            set: {
              inviterId: referral.inviterId,
              inviteeId: referral.inviteeId,
              qualifiedAt: value.qualifiedAt,
              qualifyingAttemptId: referral.qualifyingAttemptId,
              status: referral.status,
            },
          });
      },
      async countQualified(inviterId) {
        const [row] = await db
          .select({ value: count() })
          .from(referralAttributions)
          .where(
            and(
              eq(referralAttributions.inviterId, inviterId),
              eq(referralAttributions.status, 'QUALIFIED'),
            ),
          );
        return row?.value ?? 0;
      },
    },
    rewards: {
      async list(ownerId) {
        return growthModel<readonly RewardLedgerEntry[]>(
          await db
            .select()
            .from(rewardLedger)
            .where(eq(rewardLedger.ownerId, ownerId))
            .orderBy(rewardLedger.createdAt, rewardLedger.id),
        );
      },
      async find(ownerId, key) {
        const [row] = await db
          .select()
          .from(rewardLedger)
          .where(and(eq(rewardLedger.ownerId, ownerId), eq(rewardLedger.idempotencyKey, key)));
        return row ? growthModel<RewardLedgerEntry>(row) : undefined;
      },
      async append(entry) {
        await db.insert(rewardLedger).values({ ...entry, createdAt: new Date(entry.createdAt) });
        return entry;
      },
      async rules() {
        return growthModel<readonly RewardRule[]>(
          await db.select().from(rewardRules).orderBy(rewardRules.id),
        );
      },
      async saveRule(rule) {
        const value = {
          ...rule,
          startsAt: new Date(rule.startsAt),
          expiresAt: rule.expiresAt ? new Date(rule.expiresAt) : null,
          updatedAt: new Date(rule.updatedAt),
        };
        await db
          .insert(rewardRules)
          .values(value)
          .onConflictDoUpdate({ target: rewardRules.id, set: value });
      },
      async totals() {
        const [row] = await db
          .select({
            outstanding: sql<string>`coalesce(sum(${rewardLedger.amount}),0)`,
            earned: sql<string>`coalesce(sum(case when ${rewardLedger.amount} > 0 then ${rewardLedger.amount} else 0 end),0)`,
            spent: sql<string>`coalesce(sum(case when ${rewardLedger.amount} < 0 then -${rewardLedger.amount} else 0 end),0)`,
          })
          .from(rewardLedger);
        return {
          outstanding: Number(row?.outstanding ?? 0),
          earned: Number(row?.earned ?? 0),
          spent: Number(row?.spent ?? 0),
        };
      },
    },
    commerce: createGrowthCommerceRepository(db),
    analytics: {
      async append(event) {
        await db
          .insert(analyticsEvents)
          .values({ ...event, occurredAt: new Date(event.occurredAt) })
          .onConflictDoNothing({ target: analyticsEvents.dedupeKey });
      },
      async list() {
        return growthModel<readonly AnalyticsEvent[]>(
          await db
            .select({
              id: analyticsEvents.id,
              name: analyticsEvents.name,
              userId: analyticsEvents.userId,
              anonymousId: analyticsEvents.anonymousId,
              worldId: analyticsEvents.worldId,
              testId: analyticsEvents.testId,
              version: analyticsEvents.version,
              shareId: analyticsEvents.shareId,
              dedupeKey: analyticsEvents.dedupeKey,
              occurredAt: analyticsEvents.occurredAt,
            })
            .from(analyticsEvents)
            .orderBy(analyticsEvents.occurredAt, analyticsEvents.sequence),
        );
      },
      async identityAliases() {
        return db
          .select({
            anonymousId: identityClaims.anonymousIdentityId,
            userId: identityClaims.targetUserId,
          })
          .from(identityClaims);
      },
    },
  };
}
