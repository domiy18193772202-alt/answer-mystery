import type {
  EntitlementType,
  OrderStatus,
  Product,
  ProductType,
  RewardEvent,
} from '@answer-mystery/domain/growth';
import type {
  StudioRole,
  AdminResource,
  AdminAction,
  QuestionType,
  TestStatus,
  ValidationSeverity,
} from '@answer-mystery/domain/studio-authoring';

export const ADMIN_ROLE_LABELS: Record<StudioRole, string> = {
  owner: '负责人',
  admin: '运营管理员',
  editor: '内容运营',
  finance: '财务',
  support: '客服',
  support_lead: '客服主管',
  analyst: '数据查看员',
};
export const ADMIN_RESOURCE_LABELS: Record<AdminResource, string> = {
  WORLD: '世界',
  TEST: '测评内容',
  QUESTION: '题库',
  CHARACTER: '角色',
  MODEL: '匹配规则',
  PUBLICATION: '发布版本',
  USER: '用户',
  MEMBER: '会员',
  PRODUCT: '商品与权益',
  ORDER: '订单与支付',
  GROWTH: '营销与数据',
  REWARD: '积分奖励',
  WITHDRAWAL: '提现',
  CREATOR_SUBMISSION: '投稿',
  ADMIN: '管理员',
  ROLE: '岗位权限',
  AUDIT_LOG: '操作记录',
  SYSTEM_SETTING: '系统设置',
  SUPPORT: '客服会话',
  SUPPORT_QUEUE: '客服队列分配',
  REFUND: '退款',
  RECONCILIATION: '对账',
  PAYMENT_CHANNEL: '支付渠道运营',
};
export const ADMIN_ACTION_LABELS: Record<AdminAction, string> = {
  READ: '查看',
  CREATE: '新增',
  UPDATE: '修改',
  DELETE: '删除',
  ARCHIVE: '归档',
  PUBLISH: '发布',
  OFFLINE: '下线',
  ROLLBACK: '回退',
  ASSIGN: '分配权限',
  DISABLE: '停用',
  APPROVE: '审批',
  EXECUTE: '执行申请',
};
export function scopeLabel(scope: string) {
  return scope === 'ALL' ? '授权业务范围' : scope === 'SUPPORT' ? '客服允许的信息' : '未知范围';
}
export function entityLabel(type: string) {
  return (
    (
      {
        World: '世界',
        Test: '测评内容',
        Question: '题目',
        Option: '选项',
        Character: '角色',
        Asset: '素材',
        ADMIN: '管理员',
        Admin: '管理员',
        Product: '商品',
        Order: '订单',
      } as Record<string, string>
    )[type] ?? '业务记录'
  );
}
export function auditActionLabel(action: string) {
  const exact: Record<string, string> = {
    ADMIN_LOGIN: '管理员登录',
    ADMIN_LOGOUT: '管理员退出',
    CREATE_ADMIN: '新增管理员',
    ASSIGN_ADMIN_ROLE: '调整管理员岗位',
    DISABLE_ADMIN: '停用管理员',
    SAVE_PRODUCT: '保存商品',
    SAVE_OFFER: '保存活动方案',
    SAVE_REWARD_RULE: '保存积分规则',
    REFUND_ORDER: '订单退款',
    PUBLISH_TEST: '发布测评',
    OFFLINE_TEST: '下线测评',
  };
  if (exact[action]) return exact[action];
  const names: Record<string, string> = {
    WORLD: '世界',
    TEST: '测评',
    QUESTION: '题目',
    OPTION: '选项',
    OPTION_WEIGHT: '选项倾向',
    CHARACTER: '角色',
    CHARACTER_VECTOR: '角色倾向',
    RESULT_TEMPLATE: '结果文案',
    COMMERCIAL_CONFIG: '商品展示',
    ASSET: '素材',
    CANONICAL: '正式内容',
    CONTENT_PACK: '内容包',
    QUESTIONS: '题目顺序',
  };
  const verbs: Record<string, string> = {
    CREATE: '新增',
    UPDATE: '修改',
    DELETE: '删除',
    DUPLICATE: '复制',
    IMPORT: '导入',
    REORDER: '调整',
  };
  const [verb, ...subject] = action.split('_');
  return names[subject.join('_')] && verbs[verb]
    ? `${verbs[verb]}${names[subject.join('_')]}`
    : '业务操作';
}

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
