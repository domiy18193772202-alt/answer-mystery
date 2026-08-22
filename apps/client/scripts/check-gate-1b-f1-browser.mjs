const ANSWER_CASES = [
  {
    id: 'CASE_A',
    codes: ['B', 'D', 'A', 'C'],
    record: [
      { code: 'B', text: '01B先稳住人心让所有人知道秩序仍然存在。' },
      { code: 'D', text: '02D独自承担决定不让争论继续消耗行动窗口。' },
      { code: 'A', text: '03A剩余资源先知道手里还握有什么。' },
      { code: 'C', text: '04C公开共同成果让所有参与者看见自己的位置。' },
    ],
  },
  {
    id: 'CASE_B',
    codes: ['A', 'C', 'D', 'B'],
    record: [
      { code: 'A', text: '01A先确认情报把未知变少，再安排下一步。' },
      { code: 'C', text: '02C选择可逆方案先走一步，再根据反馈修正。' },
      { code: 'D', text: '03D长期代价不让一次应急破坏更远的布局。' },
      { code: 'B', text: '04B为下一阶段留人胜利之后仍需要有人维持秩序。' },
    ],
  },
];

const NAVIGATION_CASES = [
  { label: '探索', path: '/', heading: '三国秘境' },
  { label: '发现', path: '/worlds', heading: '世界正在打开' },
  { label: '图鉴', path: '/collection', heading: '身份图鉴' },
  { label: '我的', path: '/my-mystery', heading: '此刻的我， 像一位观局者' },
];

const RESPONSIVE_CASES = [
  { id: '360', width: 360, height: 800 },
  { id: '390', width: 390, height: 844 },
  { id: '768', width: 768, height: 1024 },
  { id: '1440', width: 1440, height: 900 },
];

function ensure(condition, message) {
  if (!condition) throw new Error(message);
}

function sameJson(actual, expected) {
  return JSON.stringify(actual) === JSON.stringify(expected);
}

async function runAnswerCase(tab, baseUrl, testCase) {
  const playwright = tab.playwright;
  await tab.goto(`${baseUrl}/test/intro?motion=reduced`);
  await playwright.getByRole('button', { name: '我准备好了' }).click();

  for (let index = 0; index < testCase.codes.length; index += 1) {
    const code = testCase.codes[index];
    await playwright.getByRole('radio', { name: new RegExp(`^${code} `) }).click();
    await playwright
      .getByRole('button', {
        name: index === testCase.codes.length - 1 ? '完成这次探索' : '确认这一选择',
      })
      .click();
  }

  await playwright
    .getByRole('heading', { name: '诸葛亮', exact: true })
    .waitFor({ state: 'visible', timeoutMs: 5000 });
  ensure((await tab.url()) === `${baseUrl}/result`, `${testCase.id}: Result URL 不正确`);
  await playwright.getByRole('button', { name: '查看本次记录', exact: true }).click();

  const record = await playwright.locator('.record-panel li').evaluateAll((items) =>
    items.map((item) => ({
      code: item.getAttribute('data-answer-code'),
      text: item.textContent.replace(/\s+/g, ' ').trim(),
    })),
  );
  ensure(sameJson(record, testCase.record), `${testCase.id}: Result 记录与真实选择不一致`);
  return record;
}

async function checkNavigation(tab, baseUrl) {
  const playwright = tab.playwright;
  await tab.goto(`${baseUrl}/?motion=reduced`);
  const results = [];

  for (const testCase of NAVIGATION_CASES) {
    await playwright.getByRole('button', { name: testCase.label, exact: true }).click();
    await playwright
      .getByRole('heading', { name: testCase.heading, exact: true })
      .waitFor({ state: 'visible', timeoutMs: 5000 });
    const expectedUrl = `${baseUrl}${testCase.path}`;
    const button = playwright.getByRole('button', { name: testCase.label, exact: true });
    const ariaCurrent = await button.getAttribute('aria-current');
    const activeClass = await button.getAttribute('class');
    const activeCount = await playwright
      .locator('.bottom-navigation button[aria-current="page"]')
      .count();

    ensure((await tab.url()) === expectedUrl, `${testCase.label}: URL 不正确`);
    ensure(ariaCurrent === 'page', `${testCase.label}: 缺少 aria-current=page`);
    ensure(activeClass?.split(' ').includes('is-active'), `${testCase.label}: 缺少激活指示器`);
    ensure(activeCount === 1, `${testCase.label}: 必须且只能有一个当前导航项`);
    results.push({ ...testCase, url: expectedUrl, ariaCurrent, activeCount });
  }

  return results;
}

async function checkResponsive(tab, viewport, baseUrl) {
  const playwright = tab.playwright;
  const results = [];

  for (const testCase of RESPONSIVE_CASES) {
    await viewport.set({ width: testCase.width, height: testCase.height });
    await tab.goto(`${baseUrl}/collection?motion=reduced`);
    await playwright
      .getByRole('heading', { name: '身份图鉴', exact: true })
      .waitFor({ state: 'visible', timeoutMs: 5000 });

    const collectionChecks = {
      identity: await playwright.getByRole('heading', { name: '诸葛亮', exact: true }).isVisible(),
      exploredWorlds: await playwright.getByText('1 / 3', { exact: true }).isVisible(),
      unrevealed: await playwright.getByText('未揭晓身份', { exact: true }).isVisible(),
      cta: await playwright.getByRole('button', { name: '去发现世界', exact: true }).isVisible(),
    };
    ensure(
      Object.values(collectionChecks).every(Boolean),
      `${testCase.id}: Collection 关键内容不可见`,
    );

    await tab.goto(`${baseUrl}/result?motion=reduced`);
    const resultChecks = {
      trace: await playwright
        .getByText('IDENTITY TRACE / 本次人格痕迹', { exact: true })
        .isVisible(),
      traits: await playwright.getByRole('list', { name: '身份关键词' }).isVisible(),
    };
    ensure(Object.values(resultChecks).every(Boolean), `${testCase.id}: Result 首层信息不可见`);
    results.push({ ...testCase, collectionChecks, resultChecks });
  }

  return results;
}

async function checkFullFlow(tab, baseUrl) {
  const playwright = tab.playwright;
  const steps = [];

  await tab.goto(`${baseUrl}/?motion=full`);
  steps.push({ step: 'Home', url: await tab.url() });
  await playwright.getByRole('button', { name: '进入三国秘境' }).click();
  await playwright.waitForURL(`${baseUrl}/world/three-kingdoms`, {
    timeoutMs: 5000,
    waitUntil: 'commit',
  });
  steps.push({ step: 'World', url: await tab.url() });

  await playwright.getByRole('button', { name: '开始探索' }).click();
  steps.push({ step: 'Intro', url: await tab.url() });
  await playwright.getByRole('button', { name: '我准备好了' }).click();
  steps.push({ step: 'Question', url: await tab.url() });

  for (let index = 0; index < 4; index += 1) {
    await playwright.getByRole('radio', { name: /^A / }).click();
    if (index < 3) await playwright.getByRole('button', { name: '确认这一选择' }).click();
  }

  const revealStartedAt = Date.now();
  await playwright.getByRole('button', { name: '完成这次探索' }).click();
  const revealUrl = await tab.url();
  const revealVisible = await playwright
    .getByRole('button', { name: '点击提前查看完整结果', exact: true })
    .isVisible();
  ensure(revealUrl === `${baseUrl}/result/reveal`, 'Reveal 路由未出现');
  ensure(revealVisible, 'Reveal 动效状态不可见');
  steps.push({ step: 'Reveal', url: revealUrl });

  await playwright.waitForURL(`${baseUrl}/result`, { timeoutMs: 7000, waitUntil: 'commit' });
  const revealDurationMs = Date.now() - revealStartedAt;
  ensure(revealDurationMs >= 4200, `Reveal 过早结束：${revealDurationMs}ms`);
  ensure(revealDurationMs <= 6500, `Reveal 结束超时：${revealDurationMs}ms`);
  steps.push({ step: 'Result', url: await tab.url() });

  await playwright.getByRole('button', { name: '保存到我的秘境' }).click();
  await playwright.waitForURL(`${baseUrl}/my-mystery`, { timeoutMs: 5000, waitUntil: 'commit' });
  const savedNoticeVisible = await playwright
    .getByText('三国身份已保存，画像完整度更新至 69%', { exact: true })
    .isVisible();
  ensure(savedNoticeVisible, '保存后的 My Mystery 状态不可见');
  steps.push({ step: 'My Mystery', url: await tab.url() });

  await playwright.getByRole('button', { name: '继续探索' }).click();
  await playwright.waitForURL(`${baseUrl}/worlds`, { timeoutMs: 5000, waitUntil: 'commit' });
  steps.push({ step: 'Worlds', url: await tab.url() });

  return { steps, revealDurationMs, savedNoticeVisible };
}

export async function runGate1BF1BrowserChecks({
  tab,
  viewport,
  baseUrl = 'http://localhost:3000',
}) {
  const navigation = await checkNavigation(tab, baseUrl);
  const answers = [];
  for (const testCase of ANSWER_CASES) {
    answers.push({ id: testCase.id, record: await runAnswerCase(tab, baseUrl, testCase) });
  }

  const responsive = await checkResponsive(tab, viewport, baseUrl);
  await viewport.set({ width: 390, height: 844 });
  const fullFlow = await checkFullFlow(tab, baseUrl);
  const inventory = await (await tab.capabilities.get('pageAssets')).list();
  const googleFontRequests = inventory.assets.filter(
    (asset) =>
      asset.url.includes('fonts.googleapis.com') || asset.url.includes('fonts.gstatic.com'),
  );
  ensure(googleFontRequests.length === 0, '检测到 Google Fonts 网络请求');

  await viewport.reset();
  return {
    status: 'passed',
    navigation,
    answers,
    responsive,
    fullFlow,
    googleFontRequests,
  };
}
