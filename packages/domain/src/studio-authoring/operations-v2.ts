import type { StudioRole } from './contracts';
import type { operationsCapabilities } from './rbac';

export type SupportStatus =
  'NEW' | 'ASSIGNED' | 'WAITING_USER' | 'WAITING_SUPPORT' | 'TRANSFER_PENDING' | 'CLOSED';
export type RefundStatus =
  | 'REQUESTED'
  | 'APPROVED'
  | 'EXECUTION_PENDING'
  | 'PROVIDER_PENDING'
  | 'FAILED'
  | 'COMPLETED'
  | 'CANCELLED';
export type PaymentChannelStatus =
  'NOT_CONFIGURED' | 'CONFIG_INCOMPLETE' | 'DISABLED' | 'ENABLED' | 'DEGRADED';
export interface OperationsTier {
  id: string;
  name: string;
  enabled: boolean;
  sortOrder: number;
  revision: number;
  priceCents: number;
  days: number;
  rights: string;
  discountBps: number;
  pointsMultiplierBps: number;
  testAccessIds: string[];
  contentAccessIds: string[];
}
export interface OperationsMessage {
  id: string;
  kind: 'customer' | 'reply' | 'note';
  text: string;
  author: string;
  at: string;
  sequence?: number;
  read?: boolean;
}
export interface OperationsConversation {
  id: string;
  userId: string;
  userNumber: string;
  userName: string;
  accountStatus: string;
  subject: string;
  assignedTo: string | null;
  transferTo: string | null;
  status: SupportStatus;
  revision: number;
  messages: OperationsMessage[];
  history: { at: string; action: string; actor: string }[];
}
export interface OperationsRefund {
  id: string;
  orderId: string;
  paymentId: string | null;
  amountCents: number;
  reason: string;
  status: RefundStatus;
  revision: number;
  requesterId: string;
  approverId: string | null;
  executorId: string | null;
  history: string[];
}
export interface OperationsOrder {
  id: string;
  title: string;
  amountCents: number;
  status: string;
  createdAt: string;
  userNumber: string;
  userHref: string | null;
  payments: { id: string; provider: string; status: string }[];
}
export interface OperationsState {
  enabled: true;
  actorId: string;
  actorKey: string;
  actorRole: StudioRole;
  revision: number;
  capabilities: ReturnType<typeof operationsCapabilities>;
  users: {
    id: string;
    kind: 'user';
    number: string;
    name: string;
    status: string;
    loginName: string | null;
  }[];
  seats: { id: string; name: string; role: 'support' | 'support_lead' }[];
  conversations: OperationsConversation[];
  supportMetrics: Record<SupportStatus, number> | null;
  tiers: OperationsTier[];
  refunds: OperationsRefund[];
  orders: OperationsOrder[];
  plans: {
    id: string;
    tierId: string;
    priceCents: number;
    days: number;
    enabled: boolean;
    startsAt: string;
    expiresAt: string | null;
    revision: number;
  }[];
  memberships: {
    userId: string;
    tierId: string;
    status: string;
    startsAt: string;
    expiresAt: string;
    revision: number;
    sourceOrderId: string | null;
  }[];
  adjustments: {
    userId: string;
    tierId: string;
    reason: string;
    kind: string;
    before: unknown;
    after: unknown;
    operator: string;
    at: string;
  }[];
  submissions: { testId: string; revision: number; name: string; submittedBy: string }[];
  reconciliations: { id: string; orderId: string; conclusion: string }[];
  paymentChannels: {
    provider: string;
    status: PaymentChannelStatus;
    configurationPresent: boolean;
    merchantLabel: string;
    revision: number;
  }[];
  audit: {
    entityType: string;
    entityId: string;
    action: string;
    reason: string;
    operator: string;
    at: string;
    requestId: string;
  }[];
}
export interface OperationsCommand {
  action:
    | 'saveTier'
    | 'savePlan'
    | 'createConversation'
    | 'claim'
    | 'reply'
    | 'note'
    | 'wait'
    | 'transfer'
    | 'accept'
    | 'reassign'
    | 'close'
    | 'requestRefund'
    | 'advanceRefund'
    | 'cancelRefund'
    | 'reconcile'
    | 'adjustMember'
    | 'revokeMember'
    | 'submitContent'
    | 'setChannel'
    | 'backfillNumbers';
  requestId: string;
  expectedRevision: number;
  id?: string;
  target?: string;
  text?: string;
  confirmed?: boolean;
  tier?: OperationsTier;
  amountCents?: number;
  startsAt?: string;
  expiresAt?: string;
  sourceOrderId?: string;
  planId?: string;
  membershipKind?: 'GRANT' | 'RENEW' | 'UPGRADE' | 'DOWNGRADE' | 'ADJUST';
  channel?: { status: PaymentChannelStatus; configurationPresent: boolean; merchantLabel: string };
  plan?: {
    id: string;
    tierId: string;
    priceCents: number;
    days: number;
    enabled: boolean;
    startsAt: string;
    expiresAt: string | null;
  };
}
export const REFUND_LABELS: Record<RefundStatus, string> = {
  REQUESTED: '申请待审',
  APPROVED: '已批准 · 等待执行',
  EXECUTION_PENDING: '执行待处理 · 渠道未接入',
  PROVIDER_PENDING: '等待渠道回执',
  FAILED: '渠道执行失败',
  COMPLETED: '退款已完成',
  CANCELLED: '已取消',
};
export const SUPPORT_LABELS: Record<SupportStatus, string> = {
  NEW: '待领取',
  ASSIGNED: '处理中',
  WAITING_USER: '等待用户',
  WAITING_SUPPORT: '等待客服',
  TRANSFER_PENDING: '转交待接受',
  CLOSED: '已结束',
};
