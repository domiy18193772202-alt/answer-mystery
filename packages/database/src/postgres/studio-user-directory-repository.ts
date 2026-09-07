import { sql } from 'drizzle-orm';
import type {
  StudioUserDirectoryEntry,
  StudioUserDirectoryPage,
  StudioUserDirectoryRepository,
} from '@answer-mystery/domain/growth';
import type { GrowthDatabase } from './growth-repositories';

interface RawDirectoryRow {
  owner_kind: 'anonymous' | 'user';
  owner_id: string;
  lifecycle_status: 'GUEST' | 'REGISTERED';
  account_status: string;
  display_name: string | null;
  login_name: string | null;
  first_seen_at: Date | string;
  registered_at: Date | string | null;
  last_active_at: Date | string;
  completed_world_count: number | string;
  completed_test_count: number | string;
  recent_world_name: string | null;
  recent_test_name: string | null;
  recent_identity_name: string | null;
  profile_confidence: string | null;
  energy_balance: number | string;
  order_count: number | string;
  paid_order_count: number | string;
  invited_count: number | string;
  claimed_guest_count: number | string;
  total_count: number | string;
}

function instant(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function entry(row: RawDirectoryRow): StudioUserDirectoryEntry {
  return {
    ownerKind: row.owner_kind,
    ownerId: row.owner_id,
    lifecycleStatus: row.lifecycle_status,
    accountStatus: row.account_status,
    displayName: row.display_name,
    loginName: row.login_name,
    firstSeenAt: instant(row.first_seen_at),
    registeredAt: row.registered_at ? instant(row.registered_at) : null,
    lastActiveAt: instant(row.last_active_at),
    completedWorldCount: Number(row.completed_world_count),
    completedTestCount: Number(row.completed_test_count),
    recentWorldName: row.recent_world_name,
    recentTestName: row.recent_test_name,
    recentIdentityName: row.recent_identity_name,
    profileConfidence: row.profile_confidence,
    energyBalance: Number(row.energy_balance),
    orderCount: Number(row.order_count),
    paidOrderCount: Number(row.paid_order_count),
    invitedCount: Number(row.invited_count),
    claimedGuestCount: Number(row.claimed_guest_count),
  };
}

export function createStudioUserDirectoryRepository(
  db: GrowthDatabase,
): StudioUserDirectoryRepository {
  async function query(input: {
    query: string;
    status: 'ALL' | 'GUEST' | 'REGISTERED';
    limit: number;
    offset: number;
    ownerKind?: 'anonymous' | 'user';
    ownerId?: string;
  }): Promise<StudioUserDirectoryPage> {
    const search = `%${input.query.toLowerCase()}%`;
    const exactOwner = input.ownerId !== undefined;
    const rows = (await db.execute(sql`
      with completed_attempts as (
        select
          user_id,
          anonymous_identity_id,
          count(*)::integer as completed_test_count,
          count(distinct world_id)::integer as completed_world_count,
          max(completed_at) as last_completed_at
        from test_attempts
        where status = 'completed'
        group by user_id, anonymous_identity_id
      ),
      latest_results as (
        select distinct on (coalesce(a.user_id, a.anonymous_identity_id))
          a.user_id,
          a.anonymous_identity_id,
          coalesce(r.result_content_snapshot->>'worldName', a.world_id) as recent_world_name,
          coalesce(r.result_content_snapshot->>'testName', a.test_id) as recent_test_name,
          r.result_content_snapshot->>'displayName' as recent_identity_name
        from test_attempts a
        join result_snapshots r on r.attempt_id = a.id
          and r.supersedes_result_snapshot_id is null
        where a.status = 'completed'
        order by coalesce(a.user_id, a.anonymous_identity_id), a.completed_at desc, a.id desc
      ),
      latest_profiles as (
        select distinct on (coalesce(owner_id, anonymous_owner_id))
          owner_id,
          anonymous_owner_id,
          data->>'profileConfidence' as profile_confidence
        from profile_snapshots
        where profile_version = 'STAGE_PROFILE_V2'
        order by coalesce(owner_id, anonymous_owner_id), generated_at desc, id desc
      ),
      claim_summary as (
        select
          c.target_user_id,
          count(*)::integer as claimed_guest_count,
          min(a.created_at) as first_guest_seen_at
        from identity_claims c
        join anonymous_identities a on a.id = c.anonymous_identity_id
        group by c.target_user_id
      ),
      account_summary as (
        select distinct on (i.user_id)
          i.user_id,
          c.display_name,
          c.login_name_normalized as login_name
        from auth_identities i
        left join local_mock_credentials c on c.auth_identity_id = i.id
        order by i.user_id, c.created_at desc nulls last, i.created_at desc
      ),
      session_summary as (
        select user_id, max(created_at) as last_session_at
        from auth_session_credentials
        group by user_id
      ),
      reward_summary as (
        select owner_id, coalesce(sum(amount), 0)::integer as energy_balance
        from reward_ledger
        group by owner_id
      ),
      order_summary as (
        select
          buyer_id,
          count(*)::integer as order_count,
          count(*) filter (where status in ('PAID', 'REFUNDED'))::integer as paid_order_count
        from orders
        group by buyer_id
      ),
      invite_summary as (
        select inviter_id, count(*) filter (where status = 'QUALIFIED')::integer as invited_count
        from referral_attributions
        group by inviter_id
      ),
      registered as (
        select
          'user'::text as owner_kind,
          u.id as owner_id,
          'REGISTERED'::text as lifecycle_status,
          u.status as account_status,
          ac.display_name,
          ac.login_name,
          coalesce(cs.first_guest_seen_at, u.created_at) as first_seen_at,
          u.created_at as registered_at,
          greatest(
            u.created_at,
            coalesce(ca.last_completed_at, u.created_at),
            coalesce(ss.last_session_at, u.created_at)
          ) as last_active_at,
          coalesce(ca.completed_world_count, 0)::integer as completed_world_count,
          coalesce(ca.completed_test_count, 0)::integer as completed_test_count,
          lr.recent_world_name,
          lr.recent_test_name,
          lr.recent_identity_name,
          lp.profile_confidence,
          coalesce(rs.energy_balance, 0)::integer as energy_balance,
          coalesce(os.order_count, 0)::integer as order_count,
          coalesce(os.paid_order_count, 0)::integer as paid_order_count,
          coalesce(ins.invited_count, 0)::integer as invited_count,
          coalesce(cs.claimed_guest_count, 0)::integer as claimed_guest_count
        from users u
        left join account_summary ac on ac.user_id = u.id
        left join completed_attempts ca on ca.user_id = u.id and ca.anonymous_identity_id is null
        left join latest_results lr on lr.user_id = u.id and lr.anonymous_identity_id is null
        left join latest_profiles lp on lp.owner_id = u.id and lp.anonymous_owner_id is null
        left join claim_summary cs on cs.target_user_id = u.id
        left join session_summary ss on ss.user_id = u.id
        left join reward_summary rs on rs.owner_id = u.id
        left join order_summary os on os.buyer_id = u.id
        left join invite_summary ins on ins.inviter_id = u.id
      ),
      guests as (
        select
          'anonymous'::text as owner_kind,
          a.id as owner_id,
          'GUEST'::text as lifecycle_status,
          a.status as account_status,
          null::text as display_name,
          null::text as login_name,
          a.created_at as first_seen_at,
          null::timestamptz as registered_at,
          greatest(a.last_seen_at, coalesce(ca.last_completed_at, a.last_seen_at)) as last_active_at,
          coalesce(ca.completed_world_count, 0)::integer as completed_world_count,
          coalesce(ca.completed_test_count, 0)::integer as completed_test_count,
          lr.recent_world_name,
          lr.recent_test_name,
          lr.recent_identity_name,
          lp.profile_confidence,
          0::integer as energy_balance,
          0::integer as order_count,
          0::integer as paid_order_count,
          0::integer as invited_count,
          0::integer as claimed_guest_count
        from anonymous_identities a
        left join completed_attempts ca
          on ca.anonymous_identity_id = a.id and ca.user_id is null
        left join latest_results lr
          on lr.anonymous_identity_id = a.id and lr.user_id is null
        left join latest_profiles lp
          on lp.anonymous_owner_id = a.id and lp.owner_id is null
        where a.status <> 'claimed'
      ),
      directory as (
        select * from registered
        union all
        select * from guests
      ),
      filtered as (
        select *
        from directory
        where (${input.status} = 'ALL' or lifecycle_status = ${input.status})
          and (
            ${input.query} = ''
            or lower(coalesce(display_name, '')) like ${search}
            or lower(coalesce(login_name, '')) like ${search}
            or lower(owner_id) like ${search}
          )
          and (
            ${exactOwner} = false
            or (owner_kind = ${input.ownerKind ?? ''} and owner_id = ${input.ownerId ?? ''})
          )
      )
      select filtered.*, count(*) over()::integer as total_count
      from filtered
      order by last_active_at desc, owner_id
      limit ${input.limit}
      offset ${input.offset}
    `)) as unknown as RawDirectoryRow[];
    return {
      entries: rows.map(entry),
      total: Number(rows[0]?.total_count ?? 0),
    };
  }

  return {
    list: query,
    async find(ownerKind, ownerId) {
      const result = await query({
        query: '',
        status: 'ALL',
        limit: 1,
        offset: 0,
        ownerKind,
        ownerId,
      });
      return result.entries[0];
    },
  };
}
