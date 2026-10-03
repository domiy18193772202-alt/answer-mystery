export const studioNavigation = [
  { label: '首页', href: '/', description: '今日经营与待办' },
  { label: '用户中心', href: '/users', description: '一次查找，沿对象处理' },
  { label: '内容运营', href: '/content', description: '草稿、检查与发布' },
  { label: '交易中心', href: '/orders', description: '订单、支付与核对' },
  { label: '营销中心', href: '/marketing', description: '会员、奖励与活动' },
  { label: '数据中心', href: '/data', description: '分析与只读观察' },
  { label: '系统管理', href: '/system', description: '人员、权限与状态' },
] as const;
export const studioSecondaryNavigation: Readonly<
  Record<string, readonly { label: string; href: string }[]>
> = {
  '/users': [{ label: '用户查找', href: '/users' }],
  '/content': [
    { label: '内容工作台', href: '/content' },
    { label: '世界', href: '/worlds' },
    { label: '题库', href: '/questions' },
    { label: '角色', href: '/characters' },
    { label: '素材', href: '/assets' },
    { label: '待发布与版本', href: '/publications' },
    { label: '发布前检查', href: '/validation' },
  ],
  '/orders': [
    { label: '订单', href: '/orders' },
    { label: '支付', href: '/payments' },
    { label: '退款', href: '/payments/refunds' },
    { label: '对账', href: '/payments/reconciliation' },
    { label: '交易异常', href: '/payments/exceptions' },
    { label: '支付设置', href: '/payments/settings' },
    { label: '商品与售卖方案', href: '/commerce' },
  ],
  '/marketing': [
    { label: '营销工作台', href: '/marketing' },
    { label: '会员等级与权益', href: '/members' },
    { label: '售卖方案', href: '/members/products' },
    { label: '分享奖励与积分规则', href: '/marketing/rewards' },
    { label: '活动', href: '/marketing/offers' },
  ],
  '/system': [
    { label: '系统状态', href: '/system' },
    { label: '管理员', href: '/system/admins' },
    { label: '角色权限', href: '/system/roles' },
    { label: '操作记录', href: '/audit' },
  ],
};
export function navigationGroup(pathname: string): string {
  const first = pathname.split('/')[1] ?? '';
  if (
    [
      'tests',
      'worlds',
      'questions',
      'characters',
      'assets',
      'dimensions',
      'matrix',
      'simulator',
      'portfolio',
      'content-packs',
      'preview',
      'validation',
      'publications',
    ].includes(first)
  )
    return '/content';
  if (['payments', 'finance', 'commerce'].includes(first)) return '/orders';
  if (['members', 'growth'].includes(first)) return '/marketing';
  if (['analytics', 'profiles'].includes(first)) return '/data';
  if (first === 'audit') return '/system';
  return (
    studioNavigation.find(
      (item) =>
        item.href !== '/' && (pathname === item.href || pathname.startsWith(item.href + '/')),
    )?.href ?? '/'
  );
}
