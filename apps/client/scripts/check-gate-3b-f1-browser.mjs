/* global document, getComputedStyle */

function ensure(condition, message) {
  if (!condition) throw new Error(message);
}

function parseCssColor(value) {
  const rgb = /^rgba?\(([^)]+)\)$/.exec(value);
  if (rgb) {
    return rgb[1]
      .split(/[ ,/]+/)
      .slice(0, 3)
      .map(Number);
  }

  const srgb = /^color\(srgb\s+([^)/]+)(?:\s*\/[^)]+)?\)$/.exec(value);
  if (srgb) {
    return srgb[1]
      .trim()
      .split(/\s+/)
      .slice(0, 3)
      .map((channel) => Number(channel) * 255);
  }

  throw new Error(`无法解析浏览器计算颜色：${value}`);
}

function relativeLuminance(channels) {
  const linear = channels.map((channel) => {
    const normalized = channel / 255;
    return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function contrastRatio(foreground, background) {
  const foregroundLuminance = relativeLuminance(parseCssColor(foreground));
  const backgroundLuminance = relativeLuminance(parseCssColor(background));
  const lighter = Math.max(foregroundLuminance, backgroundLuminance);
  const darker = Math.min(foregroundLuminance, backgroundLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

async function choiceAppearance(locator) {
  return locator.evaluate((element) => {
    const title = element.querySelector('.choice-button__copy strong');
    const elementStyle = getComputedStyle(element);
    const titleStyle = title ? getComputedStyle(title) : null;
    return {
      ariaChecked: element.getAttribute('aria-checked'),
      backgroundColor: elementStyle.backgroundColor,
      borderColor: elementStyle.borderColor,
      color: titleStyle?.color ?? '',
      outlineStyle: elementStyle.outlineStyle,
      outlineWidth: elementStyle.outlineWidth,
      role: element.getAttribute('role'),
    };
  });
}

export async function checkFreshHomeTruthfulness(tab, baseUrl = 'http://localhost:3000') {
  const playwright = tab.playwright;
  await tab.goto(`${baseUrl}/?motion=reduced`);
  await playwright
    .getByRole('heading', { name: '三国秘境', exact: true })
    .waitFor({ state: 'visible', timeoutMs: 5000 });

  for (const fabricated of [
    '69%',
    '我的当前秘境 / 画像完整度',
    '你的画像正在变得清晰',
    '长期判断反复出现，风险姿态仍在形成。',
  ]) {
    ensure(
      (await playwright.getByText(fabricated, { exact: true }).count()) === 0,
      `仍显示：${fabricated}`,
    );
  }

  ensure(
    await playwright.getByText('访客体验 / 服务端记录', { exact: true }).isVisible(),
    '访客服务端记录语义不可见',
  );
  ensure(
    await playwright.getByRole('heading', { name: '尚未建立阶段画像', exact: true }).isVisible(),
    '未建立阶段画像语义不可见',
  );
  ensure(
    (await playwright.getByText('内容筹备中 · 暂未开放', { exact: true }).count()) === 2,
    '未来世界筹备状态不完整',
  );

  return { status: 'truthful-home-visible' };
}

export async function openFirstQuestion(tab, baseUrl = 'http://localhost:3000') {
  const playwright = tab.playwright;
  await playwright.getByRole('button', { name: '进入三国秘境', exact: true }).click();
  await playwright.waitForURL(`${baseUrl}/world/three-kingdoms`, {
    timeoutMs: 5000,
    waitUntil: 'commit',
  });
  ensure(
    await playwright.getByText('开发服务器记录', { exact: true }).isVisible(),
    'World Entry 未显示开发服务器记录',
  );
  ensure(
    (await playwright.getByText('完成后可保存', { exact: true }).count()) === 0,
    'World Entry 仍暗示持久保存',
  );
  await playwright.getByRole('button', { name: '开始探索', exact: true }).click();
  await playwright.getByRole('button', { name: '我准备好了', exact: true }).click();
  await playwright.waitForURL(`${baseUrl}/test/question/1`, {
    timeoutMs: 5000,
    waitUntil: 'commit',
  });
}

export async function checkSelectedReadability(tab) {
  const playwright = tab.playwright;
  const first = playwright.locator('#choice-0-0');
  const second = playwright.locator('#choice-0-1');
  const secondBefore = await choiceAppearance(second);

  await first.click();
  const mouseSelected = await choiceAppearance(first);
  const secondAfter = await choiceAppearance(second);
  const mouseContrast = contrastRatio(mouseSelected.color, mouseSelected.backgroundColor);

  ensure(mouseSelected.role === 'radio', '鼠标选项缺少 radio 语义');
  ensure(mouseSelected.ariaChecked === 'true', '鼠标选中态缺少 aria-checked=true');
  ensure(mouseContrast >= 4.5, `鼠标选中标题对比度不足：${mouseContrast.toFixed(2)}:1`);
  ensure(
    JSON.stringify(secondBefore) === JSON.stringify(secondAfter),
    '选中相邻选项后，未选中视觉发生变化',
  );

  await first.press('ArrowDown');
  const keyboardSelected = await choiceAppearance(second);
  const keyboardContrast = contrastRatio(keyboardSelected.color, keyboardSelected.backgroundColor);
  const activeId = await playwright.evaluate(() => document.activeElement?.id ?? null);

  ensure(keyboardSelected.role === 'radio', '键盘选项缺少 radio 语义');
  ensure(keyboardSelected.ariaChecked === 'true', '键盘选中态缺少 aria-checked=true');
  ensure(activeId === 'choice-0-1', `键盘焦点位置不正确：${activeId}`);
  ensure(keyboardSelected.outlineStyle !== 'none', '键盘焦点 outline 不可见');
  ensure(Number.parseFloat(keyboardSelected.outlineWidth) >= 2, '键盘焦点宽度不足');
  ensure(keyboardContrast >= 4.5, `键盘选中标题对比度不足：${keyboardContrast.toFixed(2)}:1`);

  return {
    mouse: { ...mouseSelected, contrast: Number(mouseContrast.toFixed(2)) },
    keyboard: { ...keyboardSelected, activeId, contrast: Number(keyboardContrast.toFixed(2)) },
    unselectedStable: true,
  };
}

export async function checkNoHorizontalOverflow(tab) {
  const metrics = await tab.playwright.evaluate(() => ({
    bodyClientWidth: document.body.clientWidth,
    bodyScrollWidth: document.body.scrollWidth,
    documentClientWidth: document.documentElement.clientWidth,
    documentScrollWidth: document.documentElement.scrollWidth,
  }));

  ensure(
    metrics.bodyScrollWidth === metrics.bodyClientWidth &&
      metrics.documentScrollWidth === metrics.documentClientWidth,
    `检测到横向溢出：${JSON.stringify(metrics)}`,
  );
  return metrics;
}

export async function checkRealResultTruthfulness(tab) {
  const playwright = tab.playwright;
  ensure(
    await playwright.getByText('LOCAL RECORD / 本地记录', { exact: true }).isVisible(),
    '真实结果未标记为本地记录',
  );
  ensure(
    (await playwright.getByText('ARCHIVE UPDATE / 档案更新', { exact: true }).count()) === 0,
    '真实结果仍声称档案更新',
  );
  ensure(
    await playwright.getByText('没有云端账号或云端保存', { exact: false }).isVisible(),
    '真实结果缺少无云端保存说明',
  );
  return { status: 'local-record-visible' };
}
