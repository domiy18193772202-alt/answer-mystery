import type {
  EntitlementType,
  OrderStatus,
  Product,
  ProductType,
  RewardEvent,
} from '@answer-mystery/domain/growth';
import type {
  QuestionType,
  TestStatus,
  ValidationSeverity,
} from '@answer-mystery/domain/studio-authoring';

export const TEST_STATUS_LABELS = {
  draft: '草稿',
  internal: '内部审阅',
  published: '已上线',
  offline: '已下线',
} as const satisfies Readonly<Record<TestStatus, string>>;

export const QUESTION_TYPE_LABELS = {
  'single-choice': '单项选择',
  binary: '二选一',
  slider: '倾向刻度',
  'image-choice': '图片选择',
  ranking: '偏好排序',
  allocation: '比例分配',
  'multi-select': '多项选择',
} as const satisfies Readonly<Record<QuestionType, string>>;

export const VALIDATION_SEVERITY_LABELS = {
  blocker: '发布前必须处理',
  warning: '建议检查',
} as const satisfies Readonly<Record<ValidationSeverity, string>>;

export const LIFECYCLE_STATUS_LABELS = {
  GUEST: '游客',
  REGISTERED: '已注册',
} as const;

export const PROFILE_CONFIDENCE_LABELS: Readonly<Record<string, string>> = {
  LOW: '刚开始认识这位用户',
  EMERGING: '画像正在丰富',
  MEDIUM: '已看到不同情境中的倾向',
  DEVELOPING: '已看到不同情境中的倾向',
  HIGH: '一些阶段倾向逐渐稳定',
  ESTABLISHED: '一些阶段倾向逐渐稳定',
};

export const PROFILE_CHANGE_LABELS: Readonly<Record<string, string>> = {
  INSUFFICIENT_EVIDENCE: '还需要更多探索',
  STABLE: '整体保持稳定',
  CONTEXT_VARIATION: '不同情境中呈现出变化',
  MEANINGFUL_CHANGE: '出现了值得留意的阶段变化',
  NONE: '暂无明显变化',
};

export const ORDER_STATUS_LABELS = {
  CREATED: '已创建',
  PENDING_PAYMENT: '待完成',
  PAID: '已完成',
  CANCELLED: '已取消',
  EXPIRED: '已过期',
  REFUNDED: '已退款',
} as const satisfies Readonly<Record<OrderStatus, string>>;

export const PRODUCT_TYPE_LABELS = {
  TEST_ACCESS: '单个秘境',
  REPORT_ACCESS: '深度报告',
  MEMBERSHIP: '会员方案',
  BUNDLE: '组合方案',
} as const satisfies Readonly<Record<ProductType, string>>;

export const PRODUCT_STATUS_LABELS = {
  DRAFT: '草稿',
  ACTIVE: '开放中',
  RETIRED: '已停止',
} as const satisfies Readonly<Record<Product['status'], string>>;

export const AVAILABILITY_LABELS = {
  FREE: '免费开放',
  PAID: '单独购买',
  MEMBERSHIP: '会员开放',
  ENERGY: '能量兑换',
  CAMPAIGN: '活动开放',
} as const satisfies Readonly<Record<Product['availability'], string>>;

export const ENTITLEMENT_TYPE_LABELS = {
  TEST_ACCESS: '秘境使用权',
  REPORT_ACCESS: '深度报告使用权',
  MEMBERSHIP: '会员权益',
  BUNDLE_ACCESS: '组合内容使用权',
} as const satisfies Readonly<Record<EntitlementType, string>>;

export const REWARD_EVENT_LABELS = {
  REFERRAL_QUALIFIED: '有效邀请完成探索并保存账号',
  IDENTITY_BOUND: '游客记录归档到账户',
  PURCHASE: '完成购买',
  CAMPAIGN: '运营活动',
  OFFICIAL_GIFT: '官方赠送',
} as const satisfies Readonly<Record<RewardEvent, string>>;

export const LIFECYCLE_EVENT_LABELS = {
  FIRST_SEEN: '首次来到答案秘境',
  REGISTERED: '创建账号',
  TEST_COMPLETED: '完成一次探索',
  RETAKE: '再次探索同一秘境',
  PROFILE_CHECKPOINT: '形成新的阶段画像记录',
  CLAIM_CONTINUITY: '游客记录已归档到账户',
  REWARD: '能量发生变化',
  ORDER: '订单状态更新',
} as const;

export const TECHNICAL_TERM_LABELS = {
  experienceVersion: '体验版本',
  currentPublication: '当前线上版本',
  resultSnapshot: '历史结果',
  identityClaim: '游客记录归档到账户',
  publishedModel: '当前线上结果模型',
  profileCheckpoint: '阶段画像记录',
  retake: '再次测试',
  anonymousIdentity: '游客',
  authIdentity: '登录方式',
  entitlement: '使用权益',
  referral: '邀请关系',
  offer: '活动方案',
} as const;

export function formatMoney(amountCents: number, currency: 'CNY' = 'CNY'): string {
  if (currency !== 'CNY') return `${amountCents / 100} ${currency}`;
  return new Intl.NumberFormat('zh-CN', {
    style: 'currency',
    currency: 'CNY',
    minimumFractionDigits: 2,
  }).format(amountCents / 100);
}

export function formatStudioDate(value: string | null): string {
  if (!value) return '尚无记录';
  return new Intl.DateTimeFormat('zh-CN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}
