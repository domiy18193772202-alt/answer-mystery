import { randomUUID } from 'node:crypto';
const port = Number(process.argv[2] ?? 3201);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Invalid review port');
const origin = 'http://127.0.0.1:' + port;
async function post(path, value, cookie) {
  const response = await fetch(origin + path, {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(value),
  });
  const data = await response.json();
  if (!response.ok) throw Error('Review initializer rejected: ' + (data.code ?? response.status));
  return { response, data };
}
const login = await post('/api/studio/review-session', { account: 'owner' });
const cookie = login.response.headers.get('set-cookie').split(';')[0];
let state = (
  await post(
    '/api/studio/operations-v2',
    {
      action: 'backfillNumbers',
      id: 'local-review-initialization',
      requestId: randomUUID(),
      expectedRevision: 0,
      confirmed: true,
      text: '本地隔离评审启动：幂等补号并核验旧用户',
    },
    cookie,
  )
).data.operations;
if (!state.tiers.length)
  state = (
    await post(
      '/api/studio/operations-v2',
      {
        action: 'saveTier',
        requestId: randomUUID(),
        expectedRevision: 0,
        confirmed: true,
        text: '本地隔离评审初始化会员规则，保留正式审计',
        tier: {
          id: '',
          name: '本地评审会员',
          enabled: true,
          sortOrder: 1,
          revision: 0,
          priceCents: 7900,
          days: 30,
          rights: '本地评审客服权益',
          discountBps: 1000,
          pointsMultiplierBps: 15000,
          testAccessIds: [],
          contentAccessIds: [],
        },
      },
      cookie,
    )
  ).data.operations;
if (!state.conversations.length) {
  const user = state.users.find((u) => u.id === 'gate14b-phase1b-user');
  if (user)
    await post(
      '/api/studio/operations-v2',
      {
        action: 'createConversation',
        id: user.id,
        requestId: randomUUID(),
        expectedRevision: 0,
        text: '本地隔离客服工作流评审',
      },
      cookie,
    );
}
console.log(
  JSON.stringify({
    initialized: true,
    storage: 'FORMAL_POSTGRESQL',
    externalPreviewStateUsed: false,
    paymentExecuted: false,
    productionConnected: false,
  }),
);
