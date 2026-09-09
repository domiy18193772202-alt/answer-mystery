import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const projectPath = path.join(root, 'apps', 'wechat-miniapp');
const devtoolsProjectPath = path.join(projectPath, 'dist');
const runtimeRoot = process.env.WECHAT_AUTOMATOR_RUNTIME;
const label = process.env.WECHAT_CAPTURE_LABEL;
const expectedWidth = Number(process.env.WECHAT_EXPECT_SCREEN_WIDTH);
const wsEndpoint = process.env.WECHAT_AUTOMATION_ENDPOINT?.trim();
const reviewPackage =
  process.env.WECHAT_REVIEW_PACKAGE ?? 'GATE10_CHINA_PRODUCTION_FOUNDATION_MEGA';
const captureMode = process.env.WECHAT_CAPTURE_MODE ?? 'legacy-full';
const cliPath = 'D:\\Program Files (x86)\\Tencent\\微信web开发者工具\\cli.bat';
if (!runtimeRoot || !existsSync(path.join(runtimeRoot, 'node_modules', 'miniprogram-automator'))) {
  throw new Error('WECHAT_AUTOMATOR_RUNTIME must name the isolated dependency runtime');
}
if (!label || !/^[a-z0-9_-]{2,32}$/i.test(label)) {
  throw new Error('WECHAT_CAPTURE_LABEL must contain 2-32 safe characters');
}
if (!Number.isInteger(expectedWidth) || expectedWidth < 300 || expectedWidth > 500) {
  throw new Error('WECHAT_EXPECT_SCREEN_WIDTH must be an expected phone-class width');
}
if (!wsEndpoint) {
  throw new Error('WECHAT_AUTOMATION_ENDPOINT must name the already-open DevTools endpoint');
}
if (!/^[A-Z0-9_-]{8,80}$/.test(reviewPackage)) {
  throw new Error('WECHAT_REVIEW_PACKAGE must be a safe uppercase review directory name');
}
if (!['legacy-full', 'full-local', 'formal-account-only'].includes(captureMode)) {
  throw new Error('WECHAT_CAPTURE_MODE must be legacy-full, full-local, or formal-account-only');
}
const requireFromRuntime = createRequire(path.join(runtimeRoot, 'package.json'));
const automator = requireFromRuntime('miniprogram-automator');
const outputDirectory = path.join(root, 'review', reviewPackage, 'native-screenshots', label);
if (existsSync(outputDirectory)) {
  if (readdirSync(outputDirectory).length > 0) {
    throw new Error(`Native evidence directory already contains evidence: ${outputDirectory}`);
  }
} else {
  mkdirSync(outputDirectory, { recursive: true });
}

const calibration = JSON.parse(
  readFileSync(
    path.join(root, 'content-calibrations', 'gate-8-f3', 'six-world-content-calibration.json'),
    'utf8',
  ),
);
const definition = calibration.worlds.find((world) => world.key === 'three-kingdoms');
if (!definition || definition.questions.length !== 18) {
  throw new Error('The accepted Three Kingdoms definition must contain exactly 18 questions');
}

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function connectToExistingWithRetry() {
  let lastError;
  for (let attempt = 1; attempt <= 20; attempt += 1) {
    try {
      // DevTools 2.02.2607171 renamed Tool.getInfo.SDKVersion to `version`.
      // connectTool keeps the supported automation protocol while avoiding the
      // stale 0.12.1 client-side property check.
      return await automator.launcher.connectTool({ wsEndpoint });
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

async function waitForInitialized(miniProgram) {
  let lastError;
  for (let attempt = 1; attempt <= 60; attempt += 1) {
    try {
      const page = await miniProgram.currentPage();
      if (page?.path) return page;
    } catch (error) {
      lastError = error;
    }
    await wait(500);
  }
  throw lastError ?? new Error('WeChat DevTools did not initialize a current page');
}

async function capture(miniProgram, page, name, evidence) {
  const outputPath = path.join(outputDirectory, `${name}.png`);
  await miniProgram.screenshot({ path: outputPath });
  evidence.screenshots.push({ name, page: page.path, query: page.query, path: outputPath });
  process.stdout.write(`CAPTURED ${label}/${name} ${page.path}\n`);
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
      await wait(80);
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
      if (!controls[1]) throw new Error(`Missing allocation control for ${question.id}`);
      await controls[1].tap();
      await wait(80);
    }
    return;
  }
  await (await required(page, '.option-card')).tap();
}

async function run() {
  const evidence = {
    evidenceClass: 'WECHAT_DEVTOOLS_NATIVE_SIMULATOR',
    automation: 'miniprogram-automator@0.12.1',
    launchMode: 'CONNECT_EXISTING',
    cliPath,
    projectPath,
    devtoolsProjectPath,
    wsEndpoint,
    expectedWidth,
    reviewPackage,
    captureMode,
    startedAt: new Date().toISOString(),
    systemInfo: null,
    toolInfo: null,
    answeredQuestions: 0,
    vConsoleSelectors: {},
    consoleMessages: [],
    exceptions: [],
    screenshots: [],
    portraitState: null,
    accountSurface: null,
  };
  const miniProgram = await connectToExistingWithRetry();
  EventEmitter.prototype.on.call(miniProgram, 'console', (message) =>
    evidence.consoleMessages.push(message),
  );
  EventEmitter.prototype.on.call(miniProgram, 'exception', (exception) =>
    evidence.exceptions.push(exception),
  );
  try {
    evidence.toolInfo = await miniProgram.send('Tool.getInfo');
    if (!evidence.toolInfo?.SDKVersion && !evidence.toolInfo?.version) {
      throw new Error('WeChat DevTools did not return an identifiable tool version');
    }
    evidence.systemInfo = await miniProgram.systemInfo();
    if (evidence.systemInfo.screenWidth !== expectedWidth) {
      throw new Error(
        `Expected screen width ${expectedWidth}, received ${evidence.systemInfo.screenWidth}`,
      );
    }
    // A freshly opened project can expose Tool.getInfo before its first page
    // metadata is registered. Wait for that page before sending a relaunch.
    await waitForInitialized(miniProgram);
    await wait(2_000);
    await miniProgram.callWxMethod('clearStorageSync');

    if (captureMode === 'formal-account-only') {
      await miniProgram.callWxMethod('reLaunch', {
        url: '/package-profile/pages/account/index',
      });
      await wait(3_000);
      const page = await waitForInitialized(miniProgram);
      if (page.path !== 'package-profile/pages/account/index') {
        throw new Error(`Expected account page, received ${page.path}`);
      }
      const action = await required(page, '.account-card--danger .button--danger');
      const actionText = await action.text();
      if (!actionText.includes('申请注销账号')) {
        throw new Error(`Expected formal deletion entry, received ${actionText}`);
      }
      evidence.vConsoleSelectors.ACCOUNT_DELETE_ENTRY = Boolean(
        (await page.$('.vc-switch')) || (await page.$('#__vconsole')),
      );
      evidence.accountSurface = {
        mode: 'FORMAL_ACCOUNT_DELETE_ENTRY',
        actionText,
      };
      await capture(miniProgram, page, 'ACCOUNT_DELETE_ENTRY', evidence);
      evidence.completedAt = new Date().toISOString();
      evidence.result =
        evidence.exceptions.length === 0 &&
        Object.values(evidence.vConsoleSelectors).every((value) => value === false)
          ? 'PASS'
          : 'FAIL';
      if (evidence.result !== 'PASS') throw new Error('Native acceptance predicates did not pass');
      return;
    }

    await miniProgram.callWxMethod('reLaunch', { url: '/pages/home/index' });
    await wait(3_000);

    let page = await waitForInitialized(miniProgram);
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
    await capture(miniProgram, page, 'QUESTION', evidence);
    for (const [index, question] of definition.questions.entries()) {
      page = await miniProgram.currentPage();
      await required(page, '.question-card');
      await answerQuestion(page, question);
      try {
        await (await required(page, '.question-actions .button--primary')).tap();
      } catch (error) {
        if (index !== definition.questions.length - 1 || !/not on top/.test(String(error))) {
          throw error;
        }
      }
      evidence.answeredQuestions = index + 1;
      await wait(index === definition.questions.length - 1 ? 3_600 : 500);
    }

    page = await miniProgram.currentPage();
    if (page.path !== 'pages/result/index') {
      throw new Error(`Expected result page after 18 answers, received ${page.path}`);
    }
    await required(page, '.result-reveal');
    await wait(1_000);
    evidence.vConsoleSelectors.RESULT = Boolean(
      (await page.$('.vc-switch')) || (await page.$('#__vconsole')),
    );
    evidence.portraitState = (await page.$('.result-portrait--ready'))
      ? 'ready'
      : (await page.$('.result-portrait--fallback'))
        ? 'fallback'
        : 'unknown';
    await miniProgram.pageScrollTo(0);
    await capture(miniProgram, page, 'RESULT', evidence);

    page = await miniProgram.switchTab('/pages/mine/index');
    await required(page, '.mine-hero');
    evidence.vConsoleSelectors.MINE = Boolean(
      (await page.$('.vc-switch')) || (await page.$('#__vconsole')),
    );
    await capture(miniProgram, page, 'MINE', evidence);

    if (captureMode === 'full-local') {
      page = await miniProgram.navigateTo('/package-profile/pages/account/index');
      if (page.path !== 'package-profile/pages/account/index') {
        throw new Error(`Expected account page, received ${page.path}`);
      }
      const action = await required(page, '.account-card--danger .button--danger');
      const actionText = await action.text();
      if (!actionText.includes('清除本机审查记录')) {
        throw new Error(`Expected local-review clear entry, received ${actionText}`);
      }
      evidence.vConsoleSelectors.LOCAL_REVIEW_CLEAR_DATA = Boolean(
        (await page.$('.vc-switch')) || (await page.$('#__vconsole')),
      );
      evidence.accountSurface = {
        mode: 'LOCAL_REVIEW_CLEAR_DATA',
        actionText,
      };
      await capture(miniProgram, page, 'LOCAL_REVIEW_CLEAR_DATA', evidence);
    }

    evidence.completedAt = new Date().toISOString();
    evidence.result =
      evidence.answeredQuestions === 18 &&
      evidence.exceptions.length === 0 &&
      Object.values(evidence.vConsoleSelectors).every((value) => value === false) &&
      evidence.portraitState !== 'unknown' &&
      (captureMode !== 'full-local' || evidence.accountSurface?.mode === 'LOCAL_REVIEW_CLEAR_DATA')
        ? 'PASS'
        : 'FAIL';
    if (evidence.result !== 'PASS') throw new Error('Native acceptance predicates did not pass');
  } catch (error) {
    evidence.completedAt = new Date().toISOString();
    evidence.result = 'FAIL';
    evidence.error =
      error instanceof Error ? { message: error.message, stack: error.stack } : error;
    throw error;
  } finally {
    writeFileSync(
      path.join(outputDirectory, 'automation-receipt.json'),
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
