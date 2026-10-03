import { createHash, randomUUID } from 'node:crypto';
import postgres, { type Sql, type TransactionSql } from 'postgres';
import {
  hasPermission,
  operationsCapabilities,
  isEditableStudioWorld,
  REFUND_LABELS,
  type StudioActor,
  type OperationsCommand,
  type OperationsState,
  type OperationsTier,
  type OperationsConversation,
  type OperationsRefund,
  type SupportStatus,
  type RefundStatus,
} from '@answer-mystery/domain/studio-authoring';
import { studioV2CommandSchema } from '@answer-mystery/schemas';
import { allocateBusinessNumber } from './business-user-number';
import { postgresSslOption, type PostgresConnectionTlsMode } from './connection';
import { REQUIRED_SCHEMA_MIGRATION } from './schema-version';

type Query = Sql | TransactionSql;
type ConversationRow = {
  id: string;
  user_id: string;
  subject: string;
  status: SupportStatus;
  transfer_to: string | null;
  revision: number;
  assigned_to: string | null;
  number?: string;
  name?: string;
  account_status?: string;
};
type RefundRow = {
  id: string;
  order_id: string;
  payment_id: string | null;
  amount_cents: number;
  reason: string;
  status: RefundStatus;
  revision: number;
  requester_id: string;
  approver_id: string | null;
  executor_id: string | null;
};
type TierRow = {
  id: string;
  name: string;
  enabled: boolean;
  sort_order: number;
  product_id: string;
  revision: number;
  price_cents: number;
  period_days: number;
};
export interface VerifiedRefundResult {
  refundId: string;
  provider: string;
  providerRefundId: string;
  outcome: 'PENDING' | 'FAILED' | 'COMPLETED';
  amountCents: number;
  requestId: string;
  verification: string;
}
export class StudioOperationsError extends Error {
  readonly name = 'StudioOperationsError';
  constructor(
    readonly code:
      | 'PERMISSION_DENIED'
      | 'EDIT_CONFLICT'
      | 'IDEMPOTENCY_CONFLICT'
      | 'NOT_FOUND'
      | 'VALIDATION_FAILED'
      | 'PAYMENT_CHANNEL_DISABLED',
    message: string,
  ) {
    super(message);
  }
}
function ensure(
  condition: unknown,
  code: ConstructorParameters<typeof StudioOperationsError>[0],
  message: string,
): asserts condition {
  if (!condition) throw new StudioOperationsError(code, message);
}
const at = (value: string | Date) => new Date(value).toISOString();
const jsonValue = (value: unknown): postgres.JSONValue =>
  JSON.parse(JSON.stringify(value)) as postgres.JSONValue;
const conflict = (revision: number | undefined, expected: number) =>
  ensure((revision ?? 0) === expected, 'EDIT_CONFLICT', '记录已被其他操作更新，请刷新后重新核对。');

/** Uses the canonical models. All new writes, receipts and audit rows share one transaction. */
export class PostgresStudioOperations {
  private readonly sql: Sql;
  private readonly validateContent?: (id: string) => Promise<{ blockers: readonly unknown[] }>;
  private readonly verifyRefundResult?: (input: VerifiedRefundResult) => Promise<boolean>;
  constructor(options: {
    databaseUrl: string;
    tlsMode?: PostgresConnectionTlsMode;
    maximumConnections?: number;
    validateContent?: (id: string) => Promise<{ blockers: readonly unknown[] }>;
    verifyRefundResult?: (input: VerifiedRefundResult) => Promise<boolean>;
  }) {
    this.validateContent = options.validateContent;
    this.verifyRefundResult = options.verifyRefundResult;
    this.sql = postgres(options.databaseUrl, {
      ssl: postgresSslOption(options.tlsMode),
      max: options.maximumConnections ?? 4,
      connect_timeout: 5,
      idle_timeout: 20,
      connection: {
        application_name: 'studio-operations-v2',
        statement_timeout: 15000,
        lock_timeout: 5000,
        idle_in_transaction_session_timeout: 15000,
      },
    });
  }
  async close() {
    await this.sql.end({ timeout: 5 });
  }
  async health() {
    const rows = await this.sql`select created_at from drizzle.__drizzle_migrations order by id`;
    const compatible =
      rows.length === REQUIRED_SCHEMA_MIGRATION.requiredMigrationCount &&
      rows.every(
        (r, i) => Number(r.created_at) === REQUIRED_SCHEMA_MIGRATION.requiredMigrationTimestamps[i],
      );
    ensure(compatible, 'VALIDATION_FAILED', 'Studio V2 需要已验证的 0018 schema。');
    const tables = [
      'business_user_numbers',
      'studio_operation_receipts',
      'membership_tiers',
      'membership_benefits',
      'membership_plans',
      'user_memberships',
      'membership_events',
      'support_conversations',
      'support_participants',
      'support_messages',
      'support_assignments',
      'support_events',
      'support_internal_notes',
      'support_receipts',
      'payment_channel_operations',
      'refund_requests',
      'refund_events',
      'refund_provider_results',
      'reconciliation_batches',
      'reconciliation_items',
      'system_notifications',
      'studio_content_review_submissions',
    ];
    const present = await this
      .sql`select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relname in ${this.sql(tables)}`;
    ensure(present.length === tables.length, 'VALIDATION_FAILED', 'Studio V2 schema 表不完整。');
    await this.sql`select user_id,number from business_user_numbers limit 0`;
    await this.sql`select id,status from support_conversations limit 0`;
    await this.sql`select id,status from refund_requests limit 0`;
    return {
      ready: true,
      schema: REQUIRED_SCHEMA_MIGRATION.requiredMigrationTag,
      userToUserImEnabled: false,
      paymentChannelExecutionEnabled: false,
    };
  }
  async backfillBusinessNumbers(requestId: string, limit = 100) {
    ensure(
      requestId.length > 0 &&
        requestId.length <= 150 &&
        Number.isInteger(limit) &&
        limit >= 1 &&
        limit <= 1000,
      'VALIDATION_FAILED',
      '补号批次参数无效。',
    );
    return this.sql.begin(async (tx) => {
      const users =
        await tx`select u.id from users u where not exists(select 1 from business_user_numbers n where n.user_id=u.id) order by u.id limit ${limit} for update of u skip locked`;
      const assigned: { userId: string; number: string }[] = [];
      for (const user of users)
        assigned.push({
          userId: String(user.id),
          number: await this.assignNumber(tx, String(user.id), requestId + ':' + user.id),
        });
      return assigned;
    });
  }
  private assignNumber(tx: TransactionSql, userId: string, requestId: string) {
    return allocateBusinessNumber({
      async read() {
        const [r] = await tx`select number from business_user_numbers where user_id=${userId}`;
        return r?.number;
      },
      async tryInsert(number) {
        const [r] =
          await tx`insert into business_user_numbers(user_id,number,issued_at,source,request_id) values(${userId},${number},now(),'BACKFILL',${requestId}) on conflict do nothing returning number`;
        return r?.number;
      },
    });
  }
  private async actor(tx: Query, actor: StudioActor) {
    const [current] =
      await tx`select id,role,status from studio_admin_users where id=${actor.id} for share`;
    ensure(
      current && current.status === 'active' && current.role === actor.role,
      'PERMISSION_DENIED',
      '管理员岗位或状态已变化，请重新登录。',
    );
  }
  async snapshot(
    actor: StudioActor,
    focus: { userId?: string; orderId?: string; conversationId?: string } = {},
  ): Promise<OperationsState> {
    return this.sql.begin('isolation level repeatable read', async (tx) => {
      await this.actor(tx, actor);
      for (const id of Object.values(focus))
        ensure(
          typeof id === 'string' && id.length > 0 && id.length <= 200,
          'VALIDATION_FAILED',
          '对象编号无效。',
        );
      if (focus.userId)
        ensure(
          hasPermission(actor, 'USER', 'READ', 'SUPPORT'),
          'PERMISSION_DENIED',
          '无权查看用户。',
        );
      if (focus.orderId)
        ensure(hasPermission(actor, 'ORDER', 'READ'), 'PERMISSION_DENIED', '无权查看订单。');
      if (focus.conversationId)
        ensure(
          hasPermission(actor, 'SUPPORT', 'READ', 'SUPPORT'),
          'PERMISSION_DENIED',
          '无权查看客服会话。',
        );
      const userId = focus.userId ?? '',
        orderId = focus.orderId ?? '',
        conversationId = focus.conversationId ?? '';
      const caps = operationsCapabilities(actor);
      const allUsers = hasPermission(actor, 'USER', 'READ', 'ALL');
      const supportRead = hasPermission(actor, 'SUPPORT', 'READ', 'SUPPORT');
      const canUsers = hasPermission(actor, 'USER', 'READ', 'SUPPORT');
      const userRows = canUsers
        ? await tx`
        select u.id,u.status,n.number,coalesce(c.display_name,w.display_name,'用户') as name,
          coalesce(c.login_name_normalized,w.login_name_normalized) as login_name
        from users u left join business_user_numbers n on n.user_id=u.id
        left join lateral(select l.display_name,l.login_name_normalized from auth_identities i join local_mock_credentials l on l.auth_identity_id=i.id where i.user_id=u.id and i.disabled_at is null order by i.created_at desc limit 1)c on true
        left join lateral(select l.display_name,l.login_name_normalized from auth_identities i join web_credentials l on l.auth_identity_id=i.id where i.user_id=u.id and i.disabled_at is null order by i.created_at desc limit 1)w on true
        order by (u.id=${userId}) desc,u.created_at desc,u.id limit 200`
        : [];
      // Whitelist projection: no profile, result, identity subject, credential or financial aggregate.
      const users: OperationsState['users'] = userRows.map((u) => ({
        id: String(u.id),
        kind: 'user',
        number: u.number ?? '',
        name: u.name,
        status: u.status,
        loginName: allUsers ? u.login_name : null,
      }));
      const seats: OperationsState['seats'] = supportRead
        ? (
            await tx`select id,display_name,role from studio_admin_users where status='active' and role in ('support','support_lead') order by display_name,id`
          ).map((s) => ({ id: String(s.id), name: s.display_name, role: s.role }))
        : [];
      const supportMetrics: OperationsState['supportMetrics'] = caps.lead
        ? {
            NEW: 0,
            ASSIGNED: 0,
            WAITING_USER: 0,
            WAITING_SUPPORT: 0,
            TRANSFER_PENDING: 0,
            CLOSED: 0,
          }
        : null;
      if (supportMetrics)
        for (const row of await tx`select status,count(*)::integer as count from support_conversations group by status`)
          supportMetrics[row.status as SupportStatus] = row.count;
      const conversationRows = supportRead
        ? await tx<ConversationRow[]>`
        select c.*,a.admin_id as assigned_to,n.number,coalesce(l.display_name,w.display_name,'用户') as name,u.status as account_status
        from support_conversations c join users u on u.id=c.user_id left join business_user_numbers n on n.user_id=u.id
        left join support_assignments a on a.conversation_id=c.id and a.ended_at is null
        left join lateral(select m.display_name from auth_identities i join local_mock_credentials m on m.auth_identity_id=i.id where i.user_id=u.id and i.disabled_at is null order by i.created_at desc limit 1)l on true
        left join lateral(select m.display_name from auth_identities i join web_credentials m on m.auth_identity_id=i.id where i.user_id=u.id and i.disabled_at is null order by i.created_at desc limit 1)w on true
        where ${caps.lead} or a.admin_id=${actor.id} or c.transfer_to=${actor.id} or c.status='NEW'
          or (c.status='CLOSED' and exists(select 1 from support_assignments h where h.conversation_id=c.id and h.admin_id=${actor.id}))
        order by (c.id=${conversationId} or c.user_id=${userId}) desc,c.updated_at desc,c.id limit 200`
        : [];
      const conversations: OperationsConversation[] = [];
      for (const c of conversationRows) {
        const canBody =
          caps.lead ||
          c.assigned_to === actor.id ||
          c.transfer_to === actor.id ||
          c.status === 'CLOSED';
        const messages: OperationsConversation['messages'] = canBody
          ? (
              await tx`
          select m.id,m.body,m.author_user_id,coalesce(a.display_name,'用户') as author,m.created_at,m.sequence,
          coalesce(r.last_read_sequence,0)>=m.sequence as read
          from support_messages m left join studio_admin_users a on a.id=m.author_admin_id
          left join support_receipts r on r.conversation_id=m.conversation_id and r.user_id=${c.user_id}
          where m.conversation_id=${c.id} order by m.sequence limit 500`
            ).map((m) => ({
              id: m.id,
              kind: m.author_user_id ? 'customer' : 'reply',
              text: m.body,
              author: m.author,
              at: at(m.created_at),
              sequence: Number(m.sequence),
              read: m.read,
            }))
          : [];
        if (canBody)
          for (const n of await tx`select n.id,n.body,n.created_at,a.display_name from support_internal_notes n join studio_admin_users a on a.id=n.author_admin_id where n.conversation_id=${c.id} order by n.created_at limit 500`)
            messages.push({
              id: n.id,
              kind: 'note',
              text: n.body,
              author: n.display_name,
              at: at(n.created_at),
            });
        messages.sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
        const history = canBody
          ? (
              await tx`select e.action,e.created_at,a.display_name from support_events e join studio_admin_users a on a.id=e.actor_id where e.conversation_id=${c.id} order by e.created_at limit 500`
            ).map((e) => ({ at: at(e.created_at), action: e.action, actor: e.display_name }))
          : [];
        conversations.push({
          id: c.id,
          userId: c.user_id,
          userNumber: c.number ?? '',
          userName: c.name ?? '用户',
          accountStatus: c.account_status ?? '',
          subject: c.subject,
          assignedTo: c.assigned_to,
          transferTo: c.transfer_to,
          status: c.status,
          revision: c.revision,
          messages,
          history,
        });
      }
      const tierRows = hasPermission(actor, 'MEMBER', 'READ')
        ? await tx<
            TierRow[]
          >`select t.*,o.price_cents,p.period_days from membership_tiers t left join lateral(select p.* from membership_plans p where p.tier_id=t.id order by p.created_at,p.id limit 1)p on true left join offers o on o.id=p.offer_id order by t.sort_order,t.id`
        : [];
      const tiers: OperationsTier[] = [];
      for (const t of tierRows) {
        const benefits =
          await tx`select kind,resource_id,value,label from membership_benefits where tier_id=${t.id} order by id`;
        tiers.push({
          id: t.id,
          name: t.name,
          enabled: t.enabled,
          sortOrder: t.sort_order,
          revision: t.revision,
          priceCents: t.price_cents ?? 0,
          days: t.period_days ?? 30,
          rights: benefits
            .filter((b) => b.kind === 'OTHER')
            .map((b) => b.label)
            .join('；'),
          discountBps: benefits.find((b) => b.kind === 'DISCOUNT_BPS')?.value ?? 0,
          pointsMultiplierBps:
            benefits.find((b) => b.kind === 'POINTS_MULTIPLIER_BPS')?.value ?? 10000,
          testAccessIds: benefits.filter((b) => b.kind === 'TEST_ACCESS').map((b) => b.resource_id),
          contentAccessIds: benefits
            .filter((b) => b.kind === 'CONTENT_ACCESS')
            .map((b) => b.resource_id),
        });
      }
      const orderRows = hasPermission(actor, 'ORDER', 'READ')
        ? await tx`select o.id,o.buyer_id,o.product_snapshot,o.amount_cents,o.status,o.created_at,n.number from orders o left join business_user_numbers n on n.user_id=o.buyer_id order by (o.id=${orderId}) desc,(o.buyer_id=${userId}) desc,o.created_at desc,o.id limit 200`
        : [];
      const orders: OperationsState['orders'] = [];
      for (const o of orderRows)
        orders.push({
          id: o.id,
          title: o.product_snapshot.title,
          amountCents: o.amount_cents,
          status: o.status,
          createdAt: at(o.created_at),
          userNumber: o.number ?? '',
          userHref: allUsers ? '/users/user/' + encodeURIComponent(o.buyer_id) : null,
          payments: (
            await tx`select id,provider,status from payment_attempts where order_id=${o.id}`
          ).map((p) => ({ id: p.id, provider: p.provider, status: p.status })),
        });
      const refunds: OperationsRefund[] = [];
      if (hasPermission(actor, 'REFUND', 'READ'))
        for (const r of await tx<
          RefundRow[]
        >`select r.* from refund_requests r order by (r.order_id=${orderId}) desc,exists(select 1 from orders o where o.id=r.order_id and o.buyer_id=${userId}) desc,r.requested_at desc,r.id limit 200`)
          refunds.push({
            id: r.id,
            orderId: r.order_id,
            paymentId: r.payment_id,
            amountCents: r.amount_cents,
            reason: r.reason,
            status: r.status,
            revision: r.revision,
            requesterId: r.requester_id,
            approverId: r.approver_id,
            executorId: r.executor_id,
            history: (
              await tx`select to_status,reason,created_at from refund_events where refund_id=${r.id} order by created_at,id`
            ).map(
              (e) =>
                at(e.created_at) +
                ' · ' +
                (REFUND_LABELS[e.to_status as RefundStatus] ?? e.to_status) +
                ' · ' +
                e.reason,
            ),
          });
      const plans: OperationsState['plans'] = hasPermission(actor, 'MEMBER', 'READ')
        ? (
            await tx`select p.id,p.tier_id,p.period_days,p.enabled,p.revision,o.price_cents,o.starts_at,o.expires_at from membership_plans p join offers o on o.id=p.offer_id order by p.created_at,p.id`
          ).map((p) => ({
            id: p.id,
            tierId: p.tier_id,
            priceCents: p.price_cents,
            days: p.period_days,
            enabled: p.enabled,
            revision: p.revision,
            startsAt: at(p.starts_at),
            expiresAt: p.expires_at ? at(p.expires_at) : null,
          }))
        : [];
      const memberships: OperationsState['memberships'] = allUsers
        ? (
            await tx`select * from user_memberships order by (user_id=${userId}) desc,user_id limit 200`
          ).map((m) => ({
            userId: m.user_id,
            tierId: m.tier_id,
            status:
              m.status === 'ACTIVE'
                ? new Date(m.expires_at).getTime() <= Date.now()
                  ? 'EXPIRED'
                  : new Date(m.starts_at).getTime() > Date.now()
                    ? 'SCHEDULED'
                    : 'ACTIVE'
                : m.status,
            startsAt: at(m.starts_at),
            expiresAt: at(m.expires_at),
            revision: m.revision,
            sourceOrderId: m.source_order_id,
          }))
        : [];
      const adjustments: OperationsState['adjustments'] = allUsers
        ? (
            await tx`select e.*,a.display_name from membership_events e join studio_admin_users a on a.id=e.actor_id order by (e.user_id=${userId}) desc,e.created_at desc,e.id limit 500`
          ).map((m) => ({
            userId: m.user_id,
            tierId: m.tier_id,
            reason: m.reason,
            kind: m.kind,
            before: m.before_state,
            after: m.after_state,
            operator: m.display_name,
            at: at(m.created_at),
          }))
        : [];
      const submissions: OperationsState['submissions'] = hasPermission(actor, 'TEST', 'READ')
        ? (
            await tx`select s.*,t.name,a.display_name from studio_content_review_submissions s join studio_tests t on t.id=s.test_id join studio_admin_users a on a.id=s.submitted_by order by s.created_at,s.id limit 200`
          ).map((s) => ({
            testId: s.test_id,
            revision: s.draft_revision,
            name: s.name,
            submittedBy: s.display_name,
          }))
        : [];
      const reconciliations: OperationsState['reconciliations'] = hasPermission(
        actor,
        'RECONCILIATION',
        'READ',
      )
        ? (
            await tx`select b.id,i.order_id,i.note,b.availability from reconciliation_batches b left join reconciliation_items i on i.batch_id=b.id order by b.created_at desc limit 200`
          ).map((r) => ({
            id: r.id,
            orderId: r.order_id ?? '',
            conclusion: r.availability + ' · ' + (r.note ?? ''),
          }))
        : [];
      const paymentChannels: OperationsState['paymentChannels'] = hasPermission(
        actor,
        'PAYMENT_CHANNEL',
        'READ',
      )
        ? (
            await tx`select provider,status,configuration_present,merchant_label,revision from payment_channel_operations order by provider`
          ).map((c) => ({
            provider: c.provider,
            status: c.status,
            configurationPresent: c.configuration_present,
            merchantLabel: c.merchant_label,
            revision: c.revision,
          }))
        : [];
      const audit: OperationsState['audit'] = hasPermission(actor, 'AUDIT_LOG', 'READ')
        ? (
            await tx`select l.entity_type,l.entity_id,l.action,l.reason,l.created_at,l.request_id,a.display_name from studio_audit_logs l join studio_admin_users a on a.id=l.actor_id where l.action like 'STUDIO_V2_%' order by (l.entity_id in (${userId},${orderId},${conversationId}) or exists(select 1 from support_conversations c where c.id=l.entity_id and c.user_id=${userId}) or exists(select 1 from refund_requests r join orders o on o.id=r.order_id where r.id=l.entity_id and (o.id=${orderId} or o.buyer_id=${userId}))) desc,l.created_at desc,l.id limit 200`
          ).map((a) => ({
            entityType: a.entity_type,
            entityId: a.entity_id,
            action: a.action,
            reason: a.reason,
            operator: a.display_name,
            at: at(a.created_at),
            requestId: a.request_id,
          }))
        : [];
      return {
        enabled: true,
        actorId: actor.id,
        actorKey: actor.id.replace(/^studio-preview-/, ''),
        actorRole: actor.role,
        revision: 0,
        capabilities: caps,
        users,
        seats,
        conversations,
        supportMetrics,
        tiers,
        plans,
        refunds,
        orders,
        memberships,
        adjustments,
        submissions,
        reconciliations,
        paymentChannels,
        audit,
      };
    });
  }
  async execute(actor: StudioActor, raw: unknown) {
    const c: OperationsCommand = studioV2CommandSchema.parse(raw);
    if (c.action === 'submitContent') {
      ensure(
        hasPermission(actor, 'TEST', 'UPDATE'),
        'PERMISSION_DENIED',
        '当前岗位不能提交内容核对。',
      );
      ensure(this.validateContent, 'VALIDATION_FAILED', '内容检查服务尚未就绪。');
      const report = await this.validateContent(c.id!);
      ensure(report.blockers.length === 0, 'VALIDATION_FAILED', '先修复内容检查阻断项再提交核对。');
    }
    const fingerprint = createHash('sha256').update(JSON.stringify(c)).digest('hex');
    await this.sql.begin(async (tx) => {
      await this.actor(tx, actor);
      // Serializes only the same command ID; independent conversations/users remain concurrent.
      await tx`select pg_advisory_xact_lock(hashtext(${actor.id + ':' + c.requestId})::bigint)`;
      const [receipt] =
        await tx`select fingerprint from studio_operation_receipts where actor_id=${actor.id} and request_id=${c.requestId}`;
      if (receipt) {
        ensure(
          receipt.fingerprint === fingerprint,
          'IDEMPOTENCY_CONFLICT',
          '同一请求号不能复用于不同操作。',
        );
        return;
      }
      let entityId: string;
      if (c.action === 'backfillNumbers') {
        ensure(
          hasPermission(actor, 'USER', 'UPDATE', 'ALL'),
          'PERMISSION_DENIED',
          '当前岗位不能补发业务用户号。',
        );
        const users =
          await tx`select u.id from users u where not exists(select 1 from business_user_numbers n where n.user_id=u.id) order by u.id limit 100 for update of u skip locked`;
        for (const u of users) await this.assignNumber(tx, String(u.id), c.requestId);
        entityId = c.id!;
        await this.audit(tx, actor, c, 'BUSINESS_USER_NUMBER_BATCH', entityId, null, {
          issuedCount: users.length,
        });
      } else if (['saveTier', 'savePlan', 'adjustMember', 'revokeMember'].includes(c.action))
        entityId = await this.membership(tx, actor, c);
      else if (
        [
          'createConversation',
          'claim',
          'reply',
          'note',
          'wait',
          'transfer',
          'accept',
          'reassign',
          'close',
        ].includes(c.action)
      )
        entityId = await this.support(tx, actor, c);
      else if (['requestRefund', 'advanceRefund', 'cancelRefund'].includes(c.action))
        entityId = await this.refund(tx, actor, c);
      else if (c.action === 'reconcile') entityId = await this.reconcile(tx, actor, c);
      else if (c.action === 'setChannel') entityId = await this.channel(tx, actor, c);
      else entityId = await this.contentSubmission(tx, actor, c);
      await tx`insert into studio_operation_receipts(actor_id,request_id,fingerprint,action,entity_id,created_at) values(${actor.id},${c.requestId},${fingerprint},${c.action},${entityId},now())`;
    });
    return this.snapshot(actor);
  }
  private async audit(
    tx: TransactionSql,
    actor: StudioActor,
    c: OperationsCommand,
    type: string,
    id: string,
    before: unknown,
    after: unknown,
  ) {
    await tx`insert into studio_audit_logs(id,actor_id,action,role_snapshot,request_id,entity_type,entity_id,before,after,reason,created_at) values(${randomUUID()},${actor.id},${'STUDIO_V2_' + c.action},${actor.role},${c.requestId},${type},${id},${before === null ? null : tx.json(jsonValue(before))},${tx.json(jsonValue(after))},${c.text ?? c.action},now())`;
  }
  private async notify(
    tx: TransactionSql,
    userId: string,
    kind: 'MEMBERSHIP' | 'REFUND',
    entityId: string,
    title: string,
  ) {
    await tx`insert into system_notifications(id,user_id,kind,title,body,entity_id,created_at) values(${randomUUID()},${userId},${kind},${title},${title},${entityId},now())`;
  }
  private entitlementSpecs(t: OperationsTier) {
    return [
      { type: 'MEMBERSHIP', resourceId: t.id, durationDays: t.days },
      ...t.testAccessIds.map((resourceId) => ({
        type: 'TEST_ACCESS',
        resourceId,
        durationDays: t.days,
      })),
      ...t.contentAccessIds.map((resourceId) => ({
        type: 'REPORT_ACCESS',
        resourceId,
        durationDays: t.days,
      })),
    ];
  }
  private async membership(
    tx: TransactionSql,
    actor: StudioActor,
    c: OperationsCommand,
  ): Promise<string> {
    ensure(
      operationsCapabilities(actor).membershipWrite,
      'PERMISSION_DENIED',
      '当前岗位不能管理会员。',
    );
    if (c.action === 'saveTier') {
      const t = c.tier!;
      const id = t.id || 'T-' + randomUUID();
      const [before] = await tx`select * from membership_tiers where id=${id} for update`;
      conflict(before?.revision, c.expectedRevision);
      const productId = before?.product_id ?? 'membership-product:' + id;
      const specs = this.entitlementSpecs({ ...t, id });
      if (!before)
        await tx`insert into products(id,type,title,description,price_cents,currency,status,entitlements,availability,energy_cost,membership_included,local_test_only,revision,created_at,updated_at) values(${productId},'MEMBERSHIP',${t.name},${t.rights},${t.priceCents},'CNY',${t.enabled ? 'ACTIVE' : 'RETIRED'},${tx.json(specs)},'PAID',null,false,false,1,now(),now())`;
      else
        await tx`update products set availability='PAID',membership_included=false,title=${t.name},description=${t.rights},price_cents=${t.priceCents},status=${t.enabled ? 'ACTIVE' : 'RETIRED'},entitlements=${tx.json(specs)},revision=revision+1,updated_at=now() where id=${productId}`;
      await tx`insert into membership_tiers(id,name,enabled,sort_order,product_id,revision,created_at,updated_at) values(${id},${t.name},${t.enabled},${t.sortOrder},${productId},1,now(),now()) on conflict(id) do update set name=excluded.name,enabled=excluded.enabled,sort_order=excluded.sort_order,revision=membership_tiers.revision+1,updated_at=now()`;
      // Benefits are current structured rules; immutable audit captures the entire previous ruleset.
      const oldBenefits =
        await tx`select kind,resource_id,value,label from membership_benefits where tier_id=${id}`;
      await tx`delete from membership_benefits where tier_id=${id}`;
      const benefits = [
        { kind: 'DISCOUNT_BPS', resourceId: '', value: t.discountBps, label: '折扣基点' },
        {
          kind: 'POINTS_MULTIPLIER_BPS',
          resourceId: '',
          value: t.pointsMultiplierBps,
          label: '积分倍率基点',
        },
        ...t.testAccessIds.map((resourceId) => ({
          kind: 'TEST_ACCESS',
          resourceId,
          value: 1,
          label: '测评权益',
        })),
        ...t.contentAccessIds.map((resourceId) => ({
          kind: 'CONTENT_ACCESS',
          resourceId,
          value: 1,
          label: '内容权益',
        })),
        ...(t.rights
          ? [{ kind: 'OTHER', resourceId: 'description', value: 0, label: t.rights }]
          : []),
      ];
      for (const b of benefits)
        await tx`insert into membership_benefits(id,tier_id,kind,resource_id,value,label) values(${randomUUID()},${id},${b.kind},${b.resourceId},${b.value},${b.label})`;
      const [plan] =
        await tx`select p.*,o.price_cents,o.starts_at,o.expires_at from membership_plans p join offers o on o.id=p.offer_id where p.tier_id=${id} order by p.created_at,p.id limit 1 for update of p,o`;
      if (!plan) {
        const offerId = 'membership-offer:' + id;
        await tx`insert into offers(id,product_id,title,price_cents,active,starts_at,expires_at,revision,updated_at) values(${offerId},${productId},${t.name + ' · ' + t.days + '天'},${t.priceCents},${t.enabled},now(),null,1,now())`;
        await tx`insert into membership_plans(id,tier_id,product_id,offer_id,period_days,enabled,revision,created_at,updated_at) values(${'membership-plan:' + id},${id},${productId},${offerId},${t.days},${t.enabled},1,now(),now())`;
      } else {
        await tx`update offers set title=${t.name + ' · ' + t.days + '天'},price_cents=${t.priceCents},active=${t.enabled},revision=revision+1,updated_at=now() where id=${plan.offer_id}`;
        await tx`update membership_plans set period_days=${t.days},enabled=${t.enabled},revision=revision+1,updated_at=now() where id=${plan.id}`;
      }
      await this.audit(
        tx,
        actor,
        c,
        'MEMBERSHIP_TIER',
        id,
        before ? { ...before, benefits: oldBenefits, plan } : null,
        { ...t, id, revision: (before?.revision ?? 0) + 1 },
      );
      for (const alternate of await tx`select id,product_id,offer_id,period_days,enabled from membership_plans where tier_id=${id} and product_id<>${productId} for update`) {
        await tx`update products set availability='PAID',membership_included=false,title=${t.name},description=${t.rights},entitlements=${tx.json(this.entitlementSpecs({ ...t, id, days: alternate.period_days }))},status=${t.enabled && alternate.enabled ? 'ACTIVE' : 'RETIRED'},revision=revision+1,updated_at=now() where id=${alternate.product_id}`;
        await tx`update offers set active=${t.enabled && alternate.enabled},revision=revision+1,updated_at=now() where id=${alternate.offer_id}`;
      }
      return id;
    }
    if (c.action === 'savePlan') {
      const p = c.plan!;
      const [tier] = await tx`select * from membership_tiers where id=${p.tierId} for share`;
      ensure(tier, 'NOT_FOUND', '会员等级不存在。');
      const id = p.id || 'PLAN-' + randomUUID();
      const [before] =
        await tx`select p.*,o.price_cents,o.starts_at,o.expires_at from membership_plans p join offers o on o.id=p.offer_id where p.id=${id} for update of p,o`;
      conflict(before?.revision, c.expectedRevision);
      ensure(
        !before || before.tier_id === p.tierId,
        'VALIDATION_FAILED',
        '不能改变售卖方案所属等级。',
      );
      const offerId = before?.offer_id ?? 'membership-offer:' + id;
      const productId = before?.product_id ?? 'membership-plan-product:' + id;
      const [base] =
        await tx`select description,entitlements from products where id=${tier.product_id} for share`;
      const specs = (
        base.entitlements as { type: string; resourceId: string; durationDays: number }[]
      ).map((e) => ({ ...e, durationDays: p.days }));
      if (!before)
        await tx`insert into products(id,type,title,description,price_cents,currency,status,entitlements,availability,energy_cost,membership_included,local_test_only,revision,created_at,updated_at) values(${productId},'MEMBERSHIP',${tier.name},${base.description},${p.priceCents},'CNY',${p.enabled && tier.enabled ? 'ACTIVE' : 'RETIRED'},${tx.json(specs)},'PAID',null,false,false,1,now(),now())`;
      else
        await tx`update products set availability='PAID',membership_included=false,price_cents=${p.priceCents},entitlements=${tx.json(specs)},status=${p.enabled && tier.enabled ? 'ACTIVE' : 'RETIRED'},revision=revision+1,updated_at=now() where id=${productId}`;
      await tx`insert into offers(id,product_id,title,price_cents,active,starts_at,expires_at,revision,updated_at) values(${offerId},${productId},${tier.name + ' · ' + p.days + '天'},${p.priceCents},${p.enabled && tier.enabled},${p.startsAt},${p.expiresAt},1,now()) on conflict(id) do update set price_cents=excluded.price_cents,active=excluded.active,starts_at=excluded.starts_at,expires_at=excluded.expires_at,revision=offers.revision+1,updated_at=now()`;
      await tx`insert into membership_plans(id,tier_id,product_id,offer_id,period_days,enabled,revision,created_at,updated_at) values(${id},${p.tierId},${productId},${offerId},${p.days},${p.enabled},1,now(),now()) on conflict(id) do update set period_days=excluded.period_days,enabled=excluded.enabled,revision=membership_plans.revision+1,updated_at=now()`;
      await this.audit(tx, actor, c, 'MEMBERSHIP_PLAN', id, before ?? null, { ...p, id });
      return id;
    }
    const userId = c.id!;
    const [user] = await tx`select id,status from users where id=${userId} for update`;
    ensure(user && user.status === 'active', 'NOT_FOUND', '有效用户不存在。');
    const [before] = await tx`select * from user_memberships where user_id=${userId} for update`;
    conflict(before?.revision, c.expectedRevision);
    if (c.action === 'revokeMember') {
      ensure(before && before.status === 'ACTIVE', 'VALIDATION_FAILED', '当前没有可撤销的会员。');
      await tx`update entitlements set revoked_at=now() where owner_id=${userId} and source_type='MANUAL' and source_id=${before.entitlement_id} and revoked_at is null`;
      await tx`update user_memberships set status='REVOKED',revision=revision+1,updated_at=now() where user_id=${userId}`;
      const after = { ...before, status: 'REVOKED', revision: before.revision + 1 };
      await this.memberEvent(tx, actor, c, userId, before.tier_id, 'REVOKE', before, after);
      return userId;
    }
    const [tier] = await tx`select * from membership_tiers where id=${c.target!} for share`;
    ensure(tier && tier.enabled, 'VALIDATION_FAILED', '目标会员等级不存在或未启用。');
    const [plan] =
      await tx`select p.*,o.starts_at,o.expires_at,o.active from membership_plans p join offers o on o.id=p.offer_id where p.tier_id=${tier.id} and p.enabled and (${c.planId ?? null}::text is null or p.id=${c.planId ?? null}) and (${c.sourceOrderId ?? null}::text is null or exists(select 1 from orders x where x.id=${c.sourceOrderId ?? null} and x.offer_id=p.offer_id)) order by p.created_at,p.id limit 1 for share of p,o`;
    ensure(plan && plan.active, 'VALIDATION_FAILED', '目标等级没有有效售卖方案。');
    const [clock] = await tx`select now() as current_time`;
    const now = new Date(clock.current_time);
    const kind = c.membershipKind ?? (before ? 'ADJUST' : 'GRANT');
    ensure(
      new Date(plan.starts_at) <= now && (!plan.expires_at || new Date(plan.expires_at) > now),
      'VALIDATION_FAILED',
      '售卖方案当前不在有效期。',
    );
    if (kind === 'GRANT')
      ensure(
        !before || before.status !== 'ACTIVE',
        'VALIDATION_FAILED',
        '已有会员请使用续期或调整。',
      );
    const start =
      c.startsAt ??
      (kind === 'RENEW' && before && new Date(before.expires_at) > now
        ? at(before.starts_at)
        : now.toISOString());
    const renewalBase =
      kind === 'RENEW' && before && new Date(before.expires_at) > now
        ? new Date(before.expires_at).getTime()
        : new Date(start).getTime();
    const end = c.expiresAt ?? new Date(renewalBase + plan.period_days * 86400000).toISOString();
    ensure(new Date(end) > new Date(start), 'VALIDATION_FAILED', '会员失效时间必须晚于生效时间。');
    if (kind === 'RENEW')
      ensure(before && before.tier_id === tier.id, 'VALIDATION_FAILED', '续期须使用当前等级。');
    if (kind === 'UPGRADE' || kind === 'DOWNGRADE') {
      const [previous] =
        await tx`select sort_order from membership_tiers where id=${before?.tier_id ?? ''}`;
      ensure(
        previous &&
          (kind === 'UPGRADE'
            ? tier.sort_order > previous.sort_order
            : tier.sort_order < previous.sort_order),
        'VALIDATION_FAILED',
        '升级或降级方向与等级排序不符。',
      );
    }
    if (c.sourceOrderId) {
      const [order] =
        await tx`select buyer_id,product_id,status from orders where id=${c.sourceOrderId} for share`;
      ensure(
        order &&
          order.buyer_id === userId &&
          order.product_id === plan.product_id &&
          order.status === 'PAID',
        'VALIDATION_FAILED',
        '来源订单必须是此用户已支付的同方案订单。',
      );
    }
    if (before)
      await tx`update entitlements set revoked_at=now() where owner_id=${userId} and ((source_type='MANUAL' and source_id=${before.entitlement_id}) or id=${before.entitlement_id}) and revoked_at is null`;
    const entitlementId = 'membership-entitlement:' + randomUUID();
    const specs = (await tx`select entitlements from products where id=${plan.product_id}`)[0]
      .entitlements as { type: string; resourceId: string }[];
    for (const spec of specs)
      await tx`insert into entitlements(id,owner_id,product_id,type,resource_id,starts_at,expires_at,source_type,source_id,revoked_at,created_at) values(${spec.type === 'MEMBERSHIP' ? entitlementId : randomUUID()},${userId},${plan.product_id},${spec.type},${spec.resourceId},${start},${end},'MANUAL',${entitlementId},null,now())`;
    await tx`insert into user_memberships(user_id,tier_id,plan_id,entitlement_id,source_order_id,status,starts_at,expires_at,revision,updated_at) values(${userId},${tier.id},${plan.id},${entitlementId},${c.sourceOrderId ?? null},'ACTIVE',${start},${end},1,now()) on conflict(user_id) do update set tier_id=excluded.tier_id,plan_id=excluded.plan_id,entitlement_id=excluded.entitlement_id,source_order_id=excluded.source_order_id,status='ACTIVE',starts_at=excluded.starts_at,expires_at=excluded.expires_at,revision=user_memberships.revision+1,updated_at=now()`;
    const after = {
      userId,
      tierId: tier.id,
      planId: plan.id,
      entitlementId,
      sourceOrderId: c.sourceOrderId ?? null,
      status: 'ACTIVE',
      startsAt: start,
      expiresAt: end,
      revision: (before?.revision ?? 0) + 1,
      tierRevision: tier.revision,
    };
    await this.memberEvent(tx, actor, c, userId, tier.id, kind, before ?? null, after);
    return userId;
  }
  private async memberEvent(
    tx: TransactionSql,
    actor: StudioActor,
    c: OperationsCommand,
    userId: string,
    tierId: string,
    kind: string,
    before: unknown,
    after: unknown,
  ) {
    await tx`insert into membership_events(id,user_id,tier_id,kind,source_order_id,actor_id,role_snapshot,request_id,reason,before_state,after_state,created_at) values(${randomUUID()},${userId},${tierId},${kind},${c.sourceOrderId ?? null},${actor.id},${actor.role},${c.requestId},${c.text!},${before === null ? null : tx.json(jsonValue(before))},${tx.json(jsonValue(after))},now())`;
    await this.audit(tx, actor, c, 'USER_MEMBERSHIP', userId, before, after);
    await this.notify(tx, userId, 'MEMBERSHIP', userId, '会员权益已更新');
  }
  private async support(
    tx: TransactionSql,
    actor: StudioActor,
    c: OperationsCommand,
  ): Promise<string> {
    const caps = operationsCapabilities(actor);
    ensure(caps.support, 'PERMISSION_DENIED', '当前岗位不能处理客服会话。');
    if (c.action === 'createConversation') {
      ensure(caps.lead, 'PERMISSION_DENIED', '仅主管可代用户创建服务问题。');
      const [user] = await tx`select id,status from users where id=${c.id!} for share`;
      ensure(user && user.status === 'active', 'NOT_FOUND', '有效用户不存在。');
      const id = 'S-' + randomUUID();
      await tx`insert into support_conversations(id,user_id,subject,status,revision,created_at,updated_at) values(${id},${c.id!},${c.text!},'NEW',1,now(),now())`;
      await tx`insert into support_participants(id,conversation_id,user_id,joined_at) values(${randomUUID()},${id},${c.id!},now())`;
      await this.supportEvent(tx, actor, c, id, null, {
        status: 'NEW',
        userId: c.id,
        subject: c.text,
      });
      return id;
    }
    const [before] = await tx<
      ConversationRow[]
    >`select c.*,a.admin_id as assigned_to from support_conversations c left join support_assignments a on a.conversation_id=c.id and a.ended_at is null where c.id=${c.id!} for update of c`;
    ensure(before, 'NOT_FOUND', '会话不存在。');
    conflict(before.revision, c.expectedRevision);
    ensure(before.status !== 'CLOSED', 'VALIDATION_FAILED', '已结束会话不能继续处理。');
    const own = before.assigned_to === actor.id;
    if (c.action === 'claim')
      ensure(before.status === 'NEW' && !before.assigned_to, 'EDIT_CONFLICT', '会话已被领取。');
    else if (c.action === 'accept')
      ensure(
        before.status === 'TRANSFER_PENDING' && before.transfer_to === actor.id,
        'PERMISSION_DENIED',
        '你不是当前转交接收人。',
      );
    else if (c.action === 'reassign')
      ensure(caps.lead, 'PERMISSION_DENIED', '仅主管可以分配或重新分配。');
    else ensure(own, 'PERMISSION_DENIED', '你已不再是此会话的当前负责人。');
    let status: SupportStatus = before.status,
      transferTo = before.transfer_to,
      assignedTo = before.assigned_to;
    if (['claim', 'accept', 'reassign'].includes(c.action)) {
      const target = c.action === 'reassign' ? c.target! : actor.id;
      const [seat] =
        await tx`select id,role,status from studio_admin_users where id=${target} for share`;
      ensure(
        seat &&
          seat.status === 'active' &&
          ['support', 'support_lead', 'owner', 'admin'].includes(seat.role),
        'VALIDATION_FAILED',
        '目标客服不在有效岗位。',
      );
      await tx`update support_assignments set ended_at=now() where conversation_id=${before.id} and ended_at is null`;
      await tx`insert into support_assignments(id,conversation_id,admin_id,assigned_by,started_at,reason) values(${randomUUID()},${before.id},${target},${actor.id},now(),${c.text ?? c.action})`;
      await tx`insert into support_participants(id,conversation_id,admin_id,joined_at) values(${randomUUID()},${before.id},${target},now()) on conflict do nothing`;
      status = 'ASSIGNED';
      transferTo = null;
      assignedTo = target;
    } else if (c.action === 'transfer') {
      ensure(before.status !== 'TRANSFER_PENDING', 'EDIT_CONFLICT', '已有待接受转交。');
      const [target] =
        await tx`select id,role,status from studio_admin_users where id=${c.target!} for share`;
      ensure(
        target &&
          target.id !== actor.id &&
          target.status === 'active' &&
          ['support', 'support_lead'].includes(target.role),
        'VALIDATION_FAILED',
        '请指定另一位有效客服。',
      );
      status = 'TRANSFER_PENDING';
      transferTo = c.target!;
    } else if (c.action === 'reply') {
      await tx`insert into support_messages(id,conversation_id,author_admin_id,body,request_id,created_at) values(${randomUUID()},${before.id},${actor.id},${c.text!},${c.requestId},now())`;
      if (before.status !== 'TRANSFER_PENDING') status = 'WAITING_USER';
    } else if (c.action === 'note')
      await tx`insert into support_internal_notes(id,conversation_id,author_admin_id,body,request_id,created_at) values(${randomUUID()},${before.id},${actor.id},${c.text!},${c.requestId},now())`;
    else if (c.action === 'wait') {
      ensure(before.status !== 'TRANSFER_PENDING', 'EDIT_CONFLICT', '转交期间不能改变等待状态。');
      status = 'WAITING_USER';
    } else if (c.action === 'close') {
      ensure(before.status !== 'TRANSFER_PENDING', 'EDIT_CONFLICT', '先处理待接受转交再结束会话。');
      status = 'CLOSED';
      transferTo = null;
      await tx`update support_assignments set ended_at=now() where conversation_id=${before.id} and ended_at is null`;
    }
    await tx`update support_conversations set status=${status},transfer_to=${transferTo},revision=revision+1,updated_at=now(),closed_at=${status === 'CLOSED' ? new Date() : null} where id=${before.id}`;
    const after = { status, assignedTo, transferTo, revision: before.revision + 1 };
    await this.supportEvent(
      tx,
      actor,
      c,
      before.id,
      {
        status: before.status,
        assignedTo: before.assigned_to,
        transferTo: before.transfer_to,
        revision: before.revision,
      },
      after,
    );
    return before.id;
  }
  private async supportEvent(
    tx: TransactionSql,
    actor: StudioActor,
    c: OperationsCommand,
    id: string,
    before: unknown,
    after: unknown,
  ) {
    await tx`insert into support_events(id,conversation_id,action,actor_id,role_snapshot,request_id,before_state,after_state,reason,created_at) values(${randomUUID()},${id},${c.action},${actor.id},${actor.role},${c.requestId},${before === null ? null : tx.json(jsonValue(before))},${tx.json(jsonValue(after))},${c.text ?? c.action},now())`;
    // Message bodies/internal notes stay in the dedicated tables; audit records only object state.
    await this.audit(
      tx,
      actor,
      { ...c, text: ['reply', 'note'].includes(c.action) ? '客服' + c.action : c.text },
      'SUPPORT_CONVERSATION',
      id,
      before,
      after,
    );
  }
  private async refund(
    tx: TransactionSql,
    actor: StudioActor,
    c: OperationsCommand,
  ): Promise<string> {
    const permission =
      c.action === 'requestRefund' ? 'CREATE' : c.action === 'cancelRefund' ? 'UPDATE' : undefined;
    if (permission)
      ensure(
        hasPermission(actor, 'REFUND', permission),
        'PERMISSION_DENIED',
        '当前岗位不能执行此退款操作。',
      );
    let before: RefundRow | undefined;
    if (c.action !== 'requestRefund')
      [before] = await tx<RefundRow[]>`select * from refund_requests where id=${c.id!} for update`;
    ensure(c.action === 'requestRefund' || before, 'NOT_FOUND', '退款申请不存在。');
    const orderId = before?.order_id ?? c.id!;
    const [order] =
      await tx`select id,buyer_id,amount_cents,status from orders where id=${orderId} for update`;
    ensure(order, 'NOT_FOUND', '关联订单不存在。');
    if (c.action === 'requestRefund') {
      ensure(
        order.status === 'PAID',
        'VALIDATION_FAILED',
        '仅已支付订单可以申请退款；当前没有可退资金。',
      );
      const amount = c.amountCents ?? order.amount_cents;
      const [total] =
        await tx`select coalesce(sum(amount_cents),0)::integer as reserved from refund_requests where order_id=${orderId} and status not in ('CANCELLED','FAILED')`;
      ensure(
        amount > 0 && amount + total.reserved <= order.amount_cents,
        'VALIDATION_FAILED',
        '退款金额超过订单剩余可退金额。',
      );
      const [payment] =
        await tx`select id,status from payment_attempts where order_id=${orderId} for share`;
      ensure(
        payment && payment.status === 'COMPLETED',
        'VALIDATION_FAILED',
        '缺少有效已完成支付依据。',
      );
      const id = 'R-' + randomUUID();
      await tx`insert into refund_requests(id,order_id,payment_id,amount_cents,reason,requester_id,status,revision,requested_at,updated_at) values(${id},${orderId},${payment.id},${amount},${c.text!},${actor.id},'REQUESTED',1,now(),now())`;
      await this.refundEvent(tx, actor, c, id, null, 'REQUESTED');
      await this.audit(tx, actor, c, 'REFUND', id, null, {
        orderId,
        paymentId: payment.id,
        amountCents: amount,
        status: 'REQUESTED',
      });
      await this.notify(tx, order.buyer_id, 'REFUND', id, '退款申请已提交');
      return id;
    }
    conflict(before!.revision, c.expectedRevision);
    let next: RefundStatus;
    if (c.action === 'cancelRefund') {
      ensure(
        ['REQUESTED', 'APPROVED', 'EXECUTION_PENDING', 'FAILED'].includes(before!.status),
        'VALIDATION_FAILED',
        '此状态不能取消退款。',
      );
      next = 'CANCELLED';
    } else if (before!.status === 'REQUESTED') {
      ensure(
        hasPermission(actor, 'REFUND', 'APPROVE'),
        'PERMISSION_DENIED',
        '退款审批需要 Owner 权限。',
      );
      ensure(order.status === 'PAID', 'VALIDATION_FAILED', '订单不再满足退款审批条件。');
      next = 'APPROVED';
      await tx`update refund_requests set approver_id=${actor.id},approved_at=now() where id=${before!.id}`;
    } else if (before!.status === 'APPROVED') {
      ensure(
        hasPermission(actor, 'REFUND', 'EXECUTE'),
        'PERMISSION_DENIED',
        '退款执行申请需要 Finance 或 Owner 权限。',
      );
      next = 'EXECUTION_PENDING';
      await tx`update refund_requests set executor_id=${actor.id},execution_requested_at=now() where id=${before!.id}`;
    } else
      throw new StudioOperationsError(
        'PAYMENT_CHANNEL_DISABLED',
        '支付渠道未接入，退款保持执行待处理；不能记录虚假的渠道成功。',
      );
    await tx`update refund_requests set status=${next},revision=revision+1,updated_at=now() where id=${before!.id}`;
    await this.refundEvent(tx, actor, c, before!.id, before!.status, next);
    await this.audit(
      tx,
      actor,
      c,
      'REFUND',
      before!.id,
      { status: before!.status, revision: before!.revision },
      { status: next, revision: before!.revision + 1 },
    );
    await this.notify(tx, order.buyer_id, 'REFUND', before!.id, REFUND_LABELS[next]);
    return before!.id;
  }
  private async refundEvent(
    tx: TransactionSql,
    actor: StudioActor,
    c: OperationsCommand,
    id: string,
    from: RefundStatus | null,
    to: RefundStatus,
  ) {
    await tx`insert into refund_events(id,refund_id,from_status,to_status,actor_id,role_snapshot,request_id,reason,created_at) values(${randomUUID()},${id},${from},${to},${actor.id},${actor.role},${c.requestId},${c.text!},now())`;
  }
  /** Trusted inbound adapter port only. No HTTP command can choose a provider outcome.
   * The application composition deliberately supplies no verifier in this phase.
   * Verification material is never persisted, returned, or placed in audit JSON. */
  async recordRefundProviderResult(input: VerifiedRefundResult) {
    ensure(this.verifyRefundResult, 'PAYMENT_CHANNEL_DISABLED', '未接入受信渠道回执验证器。');
    ensure(await this.verifyRefundResult(input), 'PERMISSION_DENIED', '渠道回执未通过验证。');
    ensure(
      input.refundId.length > 0 &&
        input.refundId.length <= 200 &&
        /^[0-9a-f-]{36}$/i.test(input.requestId) &&
        input.provider.length > 0 &&
        input.provider.length <= 80 &&
        input.providerRefundId.length > 0 &&
        input.providerRefundId.length <= 200 &&
        Number.isSafeInteger(input.amountCents) &&
        input.amountCents > 0 &&
        ['PENDING', 'FAILED', 'COMPLETED'].includes(input.outcome),
      'VALIDATION_FAILED',
      '渠道回执格式不正确。',
    );
    await this.sql.begin(async (tx) => {
      const [r] = await tx<
        RefundRow[]
      >`select * from refund_requests where id=${input.refundId} for update`;
      ensure(r, 'NOT_FOUND', '退款申请不存在。');
      const [payment] =
        await tx`select provider from payment_attempts where id=${r.payment_id!} for share`;
      ensure(
        payment && payment.provider === input.provider && r.amount_cents === input.amountCents,
        'VALIDATION_FAILED',
        '回执渠道或金额与退款依据不符。',
      );
      const [existing] =
        await tx`select refund_id,amount_cents from refund_provider_results where provider=${input.provider} and provider_refund_id=${input.providerRefundId} and outcome=${input.outcome}`;
      if (existing) {
        ensure(
          existing.refund_id === r.id && existing.amount_cents === input.amountCents,
          'IDEMPOTENCY_CONFLICT',
          '渠道回执编号冲突。',
        );
        return;
      }
      ensure(
        ['EXECUTION_PENDING', 'PROVIDER_PENDING'].includes(r.status) && r.executor_id,
        'VALIDATION_FAILED',
        '当前退款不接受渠道执行结果。',
      );
      const [execution] =
        await tx`select role_snapshot from refund_events where refund_id=${r.id} and to_status='EXECUTION_PENDING' order by created_at desc limit 1`;
      ensure(execution, 'VALIDATION_FAILED', '缺少原始退款执行授权。');
      const next: RefundStatus = input.outcome === 'PENDING' ? 'PROVIDER_PENDING' : input.outcome;
      await tx`insert into refund_provider_results(id,refund_id,provider,provider_refund_id,outcome,amount_cents,verified,received_at) values(${randomUUID()},${r.id},${input.provider},${input.providerRefundId},${input.outcome},${input.amountCents},true,now())`;
      await tx`update refund_requests set status=${next},completed_at=${next === 'COMPLETED' ? new Date() : null},revision=revision+1,updated_at=now() where id=${r.id}`;
      const effectiveActor: StudioActor = {
        id: r.executor_id,
        displayName: '已授权渠道回执',
        role: execution.role_snapshot,
        permissions: [],
      };
      const c: OperationsCommand = {
        action: 'advanceRefund',
        id: r.id,
        requestId: input.requestId,
        expectedRevision: r.revision,
        confirmed: true,
        text: '受信渠道回执：' + input.outcome,
      };
      await this.refundEvent(tx, effectiveActor, c, r.id, r.status, next);
      await this.audit(
        tx,
        effectiveActor,
        c,
        'REFUND_PROVIDER_RESULT',
        r.id,
        { status: r.status },
        {
          status: next,
          provider: input.provider,
          providerRefundId: input.providerRefundId,
          amountCents: input.amountCents,
        },
      );
      const [order] =
        await tx`select buyer_id,amount_cents,status from orders where id=${r.order_id} for update`;
      if (next === 'COMPLETED') {
        const [total] =
          await tx`select coalesce(sum(amount_cents),0)::integer as refunded from refund_requests where order_id=${r.order_id} and status='COMPLETED'`;
        if (total.refunded === order.amount_cents && order.status === 'PAID') {
          await tx`update orders set status='REFUNDED' where id=${r.order_id}`;
          await tx`update entitlements set revoked_at=now() where source_type='ORDER' and source_id=${r.order_id} and revoked_at is null`;
        }
      }
      await this.notify(tx, order.buyer_id, 'REFUND', r.id, REFUND_LABELS[next]);
    });
  }
  private async reconcile(
    tx: TransactionSql,
    actor: StudioActor,
    c: OperationsCommand,
  ): Promise<string> {
    ensure(
      hasPermission(actor, 'RECONCILIATION', 'CREATE'),
      'PERMISSION_DENIED',
      '当前岗位不能创建对账批次。',
    );
    const [order] = await tx`select id,amount_cents from orders where id=${c.id!} for share`;
    ensure(order, 'NOT_FOUND', '关联订单不存在。');
    const [payment] = await tx`select id from payment_attempts where order_id=${order.id}`;
    const id = 'RC-' + randomUUID();
    await tx`insert into reconciliation_batches(id,provider,period_start,period_end,availability,status,created_by,created_at) values(${id},'wechat_pay',current_date,current_date,'NOT_AVAILABLE_UNTIL_PAYMENT_CHANNEL_ENABLED','AWAITING_CHANNEL',${actor.id},now())`;
    await tx`insert into reconciliation_items(id,batch_id,order_id,payment_id,internal_amount_cents,result,note) values(${randomUUID()},${id},${order.id},${payment?.id ?? null},${order.amount_cents},'CHANNEL_UNAVAILABLE',${c.text!})`;
    await this.audit(tx, actor, c, 'RECONCILIATION', id, null, {
      orderId: order.id,
      availability: 'NOT_AVAILABLE_UNTIL_PAYMENT_CHANNEL_ENABLED',
      status: 'AWAITING_CHANNEL',
    });
    return id;
  }
  private async channel(
    tx: TransactionSql,
    actor: StudioActor,
    c: OperationsCommand,
  ): Promise<string> {
    ensure(
      hasPermission(actor, 'PAYMENT_CHANNEL', 'UPDATE'),
      'PERMISSION_DENIED',
      '仅 Owner 可以修改支付渠道运营状态。',
    );
    ensure(['wechat_pay', 'alipay'].includes(c.id!), 'VALIDATION_FAILED', '未知支付渠道。');
    const ch = c.channel!;
    ensure(
      ch.status !== 'ENABLED' || ch.configurationPresent,
      'VALIDATION_FAILED',
      '未配置的渠道不能标记启用。',
    );
    // Serialize the absent-row case too; stored metadata never opens a payment adapter.
    await tx`select pg_advisory_xact_lock(hashtext(${'channel:' + c.id})::bigint)`;
    const [before] =
      await tx`select * from payment_channel_operations where provider=${c.id!} for update`;
    conflict(before?.revision, c.expectedRevision);
    await tx`insert into payment_channel_operations(provider,status,configuration_present,merchant_label,revision,updated_by,updated_at) values(${c.id!},${ch.status},${ch.configurationPresent},${ch.merchantLabel},1,${actor.id},now()) on conflict(provider) do update set status=excluded.status,configuration_present=excluded.configuration_present,merchant_label=excluded.merchant_label,revision=payment_channel_operations.revision+1,updated_by=excluded.updated_by,updated_at=now()`;
    await this.audit(tx, actor, c, 'PAYMENT_CHANNEL', c.id!, before ?? null, ch);
    return c.id!;
  }
  private async contentSubmission(
    tx: TransactionSql,
    actor: StudioActor,
    c: OperationsCommand,
  ): Promise<string> {
    ensure(
      c.action === 'submitContent' && hasPermission(actor, 'TEST', 'UPDATE'),
      'PERMISSION_DENIED',
      '当前岗位不能提交内容核对。',
    );
    const [test] =
      await tx`select t.id,t.revision,w.id as world_id,w.slug,w.status as world_status from studio_tests t join studio_worlds w on w.id=t.world_id where t.id=${c.id!} for share of t,w`;
    ensure(test, 'NOT_FOUND', '内容不存在。');
    ensure(
      isEditableStudioWorld({ id: test.world_id, slug: test.slug, status: test.world_status }),
      'PERMISSION_DENIED',
      'F3 冻结内容不能变更或提交交接。',
    );
    conflict(test.revision, c.expectedRevision);
    await tx`insert into studio_content_review_submissions(id,test_id,draft_revision,submitted_by,request_id,reason,created_at) values(${randomUUID()},${test.id},${test.revision},${actor.id},${c.requestId},${c.text!},now()) on conflict(test_id,draft_revision) do nothing`;
    await this.audit(tx, actor, c, 'CONTENT_REVIEW', test.id, null, {
      revision: test.revision,
      submitted: true,
      published: false,
    });
    return test.id;
  }
  async search(actor: StudioActor, query: string) {
    const q = query.trim().toLowerCase();
    ensure(q.length <= 80, 'VALIDATION_FAILED', '搜索条件过长。');
    if (!q) return [];
    const results: {
      category: string;
      label: string;
      number: string;
      href: string;
      previewOnly: false;
    }[] = [];
    // Search canonical data directly, so pagination of the dashboard is not a lookup boundary.
    if (hasPermission(actor, 'USER', 'READ', 'SUPPORT'))
      await this.sql.begin(async (tx) => {
        await this.actor(tx, actor);
        const all = hasPermission(actor, 'USER', 'READ', 'ALL');
        const phone = /^1[3-9][0-9]{9}$/.test(q);
        const rows =
          await tx`select u.id,n.number,coalesce(l.display_name,w.display_name,'用户') as name from users u left join business_user_numbers n on n.user_id=u.id
        left join lateral(select c.display_name,c.login_name_normalized from auth_identities i join local_mock_credentials c on c.auth_identity_id=i.id where i.user_id=u.id and i.disabled_at is null order by i.created_at desc limit 1)l on true
        left join lateral(select c.display_name,c.login_name_normalized from auth_identities i join web_credentials c on c.auth_identity_id=i.id where i.user_id=u.id and i.disabled_at is null order by i.created_at desc limit 1)w on true
        where strpos(coalesce(n.number,''),${q})>0 or strpos(lower(coalesce(l.display_name,w.display_name,'')),${q})>0
          or (${all} and (strpos(lower(coalesce(l.login_name_normalized,'')),${q})>0 or strpos(lower(coalesce(w.login_name_normalized,'')),${q})>0))
          or (${phone} and (l.login_name_normalized=${q} or exists(select 1 from auth_identities i where i.user_id=u.id and i.provider='phone' and i.provider_subject=${q} and i.verified_at is not null and i.disabled_at is null)))
        order by u.id limit 50`;
        for (const u of rows)
          results.push({
            category: '用户',
            label: u.name,
            number: u.number ?? '',
            href: '/users/user/' + encodeURIComponent(u.id),
            previewOnly: false,
          });
      });
    await this.sql.begin('isolation level repeatable read', async (tx) => {
      await this.actor(tx, actor);
      if (hasPermission(actor, 'ORDER', 'READ'))
        for (const o of await tx`select id,product_snapshot->>'title' as title from orders where strpos(lower(id),${q})>0 or strpos(lower(product_snapshot->>'title'),${q})>0 order by created_at desc limit 50`)
          results.push({
            category: '订单',
            label: o.title,
            number: o.id,
            href: '/orders/' + encodeURIComponent(o.id),
            previewOnly: false,
          });
      if (hasPermission(actor, 'ORDER', 'READ'))
        for (const p of await tx`select id,order_id,provider,status from payment_attempts where strpos(lower(id),${q})>0 order by created_at desc limit 50`)
          results.push({
            category: '支付',
            label: p.provider + ' · ' + p.status,
            number: p.id,
            href: '/payments?order=' + encodeURIComponent(p.order_id),
            previewOnly: false,
          });
      if (hasPermission(actor, 'REFUND', 'READ'))
        for (const r of await tx`select id,order_id,status from refund_requests where strpos(lower(id),${q})>0 order by requested_at desc limit 50`)
          results.push({
            category: '退款',
            label: REFUND_LABELS[r.status as RefundStatus],
            number: r.id,
            href: '/payments/refunds?order=' + encodeURIComponent(r.order_id),
            previewOnly: false,
          });
      if (hasPermission(actor, 'SUPPORT', 'READ', 'SUPPORT')) {
        const lead = operationsCapabilities(actor).lead;
        for (const c of await tx`select c.id,c.subject from support_conversations c left join support_assignments a on a.conversation_id=c.id and a.ended_at is null left join business_user_numbers n on n.user_id=c.user_id
          where (${lead} or a.admin_id=${actor.id} or c.transfer_to=${actor.id} or c.status='NEW' or (c.status='CLOSED' and exists(select 1 from support_assignments h where h.conversation_id=c.id and h.admin_id=${actor.id})))
          and (strpos(lower(c.id),${q})>0 or strpos(lower(c.subject),${q})>0 or strpos(coalesce(n.number,''),${q})>0) order by c.updated_at desc limit 50`)
          results.push({
            category: '客服会话',
            label: c.subject,
            number: c.id,
            href: '/support?conversation=' + encodeURIComponent(c.id),
            previewOnly: false,
          });
      }
    });
    return results;
  }
  /** Canonical authenticated user APIs never accept another user or admin ID from a payload. */
  async userInbox(userId: string) {
    return this.sql.begin('isolation level repeatable read', async (tx) => {
      const [user] = await tx`select id,status from users where id=${userId} for share`;
      ensure(user && user.status === 'active', 'PERMISSION_DENIED', '账号无权访问消息。');
      const conversations = [];
      for (const c of await tx`select id,subject,status,revision from support_conversations where user_id=${userId} order by updated_at desc limit 100`) {
        const messages = (
          await tx`select id,body,author_user_id,created_at,sequence from support_messages where conversation_id=${c.id} order by sequence limit 500`
        ).map((m) => ({
          id: m.id,
          text: m.body,
          from: m.author_user_id ? 'USER' : 'PLATFORM',
          at: at(m.created_at),
          sequence: Number(m.sequence),
        }));
        conversations.push({
          id: c.id,
          subject: c.subject,
          status: c.status,
          revision: c.revision,
          messages,
        });
      }
      const notifications = (
        await tx`select id,kind,title,body,entity_id,created_at,read_at from system_notifications where user_id=${userId} order by created_at desc limit 100`
      ).map((n) => ({
        id: n.id,
        kind: n.kind,
        title: n.title,
        body: n.body,
        entityId: n.entity_id,
        at: at(n.created_at),
        readAt: n.read_at ? at(n.read_at) : null,
      }));
      const [number] = await tx`select number from business_user_numbers where user_id=${userId}`;
      return {
        businessUserNumber: number?.number ?? null,
        conversations,
        notifications,
        userToUserImEnabled: false,
      };
    });
  }
  async userMessage(
    userId: string,
    input: { conversationId: string; requestId: string; text: string; expectedRevision: number },
  ) {
    ensure(
      input.text.trim().length > 0 &&
        input.text.trim().length <= 2000 &&
        /^[0-9a-f-]{36}$/i.test(input.requestId),
      'VALIDATION_FAILED',
      '消息或请求号无效。',
    );
    await this.sql.begin(async (tx) => {
      const [user] = await tx`select id,status from users where id=${userId} for share`;
      ensure(user && user.status === 'active', 'PERMISSION_DENIED', '账号无权发送消息。');
      const [c] =
        await tx`select id,user_id,status,revision from support_conversations where id=${input.conversationId} for update`;
      ensure(c && c.user_id === userId, 'PERMISSION_DENIED', '不能访问其他用户的服务会话。');
      const [existing] =
        await tx`select conversation_id,body from support_messages where author_user_id=${userId} and request_id=${input.requestId}`;
      if (existing) {
        ensure(
          existing.conversation_id === c.id && existing.body === input.text.trim(),
          'IDEMPOTENCY_CONFLICT',
          '请求号已用于另一条消息。',
        );
        return;
      }
      conflict(c.revision, input.expectedRevision);
      ensure(c.status !== 'CLOSED', 'VALIDATION_FAILED', '会话已结束。');
      await tx`insert into support_messages(id,conversation_id,author_user_id,body,request_id,created_at) values(${randomUUID()},${c.id},${userId},${input.text.trim()},${input.requestId},now())`;
      await tx`update support_conversations set status=${c.status === 'TRANSFER_PENDING' ? 'TRANSFER_PENDING' : c.status === 'NEW' ? 'NEW' : 'WAITING_SUPPORT'},revision=revision+1,updated_at=now() where id=${c.id}`;
    });
    return this.userInbox(userId);
  }
  async userCreateConversation(
    userId: string,
    input: { requestId: string; subject: string; text: string },
  ) {
    ensure(
      input.subject.trim().length >= 2 &&
        input.subject.trim().length <= 120 &&
        input.text.trim().length > 0 &&
        input.text.trim().length <= 2000 &&
        /^[0-9a-f-]{36}$/i.test(input.requestId),
      'VALIDATION_FAILED',
      '服务问题内容无效。',
    );
    await this.sql.begin(async (tx) => {
      const [user] = await tx`select id,status from users where id=${userId} for share`;
      ensure(user && user.status === 'active', 'PERMISSION_DENIED', '账号无权创建服务问题。');
      await tx`select pg_advisory_xact_lock(hashtext(${'user-support:' + userId + ':' + input.requestId})::bigint)`;
      const [existing] =
        await tx`select m.body,c.subject from support_messages m join support_conversations c on c.id=m.conversation_id where m.author_user_id=${userId} and m.request_id=${input.requestId}`;
      if (existing) {
        ensure(
          existing.subject === input.subject.trim() && existing.body === input.text.trim(),
          'IDEMPOTENCY_CONFLICT',
          '请求号已用于另一条服务问题。',
        );
        return;
      }
      const id = 'S-' + randomUUID();
      await tx`insert into support_conversations(id,user_id,subject,status,revision,created_at,updated_at) values(${id},${userId},${input.subject.trim()},'NEW',1,now(),now())`;
      await tx`insert into support_participants(id,conversation_id,user_id,joined_at) values(${randomUUID()},${id},${userId},now())`;
      await tx`insert into support_messages(id,conversation_id,author_user_id,body,request_id,created_at) values(${randomUUID()},${id},${userId},${input.text.trim()},${input.requestId},now())`;
    });
    return this.userInbox(userId);
  }
  async userReceipt(userId: string, conversationId: string, lastReadSequence: number) {
    ensure(
      Number.isSafeInteger(lastReadSequence) && lastReadSequence >= 0,
      'VALIDATION_FAILED',
      '消息回执无效。',
    );
    await this.sql.begin(async (tx) => {
      const [user] = await tx`select id,status from users where id=${userId} for share`;
      ensure(user && user.status === 'active', 'PERMISSION_DENIED', '账号无权确认消息。');
      const [c] =
        await tx`select id,user_id from support_conversations where id=${conversationId} for share`;
      ensure(c && c.user_id === userId, 'PERMISSION_DENIED', '不能确认其他用户的消息。');
      const [max] =
        await tx`select coalesce(max(sequence),0)::bigint as maximum from support_messages where conversation_id=${conversationId}`;
      ensure(
        lastReadSequence <= Number(max.maximum),
        'VALIDATION_FAILED',
        '回执超过实际消息序号。',
      );
      await tx`insert into support_receipts(conversation_id,user_id,last_read_sequence,updated_at) values(${conversationId},${userId},${lastReadSequence},now()) on conflict(conversation_id,user_id) do update set last_read_sequence=greatest(support_receipts.last_read_sequence,excluded.last_read_sequence),updated_at=now()`;
    });
  }
}
