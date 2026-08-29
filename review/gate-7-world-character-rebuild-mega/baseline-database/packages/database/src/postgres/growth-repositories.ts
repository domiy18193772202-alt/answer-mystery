import { and, count, eq, inArray, or, sql } from 'drizzle-orm';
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
import {
  createPostgresCloudIdentityRepositories,
  type Gate3cPostgresDatabase,
} from './repositories';
import {
  createPostgresStudioRepositories,
  type StudioPostgresDatabase,
} from './studio-repositories';
import { answerMysterySchema, identityClaims } from './schema';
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
function shareModel(row: typeof shareLinks.$inferSelect): ShareLink {
  return {
    id: row.id,
    publicCode: row.publicCode,
    owner: { kind: row.ownerId ? 'user' : 'anonymous', id: row.ownerId ?? row.anonymousOwnerId! },
    requestId: row.requestId,
    fingerprint: row.fingerprint,
    snapshot: row.snapshot,
    sourceResultId: row.sourceResultId,
    createdAt: row.createdAt.toISOString(),
  };
}

export function createGrowthRepositories(db: GrowthDatabase): GrowthRepositories {
  return {
    identity: createPostgresCloudIdentityRepositories(db as unknown as Gate3cPostgresDatabase),
    studio: createPostgresStudioRepositories(db as unknown as StudioPostgresDatabase),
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
      async confidenceDistribution() {
        const confidence = sql<string>`${profileSnapshots.data}->>'profileConfidence'`;
        return db.select({ confidence, count: count() }).from(profileSnapshots).groupBy(confidence);
      },
    },
    shares: {
      async findByCode(code) {
        const [row] = await db.select().from(shareLinks).where(eq(shareLinks.publicCode, code));
        return row ? shareModel(row) : undefined;
      },
      async findById(id) {
        const [row] = await db.select().from(shareLinks).where(eq(shareLinks.id, id));
        return row ? shareModel(row) : undefined;
      },
      async findByRequest(owner, requestId) {
        const [row] = await db
          .select()
          .from(shareLinks)
          .where(and(shareOwner(owner), eq(shareLinks.requestId, requestId)));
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
            owner.kind === 'user'
              ? eq(referralAttributions.inviteeId, owner.id)
              : eq(referralAttributions.inviteeAnonymousId, owner.id),
          );
        return row ? growthModel<ReferralAttribution>(row) : undefined;
      },
      async findByUser(id) {
        const [row] = await db
          .select()
          .from(referralAttributions)
          .where(eq(referralAttributions.inviteeId, id));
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
              or(
                eq(referralAttributions.inviteeId, userId),
                eq(referralAttributions.inviterId, userId),
                inArray(referralAttributions.inviteeAnonymousId, guests),
                inArray(referralAttributions.sourceShareId, ownShares),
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
