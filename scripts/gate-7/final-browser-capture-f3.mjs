import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = process.env.ANSWER_MYSTERY_ROOT || 'D:\\Projects2\\answer-mystery';
const REVIEW_REL = 'review/gate-7-world-character-rebuild-mega';
const REVIEW = resolve(ROOT, REVIEW_REL);
const FORMAL = resolve(REVIEW, 'formal-matrix');
const LOGS = resolve(REVIEW, 'logs');
const STUDIO = 'http://localhost:3101';
const CDP_PORT = Number(process.env.GATE7_CDP_PORT || 9338);
const BASELINE = 'd3a8b660c7e989b79c301930af4303af4d1448a6';
mkdirSync(FORMAL, { recursive: true });
mkdirSync(LOGS, { recursive: true });

const targetKeys = [
  '01-three-kingdoms-cai-wenji',
  '02-three-kingdoms-zhang-fei',
  '03-shanhai-kunpeng',
  '04-shanhai-taotie',
  '05-journey-west-sun-wukong',
  '06-journey-west-tieshan',
  '07-honor-of-kings-li-bai',
  '08-honor-of-kings-da-qiao',
  '09-afterlight-han-du',
  '10-afterlight-qiao-lan',
  '11-greek-myth-athena',
  '12-greek-myth-hephaestus',
];
const viewLabels = ['desktop', 'mobile'];
const screenLabels = ['reveal', 'result'];
const commonAssertions = [
  'exactScreenshotViewport',
  'name',
  'honorNameNotGeneric',
  'noHorizontalOverflow',
  'backgroundPresent',
  'referencedAssetsPresent',
];
const revealAssertions = ['revealOpening', 'revealFitsViewport'];
const resultAssertions = ['profile', 'deeds', 'why', 'difference', 'topMatches'];
function now() {
  return new Date().toISOString();
}
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}
function writeJson(path, value) {
  writeFileSync(path, JSON.stringify(value, null, 2) + '\n', 'utf8');
}

function publicAssetPathFromUrl(raw) {
  if (!raw || typeof raw !== 'string') return null;
  let value = raw.trim();
  const bg = value.match(/url\(["']?(.*?)["']?\)/i);
  if (bg) value = bg[1];
  try {
    const u = new URL(value, 'http://localhost:3100');
    let pathname = u.pathname;
    if (pathname === '/_next/image') {
      const inner = u.searchParams.get('url');
      if (inner) pathname = new URL(inner, 'http://localhost:3100').pathname;
    }
    const rel = decodeURIComponent(pathname).replace(/^\/+/, '');
    if (!rel) return null;
    return { rel, abs: resolve(ROOT, 'apps/client/public', rel) };
  } catch {
    return null;
  }
}
function auditReferencedAssets(meta) {
  const refs = [];
  for (const img of meta.frameMetrics?.images || [])
    if (img?.src) refs.push({ kind: 'img', raw: img.src });
  for (const role of meta.frameMetrics?.roleImages || [])
    if (role?.background) refs.push({ kind: 'background', raw: role.background });
  const checked = refs.map((ref) => {
    const p = publicAssetPathFromUrl(ref.raw);
    if (!p) return { ...ref, resolved: null, exists: false, bytes: 0 };
    let bytes = 0;
    try {
      bytes = readFileSync(p.abs).length;
    } catch {
      /* Missing assets remain zero-byte failures. */
    }
    return { ...ref, resolved: p.rel, exists: bytes > 0, bytes };
  });
  const missing = checked.filter((x) => !x.exists);
  return { checked, missing, pass: missing.length === 0 };
}

function evaluateExistingMatrix() {
  const items = [];
  const failures = [];
  const missing = [];
  for (const key of targetKeys)
    for (const viewport of viewLabels)
      for (const screen of screenLabels) {
        const id = `${key}-${viewport}-${screen}`;
        const p = resolve(FORMAL, `${id}.json`);
        if (!existsSync(p)) {
          missing.push(id);
          continue;
        }
        const meta = JSON.parse(readFileSync(p, 'utf8'));
        const assetAudit = auditReferencedAssets(meta);
        const assertions = { ...(meta.assertions || {}), referencedAssetsPresent: assetAudit.pass };
        const required = [
          ...commonAssertions,
          ...(screen === 'reveal' ? revealAssertions : resultAssertions),
        ];
        const failed = required.filter((k) => assertions?.[k] !== true);
        const pass = failed.length === 0;
        const evaluated = {
          ...meta,
          assertions,
          acceptance: {
            version: 'CHATGPT_F3_SCREEN_AWARE_ASSET_SOURCE_V1',
            requiredAssertions: required,
            failedAssertions: failed,
            pass,
            evaluatedAt: now(),
            assetAudit,
            lazyImageNote:
              'Offscreen Next/Image thumbnails may remain unloaded at top-of-page capture; acceptance verifies their source files exist and are non-empty instead of requiring every lazy image to be fetched.',
          },
        };
        writeJson(p, evaluated);
        items.push(evaluated);
        if (!pass)
          failures.push({
            key: id,
            screen,
            world: meta.world,
            name: meta.name,
            failedAssertions: failed,
            allRecordedAssertions: meta.assertions,
          });
      }
  const result = {
    evaluatedAt: now(),
    expected: 48,
    found: items.length,
    missing,
    pass: items.length === 48 && missing.length === 0 && failures.length === 0,
    failures,
  };
  writeJson(resolve(REVIEW, 'formal-matrix-f3-evaluation.json'), result);
  return { items, ...result };
}

function edgeCandidates() {
  if (process.platform !== 'win32') return ['/usr/bin/chromium', '/usr/bin/google-chrome'];
  const e = process.env;
  return [
    e.GATE7_BROWSER_EXE,
    `${e['PROGRAMFILES(X86)'] || ''}\\Microsoft\\Edge\\Application\\msedge.exe`,
    `${e.PROGRAMFILES || ''}\\Microsoft\\Edge\\Application\\msedge.exe`,
    `${e.LOCALAPPDATA || ''}\\Microsoft\\Edge\\Application\\msedge.exe`,
    `${e.PROGRAMFILES || ''}\\Google\\Chrome\\Application\\chrome.exe`,
    `${e['PROGRAMFILES(X86)'] || ''}\\Google\\Chrome\\Application\\chrome.exe`,
  ].filter(Boolean);
}
async function launchBrowser() {
  const exe = edgeCandidates().find((p) => existsSync(p));
  if (!exe) throw new Error('找不到 Edge/Chrome。');
  const profile = resolve(REVIEW, 'tmp-browser-profile-chatgpt-f3');
  mkdirSync(profile, { recursive: true });
  const child = spawn(
    exe,
    [
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-sync',
      '--headless=new',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      `${STUDIO}/experience-preview`,
    ],
    { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true },
  );
  child.stdout?.on('data', (d) =>
    writeFileSync(resolve(LOGS, 'chatgpt-f3-browser-stdout.log'), d, { flag: 'a' }),
  );
  child.stderr?.on('data', (d) =>
    writeFileSync(resolve(LOGS, 'chatgpt-f3-browser-stderr.log'), d, { flag: 'a' }),
  );
  const end = Date.now() + 30000;
  while (Date.now() < end) {
    try {
      const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`);
      if (r.ok) return child;
    } catch {
      /* Retry until the bounded deadline. */
    }
    await sleep(250);
  }
  child.kill();
  throw new Error('F3 browser CDP 未就绪。');
}
class Cdp {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.id = 0;
    this.pending = new Map();
    this.events = [];
  }
  async open() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((res, rej) => {
      this.ws.addEventListener('open', res, { once: true });
      this.ws.addEventListener('error', rej, { once: true });
    });
    this.ws.addEventListener('message', (e) => {
      const m = JSON.parse(String(e.data));
      if (m.id) {
        const p = this.pending.get(m.id);
        if (!p) return;
        this.pending.delete(m.id);
        if (m.error) p.reject(new Error(m.error.message));
        else p.resolve(m.result);
      } else if (m.method) this.events.push(m);
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() {
    try {
      this.ws?.close();
    } catch {
      /* The browser process cleanup remains authoritative. */
    }
  }
}
async function getPageTarget() {
  const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json`)).json();
  const t =
    list.find((x) => x.type === 'page' && String(x.url).includes('localhost:3101')) ||
    list.find((x) => x.type === 'page');
  if (!t) throw new Error('找不到 Studio page target');
  return t;
}
async function evalMain(cdp, expression) {
  const r = await cdp.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text || 'Runtime.evaluate failed');
  return r.result?.value;
}
async function waitDom(cdp) {
  const end = Date.now() + 60000;
  while (Date.now() < end) {
    try {
      if (
        await evalMain(cdp, "document.readyState==='complete'||document.readyState==='interactive'")
      )
        return;
    } catch {
      /* Navigation can briefly replace the execution context. */
    }
    await sleep(250);
  }
  throw new Error('Studio DOM wait timeout');
}
async function studioState(cdp, expected = '') {
  return evalMain(
    cdp,
    `(()=>({url:location.href,body:document.body?.innerText||'',ready:document.readyState,hasLogin:!![...document.querySelectorAll('button')].find(b=>b.textContent.includes('使用开发管理员登录')),boot:document.querySelector('.studio-boot')?.textContent||'',alert:document.querySelector('[role=alert]')?.textContent||'',hasPage:!!document.querySelector('.studio-page'),expected:${JSON.stringify(expected)}?document.body?.innerText?.includes(${JSON.stringify(expected)}):true,hasControls:!!document.querySelector('select[aria-label="预览世界"]')}))()`,
  );
}
async function loginIfNeeded(cdp, state) {
  if (!state?.hasLogin) return false;
  const login = await evalMain(
    cdp,
    `(async()=>{try{const r=await fetch('/api/studio/session',{method:'POST',headers:{'content-type':'application/json'},body:'{}',credentials:'same-origin'});const t=await r.text();return {ok:r.ok,status:r.status,text:t.slice(0,2000)};}catch(e){return {ok:false,status:0,text:String(e)}}})()`,
  );
  if (!login?.ok) throw new Error(`Studio login failed ${login?.status}: ${login?.text || ''}`);
  return true;
}
async function waitStudioRoute(
  cdp,
  route,
  expected,
  { requireOperations = false, requireControls = false } = {},
) {
  await cdp.send('Page.navigate', { url: `${STUDIO}${route}` });
  await waitDom(cdp);
  const end = Date.now() + 180000;
  let last = null;
  let relogged = false;
  while (Date.now() < end) {
    last = await studioState(cdp, expected);
    if (last.hasLogin && !relogged) {
      await loginIfNeeded(cdp, last);
      relogged = true;
      await cdp.send('Page.reload', { ignoreCache: true });
      await waitDom(cdp);
      await sleep(300);
      continue;
    }
    if (last.alert) throw new Error(`Studio ${route} alert: ${last.alert}`);
    const operationsReady =
      !requireOperations ||
      (last.body.includes('环境：') && !last.body.includes('正在读取运营数据…'));
    const controlsReady = !requireControls || last.hasControls;
    if (last.hasPage && last.expected && operationsReady && controlsReady) return last;
    await sleep(500);
  }
  writeJson(
    resolve(LOGS, `chatgpt-f3-studio-timeout-${route.slice(1).replaceAll('/', '-')}.json`),
    { capturedAt: now(), last },
  );
  throw new Error(`Studio ${route} 未在 3 分钟内达到最终 UI 状态。`);
}
async function captureStudio(cdp) {
  const specs = [
    { route: '/experience-preview', expected: '世界与人物预览', requireControls: true },
    { route: '/assets', expected: '素材' },
    { route: '/simulator', expected: '模型模拟器' },
    { route: '/commerce', expected: '商品与权益', requireOperations: true },
  ];
  const checks = [];
  for (const spec of specs) {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
      screenWidth: 1440,
      screenHeight: 900,
    });
    const state = await waitStudioRoute(cdp, spec.route, spec.expected, spec);
    await sleep(250);
    const geom = await evalMain(
      cdp,
      '({w:innerWidth,h:innerHeight,sw:document.documentElement.scrollWidth,sh:document.documentElement.scrollHeight})',
    );
    const shot = await cdp.send('Page.captureScreenshot', {
      format: 'jpeg',
      quality: 90,
      fromSurface: true,
      captureBeyondViewport: false,
    });
    const name = `studio-final-${spec.route.slice(1).replaceAll('/', '-')}-1440-f3.jpg`;
    writeFileSync(resolve(REVIEW, 'screenshots', name), Buffer.from(shot.data, 'base64'));
    checks.push({
      route: spec.route,
      expected: spec.expected,
      expectedPresent: true,
      bodyLength: state.body.length,
      operationsLoaded: spec.requireOperations ? state.body.includes('环境：') : null,
      controlsPresent: spec.requireControls ? state.hasControls : null,
      noHorizontalOverflow: geom.sw <= geom.w + 1,
      screenshot: `screenshots/${name}`,
    });
  }
  writeJson(resolve(REVIEW, 'studio-commerce-browser-final-f3.json'), { at: now(), checks });
  return checks;
}

function refreshScreenshotManifest(matrix) {
  const p = resolve(REVIEW, 'screenshot-manifest.json');
  let prior = { items: [] };
  try {
    prior = JSON.parse(readFileSync(p, 'utf8'));
  } catch {
    /* A missing legacy manifest starts with no prior items. */
  }
  const base = (prior.items || []).filter(
    (i) => !String(i.status || '').startsWith('FORMAL_MATRIX_'),
  );
  const formal = matrix.map((meta) => {
    const file = resolve(REVIEW, meta.file);
    const bytes = readFileSync(file);
    const pass = meta.acceptance?.pass === true;
    return {
      path: `${REVIEW_REL}/${meta.file}`.replaceAll('\\', '/'),
      sha256: sha256(bytes),
      bytes: bytes.length,
      width: meta.outerViewport?.width,
      height: meta.outerViewport?.height,
      recordedBrowserState: {
        key: meta.key,
        world: meta.world,
        name: meta.name,
        characterId: meta.characterId,
        viewport: meta.viewport,
        screen: meta.screen,
        capture: meta.capture,
        frameMetrics: meta.frameMetrics,
        assertions: meta.assertions,
        acceptance: meta.acceptance,
      },
      status: pass ? 'FORMAL_MATRIX_ACCEPTED_F3' : 'FORMAL_MATRIX_REJECTED_F3',
      finalMatrixAccepted: pass,
      notes: [
        'F3 uses screen-aware acceptance. Reveal proves identity/world/visual/viewport. Result proves biography/deeds/engine evidence/contrast/related characters. Offscreen lazy thumbnails are verified against current public asset files rather than forced to load above the fold.',
      ],
    };
  });
  const accepted = formal.filter((x) => x.finalMatrixAccepted).length;
  writeJson(p, {
    status: accepted === 48 ? 'FORMAL_MATRIX_COMPLETE_PENDING_HUMAN_REVIEW' : 'FORMAL_MATRIX_CHECK',
    recordedFiles: base.length + formal.length,
    requiredFinalMatrix: 48,
    acceptedFinalMatrix: accepted,
    remainingFinalMatrix: 48 - accepted,
    refreshedAt: now(),
    items: [...base, ...formal],
  });
}
function refreshSourceManifest() {
  const p = resolve(REVIEW, 'source-manifest.json');
  let d;
  try {
    d = JSON.parse(readFileSync(p, 'utf8'));
  } catch {
    return { status: 'MISSING' };
  }
  const missing = [];
  let total = 0;
  d.files = (d.files || []).map((i) => {
    const abs = resolve(ROOT, i.path);
    if (!existsSync(abs)) {
      missing.push(i.path);
      return i;
    }
    const b = readFileSync(abs);
    total += b.length;
    return { ...i, bytes: b.length, sha256: sha256(b) };
  });
  d.status = missing.length
    ? 'FINAL_REFRESH_WITH_MISSING_PATHS'
    : 'FINAL_BROWSER_REFRESHED_PENDING_PACKAGE';
  d.fileCount = d.files.length;
  d.totalBytes = total;
  d.reviewZipCreated = false;
  d.generatedAt = now();
  d.takeoverMissingPaths = missing;
  writeJson(p, d);
  return { status: d.status, fileCount: d.fileCount, missingPaths: missing };
}

async function main() {
  const matrix = evaluateExistingMatrix();
  refreshScreenshotManifest(matrix.items);
  let a11y = {};
  try {
    a11y = JSON.parse(readFileSync(resolve(REVIEW, 'a11y-browser-final.json'), 'utf8'));
  } catch {
    /* Missing legacy evidence is reflected by the final pass check. */
  }
  const browser = await launchBrowser();
  let cdp;
  const consoleIssues = [];
  let studio;
  try {
    const target = await getPageTarget();
    cdp = new Cdp(target.webSocketDebuggerUrl);
    await cdp.open();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');
    await cdp.send('Network.enable');
    // Studio intentionally hides the full workbench below 900px. F2 inherited the prior mobile viewport here.
    // Force desktop metrics BEFORE the first route wait, then reload so the real workbench can render.
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
      screenWidth: 1440,
      screenHeight: 900,
    });
    await cdp.send('Page.navigate', { url: `${STUDIO}/experience-preview` });
    await waitDom(cdp);
    await sleep(250);
    // First route handles dev session establishment; subsequent full navigations reuse HttpOnly cookie.
    await waitStudioRoute(cdp, '/experience-preview', '世界与人物预览', { requireControls: true });
    studio = await captureStudio(cdp);
    for (const e of cdp.events) {
      if (e.method === 'Runtime.exceptionThrown')
        consoleIssues.push({ method: e.method, params: e.params });
      if (e.method === 'Log.entryAdded' && ['error', 'warning'].includes(e.params?.entry?.level))
        consoleIssues.push({ method: e.method, params: e.params });
    }
  } finally {
    try {
      cdp?.close();
    } catch {
      /* The browser process cleanup remains authoritative. */
    }
    browser.kill();
  }
  writeJson(resolve(REVIEW, 'console-final-chatgpt-f3.json'), {
    capturedAt: now(),
    issues: consoleIssues,
  });
  const sourceManifest = refreshSourceManifest();
  const a11yPass =
    a11y.motionReducedClass === true &&
    a11y.noHorizontalOverflow === true &&
    a11y.escapeClosedDialog === true;
  const studioPass =
    studio.length === 4 &&
    studio.every(
      (x) =>
        x.expectedPresent &&
        x.noHorizontalOverflow &&
        x.operationsLoaded !== false &&
        x.controlsPresent !== false,
    );
  const pass =
    matrix.pass &&
    a11yPass &&
    studioPass &&
    consoleIssues.length === 0 &&
    sourceManifest.missingPaths?.length === 0;
  const summary = {
    status: pass ? 'PASS' : 'CHECK',
    capturedAt: now(),
    baselineHead: BASELINE,
    formalMatrix: `${matrix.items.length}/48`,
    acceptedFormalMatrix: matrix.items.filter((x) => x.acceptance?.pass).length,
    matrixFailures: matrix.failures,
    a11y,
    a11yPass,
    studio,
    studioPass,
    consoleIssuesCount: consoleIssues.length,
    sourceManifest,
  };
  writeJson(resolve(REVIEW, 'browser-final-chatgpt-run-f3.json'), summary);
  console.log(JSON.stringify(summary, null, 2));
  if (!pass) process.exitCode = 3;
}
main().catch((e) => {
  console.error(e.stack || e);
  process.exitCode = 1;
});
