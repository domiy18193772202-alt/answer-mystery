export const REVIEW_ACCOUNTS = [
  { key: 'owner', label: 'Owner · 经营总控', role: 'owner', home: '/' },
  { key: 'admin', label: 'Admin · 运营任务', role: 'admin', home: '/' },
  { key: 'editor', label: 'Editor · 内容工作台', role: 'editor', home: '/content' },
  { key: 'finance', label: 'Finance · 交易工作台', role: 'finance', home: '/orders' },
  { key: 'analyst', label: 'Analyst · 只读分析', role: 'analyst', home: '/data' },
  { key: 'support-lead', label: 'Support Lead · 客服主管', role: 'support_lead', home: '/support' },
  { key: 'support-a', label: 'Support A · 坐席', role: 'support', home: '/support' },
  { key: 'support-b', label: 'Support B · 坐席', role: 'support', home: '/support' },
] as const;
export type ReviewAccountKey = (typeof REVIEW_ACCOUNTS)[number]['key'];
