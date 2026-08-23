export const PROFILES = {
  zhugeLiang: {
    codes: ['A', 'D', 'C', 'A', 'B', 'A', 'B', 'B', 'C', 'D', 'A', 'C'],
    expectedCharacter: '诸葛亮',
    expectedSimilarity: '85.5',
    expectedLine: '在这次乱世选择里，你更接近先看全局、再稳稳落子的诸葛亮。',
  },
  luBu: {
    codes: ['C', 'C', 'B', 'B', 'C', 'B', 'A', 'C', 'B', 'A', 'C', 'B'],
    expectedCharacter: '吕布',
    expectedSimilarity: '78.1',
    expectedLine: '在这次乱世选择里，你更接近相信锋芒本身就能打开局面的吕布。',
  },
};

function ensure(condition, message) {
  if (!condition) throw new Error(message);
}

async function startFromIntro(tab, baseUrl) {
  const playwright = tab.playwright;
  await tab.goto(`${baseUrl}/test/intro?motion=full`);
  await playwright
    .getByRole('heading', { name: '你在三国会是谁？', exact: true })
    .waitFor({ state: 'visible', timeoutMs: 5000 });
  await playwright.getByRole('button', { name: '我准备好了', exact: true }).click();
  await playwright.waitForURL(`${baseUrl}/test/question/1`, {
    timeoutMs: 5000,
    waitUntil: 'commit',
  });
}

async function choose(tab, code) {
  await tab.playwright.getByRole('radio', { name: new RegExp(`^${code} `) }).click();
}

async function continueFromQuestion(tab, last = false) {
  await tab.playwright
    .getByRole('button', {
      name: last ? '完成这次探索' : '确认这一选择',
      exact: true,
    })
    .click();
}

async function finishReveal(tab, baseUrl) {
  const playwright = tab.playwright;
  const skip = playwright.getByRole('button', {
    name: '点击提前查看完整结果',
    exact: true,
  });
  const result = playwright.getByRole('region', {
    name: '01 Identity / 身份',
    exact: true,
  });

  await skip.or(result).waitFor({ state: 'visible', timeoutMs: 5000 });
  if (await skip.isVisible()) {
    await skip.click();
    await playwright.waitForURL(`${baseUrl}/result`, {
      timeoutMs: 5000,
      waitUntil: 'commit',
    });
  }
}

async function readResult(tab, profile) {
  const playwright = tab.playwright;
  await playwright
    .getByRole('heading', { name: profile.expectedCharacter, exact: true })
    .waitFor({ state: 'visible', timeoutMs: 5000 });

  const score = (await playwright.locator('.identity-hero__score strong').textContent()).trim();
  ensure(score === profile.expectedSimilarity, `匹配度不一致：${score}`);
  ensure(
    await playwright.getByText(profile.expectedLine, { exact: true }).isVisible(),
    '正式一句话结果不可见',
  );
  ensure(
    (await playwright.getByRole('list', { name: '身份关键词' }).locator('li').count()) === 4,
    '四个正式关键词未完整显示',
  );

  return { character: profile.expectedCharacter, similarity: score };
}

async function answerRemainingProfile(tab, baseUrl, profile, startIndex = 0) {
  for (let index = startIndex; index < profile.codes.length; index += 1) {
    await choose(tab, profile.codes[index]);
    await continueFromQuestion(tab, index === profile.codes.length - 1);
  }
  await finishReveal(tab, baseUrl);
  return readResult(tab, profile);
}

export async function checkCompleteGuestFlow(tab, baseUrl) {
  const playwright = tab.playwright;
  const profile = PROFILES.zhugeLiang;

  await tab.goto(`${baseUrl}/?motion=full`);
  await playwright.getByRole('button', { name: '进入三国秘境', exact: true }).click();
  await playwright.waitForURL(`${baseUrl}/world/three-kingdoms`, {
    timeoutMs: 5000,
    waitUntil: 'commit',
  });
  ensure(
    await playwright.getByRole('heading', { name: '你在三国会是谁？', exact: true }).isVisible(),
    '正式测试入口标题不可见',
  );
  ensure(
    await playwright
      .getByText('十二次乱世抉择，将勾勒你此刻更接近哪一种三国行事方式。', {
        exact: false,
      })
      .isVisible(),
    '正式测试介绍不可见',
  );
  await playwright.getByRole('button', { name: '开始探索', exact: true }).click();
  await playwright.getByRole('button', { name: '我准备好了', exact: true }).click();
  ensure(
    await playwright
      .getByText('夜半烽火骤起。斥候只带回半封染血军报', { exact: false })
      .isVisible(),
    '正式第一题文本不可见',
  );

  const result = await answerRemainingProfile(tab, baseUrl, profile);
  await playwright.getByRole('button', { name: '查看本次记录', exact: true }).click();
  ensure((await playwright.locator('.record-panel li').count()) === 12, '答题记录不是 12 条');

  return result;
}

export async function checkBackEdit(tab, baseUrl) {
  const playwright = tab.playwright;
  const profile = PROFILES.luBu;

  await startFromIntro(tab, baseUrl);
  await choose(tab, 'A');
  await continueFromQuestion(tab);
  await choose(tab, profile.codes[1]);
  await playwright.getByRole('button', { name: '上一题', exact: true }).click();

  const original = playwright.getByRole('radio', { name: /^A / });
  ensure((await original.getAttribute('aria-checked')) === 'true', '返回后原选择未保留');
  await choose(tab, profile.codes[0]);
  await continueFromQuestion(tab);

  return answerRemainingProfile(tab, baseUrl, profile, 1);
}

export async function checkRefreshResume(tab, baseUrl) {
  const playwright = tab.playwright;
  const profile = PROFILES.zhugeLiang;

  await startFromIntro(tab, baseUrl);
  for (let index = 0; index < 5; index += 1) {
    await choose(tab, profile.codes[index]);
    await continueFromQuestion(tab);
  }

  await tab.reload();
  await playwright
    .getByText('06 / 12', { exact: true })
    .waitFor({ state: 'visible', timeoutMs: 5000 });
  await playwright.getByRole('button', { name: '上一题', exact: true }).click();
  const restored = playwright.getByRole('radio', { name: new RegExp(`^${profile.codes[4]} `) });
  ensure((await restored.getAttribute('aria-checked')) === 'true', '刷新后已答选择未恢复');
  await continueFromQuestion(tab);

  return answerRemainingProfile(tab, baseUrl, profile, 5);
}

export async function checkDeterministicReplay(tab, baseUrl) {
  const profile = PROFILES.zhugeLiang;
  await startFromIntro(tab, baseUrl);
  const first = await answerRemainingProfile(tab, baseUrl, profile);
  await startFromIntro(tab, baseUrl);
  const second = await answerRemainingProfile(tab, baseUrl, profile);
  ensure(JSON.stringify(first) === JSON.stringify(second), '相同答案重放结果不一致');
  return { first, second };
}

export async function checkIncompleteResultFailSafe(tab, baseUrl) {
  const playwright = tab.playwright;
  await tab.goto(`${baseUrl}/result`);
  await playwright
    .getByRole('heading', { name: '需要重新完成十二道选择。', exact: true })
    .waitFor({ state: 'visible', timeoutMs: 5000 });
  ensure(
    (await playwright.locator('.identity-hero__score').count()) === 0,
    '不完整会话不应生成契合度',
  );

  return { status: 'fail-safe-visible' };
}

export async function runGate3BBrowserChecks({ tab, viewport, baseUrl = 'http://localhost:3000' }) {
  await viewport.set({ width: 375, height: 812 });
  const completeGuestFlow = await checkCompleteGuestFlow(tab, baseUrl);
  const backEdit = await checkBackEdit(tab, baseUrl);
  const refreshResume = await checkRefreshResume(tab, baseUrl);
  const deterministicReplay = await checkDeterministicReplay(tab, baseUrl);
  await viewport.reset();

  return {
    status: 'passed',
    completeGuestFlow,
    backEdit,
    refreshResume,
    deterministicReplay,
  };
}
