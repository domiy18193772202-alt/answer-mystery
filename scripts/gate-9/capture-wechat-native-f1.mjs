import { EventEmitter } from 'node:events';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import automator from 'miniprogram-automator';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const projectPath = path.join(root, 'apps', 'wechat-miniapp');
const cliPath = 'D:\\Program Files (x86)\\Tencent\\微信web开发者工具\\cli.bat';
const wsEndpoint = process.env.WECHAT_AUTOMATION_ENDPOINT || 'ws://127.0.0.1:9420';
const outputDirectory = path.join(root, 'review', 'GATE9_WECHAT_MINIAPP_MEGA', 'f1-screenshots');
const screenshotPrefix = process.env.WECHAT_SCREENSHOT_PREFIX || '';
const expectedScreenWidth = Number(process.env.WECHAT_EXPECT_SCREEN_WIDTH || 0);
if (!/^[A-Z0-9_-]*$/.test(screenshotPrefix)) {
  throw new Error('WECHAT_SCREENSHOT_PREFIX may contain only A-Z, 0-9, underscore, and dash');
}
const receiptName = screenshotPrefix
  ? `automation-receipt-${screenshotPrefix.toLowerCase().replace(/_+$/, '')}.json`
  : 'automation-receipt.json';
const calibration = JSON.parse(
  readFileSync(
    path.join(root, 'content-calibrations', 'gate-8-f3', 'six-world-content-calibration.json'),
    'utf8',
  ),
);
const definition = calibration.worlds.find((world) => world.key === 'three-kingdoms');
if (!definition || definition.questions.length !== 18) {
  throw new Error('Current Gate 8 F3 three-kingdoms definition must contain 18 questions');
}

mkdirSync(outputDirectory, { recursive: true });

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function connectWithRetry() {
  let lastError;
  for (let attempt = 1; attempt <= 20; attempt += 1) {
    try {
      return await automator.connect({ wsEndpoint });
    } catch (error) {
      lastError = error;
      process.stdout.write(`WAITING_FOR_DEVTOOLS ${attempt}/20\n`);
      await wait(500);
    }
  }
  throw lastError;
}

async function required(page, selector) {
  await page.waitFor(selector);
  const element = await page.$(selector);
  if (!element) throw new Error(`Missing native element: ${selector} on ${page.path}`);
  return element;
}

async function waitForPagePath(miniProgram, expectedPath) {
  let page;
  for (let attempt = 1; attempt <= 20; attempt += 1) {
    page = await miniProgram.currentPage();
    if (page.path === expectedPath) return page;
    await wait(500);
  }
  throw new Error(`Expected ${expectedPath}, received ${page?.path || 'no current page'}`);
}

async function capture(miniProgram, page, name, evidence) {
  const evidenceName = `${screenshotPrefix}${name}`;
  const outputPath = path.join(outputDirectory, `${evidenceName}.png`);
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      await miniProgram.screenshot({ path: outputPath });
      lastError = null;
      break;
    } catch (error) {
      lastError = error;
      process.stdout.write(`RETRY_SCREENSHOT ${evidenceName} ${attempt}/3\n`);
      await wait(1500);
    }
  }
  if (lastError) throw lastError;
  evidence.screenshots.push({
    name: evidenceName,
    page: page.path,
    query: page.query,
    path: outputPath,
  });
  process.stdout.write(`CAPTURED ${evidenceName} ${page.path}\n`);
}

async function answerQuestion(page, question) {
  if (question.type === 'slider') {
    await (await required(page, '.typed-input--slider .button--secondary')).tap();
    return;
  }
  if (question.type === 'ranking') {
    for (let index = 0; index < question.options.length; index += 1) {
      const options = await page.$$('.option-card');
      if (!options[index]) throw new Error(`Missing ranking option ${index + 1}`);
      await options[index].tap();
      await wait(100);
    }
    return;
  }
  if (question.type === 'allocation') {
    const step = question.presentation?.allocation?.step;
    const total = question.presentation?.allocation?.total;
    if (!Number.isInteger(step) || !Number.isInteger(total) || step <= 0 || total % step !== 0) {
      throw new Error(`Invalid allocation contract for ${question.id}`);
    }
    for (let assigned = 0; assigned < total; assigned += step) {
      const controls = await page.$$('.allocation-controls button');
      if (!controls[1]) throw new Error(`Missing allocation increase control for ${question.id}`);
      await controls[1].tap();
      await wait(100);
    }
    return;
  }
  await (await required(page, '.option-card')).tap();
}

async function run() {
  const evidence = {
    automation: 'miniprogram-automator@0.12.1',
    cliPath,
    projectPath,
    wsEndpoint,
    startedAt: new Date().toISOString(),
    systemInfo: null,
    exitProtection: null,
    vConsoleSelectors: {},
    consoleMessages: [],
    exceptions: [],
    screenshots: [],
  };
  const miniProgram = await connectWithRetry();
  EventEmitter.prototype.on.call(miniProgram, 'console', (message) =>
    evidence.consoleMessages.push(message),
  );
  EventEmitter.prototype.on.call(miniProgram, 'exception', (exception) =>
    evidence.exceptions.push(exception),
  );

  try {
    evidence.systemInfo = await miniProgram.systemInfo();
    if (expectedScreenWidth && evidence.systemInfo.screenWidth !== expectedScreenWidth) {
      throw new Error(
        `Expected screen width ${expectedScreenWidth}, received ${evidence.systemInfo.screenWidth}`,
      );
    }
    await miniProgram.callWxMethod('clearStorageSync');

    let page = await miniProgram.reLaunch('/pages/home/index');
    await required(page, '.world-card');
    evidence.vConsoleSelectors.HOME = Boolean(
      (await page.$('.vc-switch')) || (await page.$('#__vconsole')),
    );
    await capture(miniProgram, page, 'HOME', evidence);

    page = await miniProgram.navigateTo('/pages/world/index?slug=three-kingdoms');
    await required(page, '.world-hero');
    evidence.vConsoleSelectors.WORLD = Boolean(
      (await page.$('.vc-switch')) || (await page.$('#__vconsole')),
    );
    await capture(miniProgram, page, 'WORLD', evidence);

    page = await miniProgram.navigateTo('/pages/test/index?slug=three-kingdoms-rebuild');
    await required(page, '.question-card');

    for (let index = 0; index < definition.questions.length; index += 1) {
      const question = definition.questions[index];
      process.stdout.write(`ANSWERING ${index + 1}/18 ${question.type}\n`);
      page = await miniProgram.currentPage();
      await required(page, '.question-card');
      if (index === 0) await capture(miniProgram, page, 'QUESTION_NORMAL', evidence);
      if (
        question.type === 'ranking' &&
        !evidence.screenshots.some((item) => item.name === `${screenshotPrefix}QUESTION_RANKING`)
      ) {
        await capture(miniProgram, page, 'QUESTION_RANKING', evidence);
      }
      if (
        question.type === 'allocation' &&
        !evidence.screenshots.some((item) => item.name === `${screenshotPrefix}QUESTION_ALLOCATION`)
      ) {
        await capture(miniProgram, page, 'QUESTION_ALLOCATION', evidence);
      }
      await answerQuestion(page, question);
      await wait(180);
      try {
        await (await required(page, '.question-actions .button--primary')).tap();
      } catch (error) {
        if (index !== definition.questions.length - 1 || !/not on top/.test(String(error))) {
          throw error;
        }
      }
      await wait(index === definition.questions.length - 1 ? 3600 : 520);
      const advancedPage =
        index === definition.questions.length - 1
          ? await waitForPagePath(miniProgram, 'pages/result/index')
          : await miniProgram.currentPage();
      process.stdout.write(`ADVANCED ${index + 1}/18 ${advancedPage.path}\n`);

      if (index === 0) {
        page = advancedPage;
        const beforeBack = await (await required(page, '.question-topbar')).text();
        page = await miniProgram.navigateBack();
        const afterBackPath = page.path;
        page = await miniProgram.navigateTo('/pages/test/index?slug=three-kingdoms-rebuild');
        const afterResume = await (await required(page, '.question-topbar')).text();
        evidence.exitProtection = { beforeBack, afterBackPath, afterResume };
      }
    }

    page = await miniProgram.currentPage();
    await required(page, '.result-reveal');
    await wait(1200);
    evidence.vConsoleSelectors.RESULT = Boolean(
      (await page.$('.vc-switch')) || (await page.$('#__vconsole')),
    );
    await required(page, '.page--result');
    await miniProgram.pageScrollTo(0);
    await wait(350);
    await capture(miniProgram, page, 'RESULT_TOP', evidence);
    for (const [name, top] of [
      ['RESULT_WHY', 520],
      ['RESULT_DIFFERENCE', 950],
      ['RESULT_CHARACTER', 1350],
    ]) {
      await miniProgram.pageScrollTo(top);
      await wait(350);
      await capture(miniProgram, page, name, evidence);
    }

    page = await miniProgram.switchTab('/pages/mine/index');
    await required(page, '.mine-hero');
    evidence.vConsoleSelectors.MINE = Boolean(
      (await page.$('.vc-switch')) || (await page.$('#__vconsole')),
    );
    await capture(miniProgram, page, 'MINE', evidence);

    evidence.completedAt = new Date().toISOString();
    evidence.result = 'PASS';
  } catch (error) {
    evidence.completedAt = new Date().toISOString();
    evidence.result = 'FAIL';
    evidence.error =
      error instanceof Error ? { message: error.message, stack: error.stack } : error;
    throw error;
  } finally {
    writeFileSync(
      path.join(outputDirectory, receiptName),
      JSON.stringify(evidence, null, 2),
      'utf8',
    );
    miniProgram.disconnect();
  }
}

run().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
