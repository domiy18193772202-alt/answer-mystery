import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const REVIEW_ROOT = path.resolve(
  process.env.GATE13_F3_REVIEW_ROOT ?? path.join(ROOT, 'review', 'GATE13_F3_WEB_FREE_LAUNCH'),
);
if (!REVIEW_ROOT.startsWith(path.join(ROOT, 'review') + path.sep))
  throw new Error('Unsafe review output path');
const EVIDENCE_ROOT = path.join(REVIEW_ROOT, 'evidence');
const SCREENSHOT_ROOT = path.join(REVIEW_ROOT, 'screenshots');
const RUNTIME_ROOT = process.env.GATE13_F3_RUNTIME_ROOT;
const DATABASE_URL = process.env.GATE13_F3_DATABASE_URL;
const BASE_URL = process.env.GATE13_F3_BASE_URL ?? 'https://gate13.local:3443';
const UPSTREAM_URL = process.env.GATE13_F3_UPSTREAM_URL ?? 'http://127.0.0.1:3100';
const CANONICAL_HOST = new URL(BASE_URL).host;
const RUN_ID = randomBytes(6).toString('hex');

if (!RUNTIME_ROOT || !DATABASE_URL) throw new Error('F3 runtime and database inputs are required');
mkdirSync(EVIDENCE_ROOT, { recursive: true });
if (existsSync(SCREENSHOT_ROOT) && readdirSync(SCREENSHOT_ROOT).length)
  throw new Error('Refusing to overwrite existing screenshots');
mkdirSync(SCREENSHOT_ROOT, { recursive: true });

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const now = () => new Date().toISOString();
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const normalizeText = (value) =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();

function writeJson(filename, value) {
  writeFileSync(path.join(EVIDENCE_ROOT, filename), `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function browserExecutable() {
  const environment = process.env;
  const candidates = [
    environment.GATE13_BROWSER_EXE,
    `${environment['PROGRAMFILES(X86)'] ?? ''}\\Microsoft\\Edge\\Application\\msedge.exe`,
    `${environment.PROGRAMFILES ?? ''}\\Microsoft\\Edge\\Application\\msedge.exe`,
    `${environment.LOCALAPPDATA ?? ''}\\Microsoft\\Edge\\Application\\msedge.exe`,
    `${environment.PROGRAMFILES ?? ''}\\Google\\Chrome\\Application\\chrome.exe`,
  ].filter(Boolean);
  const selected = candidates.find((candidate) => existsSync(candidate));
  if (!selected) throw new Error('Edge or Chrome is required for F3 browser acceptance');
  return selected;
}

class Cdp {
  constructor(target, port) {
    this.target = target;
    this.port = port;
    this.id = 0;
    this.pending = new Map();
    this.analyticsEvents = [];
  }
  async open() {
    this.ws = new WebSocket(this.target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data));
      if (
        message.method === 'Network.requestWillBeSent' &&
        message.params?.request?.url?.endsWith('/api/analytics/events')
      ) {
        try {
          const body = JSON.parse(message.params.request.postData ?? '{}');
          if (typeof body.name === 'string') this.analyticsEvents.push(body.name);
        } catch {
          // Only the non-sensitive event name is retained for cancellation evidence.
        }
      }
      if (!message.id) return;
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      if (message.error) pending.reject(new Error(message.error.message));
      else pending.resolve(message.result);
    });
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Network.enable');
    return this;
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (result.exceptionDetails) {
      throw new Error(
        result.exceptionDetails.exception?.description ?? 'Runtime evaluation failed',
      );
    }
    return result.result?.value;
  }
  close() {
    this.ws?.close();
  }
}

async function waitForCdp(port) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (response.ok) return;
    } catch {
      // Browser startup is bounded by the deadline.
    }
    await sleep(200);
  }
  throw new Error(`Browser CDP ${port} did not become ready`);
}

async function newTarget(port, url = 'about:blank') {
  const response = await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, {
    method: 'PUT',
  });
  if (!response.ok) throw new Error(`Cannot create browser target on ${port}`);
  return new Cdp(await response.json(), port).open();
}

async function launchBrowser(name, port) {
  const profile = path.join(RUNTIME_ROOT, `browser-${RUN_ID}-${name}`);
  if (!path.resolve(profile).startsWith(path.resolve(RUNTIME_ROOT) + path.sep)) {
    throw new Error('Unsafe browser profile path');
  }
  rmSync(profile, { recursive: true, force: true });
  mkdirSync(profile, { recursive: true });
  const child = spawn(
    browserExecutable(),
    [
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-sync',
      '--headless=new',
      '--hide-scrollbars',
      '--ignore-certificate-errors',
      '--allow-insecure-localhost',
      '--force-device-scale-factor=1',
      `--host-resolver-rules=MAP gate13.local 127.0.0.1,EXCLUDE localhost`,
      '--window-size=1440,900',
      'about:blank',
    ],
    { stdio: 'ignore', windowsHide: true },
  );
  await waitForCdp(port);
  return { child, page: await newTarget(port), port };
}

async function closeBrowser(browser) {
  const exited = new Promise((resolve) => browser.child.once('exit', resolve));
  try {
    await Promise.race([browser.page?.send('Browser.close'), sleep(500)]);
  } catch {
    // Fall through to the exact spawned-process fallback.
  }
  browser.page?.close();
  await Promise.race([exited, sleep(2_500)]);
  if (browser.child.exitCode === null) {
    browser.child.kill();
    await Promise.race([exited, sleep(1_000)]);
  }
}

async function waitFor(page, expression, label, timeout = 30_000) {
  const deadline = Date.now() + timeout;
  let lastError = null;
  while (Date.now() < deadline) {
    try {
      if (await page.evaluate(expression)) return;
    } catch (error) {
      lastError = error;
    }
    await sleep(150);
  }
  throw new Error(`${label} timed out${lastError ? `: ${lastError.message}` : ''}`);
}

async function navigate(page, pathname) {
  const url = pathname.startsWith('http') ? pathname : `${BASE_URL}${pathname}`;
  await page.send('Page.navigate', { url });
  await waitFor(
    page,
    `document.readyState === 'complete' || document.readyState === 'interactive'`,
    `navigation ${pathname}`,
  );
  await waitFor(page, 'Boolean(document.body)', `body ${pathname}`);
  await sleep(250);
}

async function waitText(page, text, timeout = 30_000) {
  await waitFor(
    page,
    `document.body?.innerText.includes(${JSON.stringify(text)}) === true`,
    `text ${text}`,
    timeout,
  );
}

async function clickText(page, text, exact = true) {
  const clicked = await page.evaluate(`(()=>{
    const norm=(v)=>String(v||'').replace(/\\s+/g,' ').trim();
    const accessibleText=(node)=>{
      const clone=node.cloneNode(true);
      clone.querySelectorAll('[aria-hidden="true"]').forEach((hidden)=>hidden.remove());
      return norm(node.getAttribute('aria-label')||clone.textContent);
    };
    const expected=${JSON.stringify(text)};
    const element=[...document.querySelectorAll('button,a,summary')].find((node)=>{
      const value=accessibleText(node);
      return ${exact ? 'value===expected' : 'value.includes(expected)'};
    });
    if(!element || element.disabled) return false;
    element.click(); return true;
  })()`);
  if (!clicked) throw new Error(`Cannot click ${text}`);
}

async function clickSelector(page, selector) {
  const clicked = await page.evaluate(
    `(()=>{const node=document.querySelector(${JSON.stringify(
      selector,
    )});if(!node||node.disabled)return false;node.click();return true})()`,
  );
  if (!clicked) throw new Error(`Cannot click selector ${selector}`);
}

async function setInput(page, labelText, value) {
  const changed = await page.evaluate(`(()=>{
    const expected=${JSON.stringify(labelText)};
    const label=[...document.querySelectorAll('label')].find((node)=>node.textContent.includes(expected));
    const input=label?.querySelector('input,textarea');
    if(!input)return false;
    const prototype=input instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype,'value').set.call(input,${JSON.stringify(value)});
    input.dispatchEvent(new Event('input',{bubbles:true}));
    input.dispatchEvent(new Event('change',{bubbles:true}));
    return true;
  })()`);
  if (!changed) throw new Error(`Cannot set input ${labelText}`);
}

async function setCheckbox(page, labelText) {
  const changed = await page.evaluate(`(()=>{
    const label=[...document.querySelectorAll('label')].find((node)=>node.textContent.includes(${JSON.stringify(
      labelText,
    )}));
    const input=label?.querySelector('input[type=checkbox]');
    if(!input)return false;
    if(!input.checked) input.click();
    return input.checked;
  })()`);
  if (!changed) throw new Error(`Cannot set checkbox ${labelText}`);
}

async function bodyText(page) {
  return normalizeText(await page.evaluate('document.body?.innerText ?? ""'));
}

async function screenshot(page, filename) {
  const capture = await page.send('Page.captureScreenshot', {
    format: 'png',
    fromSurface: true,
    captureBeyondViewport: false,
  });
  const bytes = Buffer.from(capture.data, 'base64');
  writeFileSync(path.join(SCREENSHOT_ROOT, filename), bytes);
  return { path: `screenshots/${filename}`, bytes: bytes.length, sha256: sha256(bytes) };
}

async function screenshotElements(page, selectors, filename) {
  const clip = await page.evaluate(`(()=>{
    const selectors=${JSON.stringify(selectors)};
    const nodes=selectors.map((selector)=>document.querySelector(selector));
    if(nodes.some((node)=>!node)) return null;
    const rects=nodes.map((node)=>node.getBoundingClientRect());
    const padding=24;
    const left=Math.max(0,Math.min(...rects.map((rect)=>rect.left+scrollX))-padding);
    const top=Math.max(0,Math.min(...rects.map((rect)=>rect.top+scrollY))-padding);
    const right=Math.min(document.documentElement.scrollWidth,Math.max(...rects.map((rect)=>rect.right+scrollX))+padding);
    const bottom=Math.min(document.documentElement.scrollHeight,Math.max(...rects.map((rect)=>rect.bottom+scrollY))+padding);
    return {x:left,y:top,width:right-left,height:bottom-top,scale:1};
  })()`);
  if (!clip || clip.width <= 0 || clip.height <= 0) {
    throw new Error(`Cannot capture ${filename}: ${selectors.join(', ')}`);
  }
  const capture = await page.send('Page.captureScreenshot', {
    format: 'png',
    fromSurface: true,
    captureBeyondViewport: true,
    clip,
  });
  const bytes = Buffer.from(capture.data, 'base64');
  writeFileSync(path.join(SCREENSHOT_ROOT, filename), bytes);
  return { path: `screenshots/${filename}`, bytes: bytes.length, sha256: sha256(bytes) };
}

async function fullPageScreenshot(page, filename) {
  const clip = await page.evaluate(
    '({x:0,y:0,width:innerWidth,height:Math.max(document.documentElement.scrollHeight,innerHeight),scale:1})',
  );
  const capture = await page.send('Page.captureScreenshot', {
    format: 'png',
    fromSurface: true,
    captureBeyondViewport: true,
    clip,
  });
  const bytes = Buffer.from(capture.data, 'base64');
  writeFileSync(path.join(SCREENSHOT_ROOT, filename), bytes);
  return { path: 'screenshots/' + filename, bytes: bytes.length, sha256: sha256(bytes) };
}

async function auditIcpFooter(page, records, captures) {
  const policy = await page.evaluate(
    "fetch('/api/public/policy',{cache:'no-store'}).then(r=>r.json())",
  );
  const expected = process.env.GATE13_F3_ICP_EXPECTED?.trim() || null;
  if ((policy.icpNumber?.trim() || null) !== expected)
    throw new Error('Unexpected isolated ICP configuration');
  await waitFor(
    page,
    expected
      ? "document.querySelector('.home-icp-footer a')?.textContent.trim() === " +
          JSON.stringify(expected)
      : "!document.querySelector('.home-icp-footer')",
    'ICP footer state',
  );
  for (const width of [320, 375, 390, 1440]) {
    await setViewport(page, width);
    await page.evaluate('window.scrollTo(0,document.documentElement.scrollHeight)');
    await sleep(150);
    const metrics = await page.evaluate(
      '(()=>{const f=document.querySelector(".home-icp-footer"),a=f?.querySelector("a"),r=a?.getBoundingClientRect(),n=document.querySelector(".bottom-navigation"),nr=n?.getBoundingClientRect(),ns=n?getComputedStyle(n):null;return {present:!!f,text:a?.textContent.trim()??null,href:a?.href??null,visible:!!r&&r.width>0&&r.height>0&&r.top>=0&&r.bottom<=innerHeight+1,navOverlap:!!r&&!!nr&&ns?.display!=="none"&&ns?.position==="fixed"&&r.bottom>nr.top+1,horizontalOverflow:document.documentElement.scrollWidth>innerWidth+1}})()',
    );
    if (
      expected
        ? !metrics.present ||
          metrics.text !== expected ||
          metrics.href !== 'https://beian.miit.gov.cn/' ||
          !metrics.visible ||
          metrics.navOverlap ||
          metrics.horizontalOverflow
        : metrics.present || metrics.horizontalOverflow
    )
      throw new Error('ICP footer failure: ' + JSON.stringify({ width, ...metrics }));
    records.push({
      state: expected ? 'CONFIGURED_SYNTHETIC_FIXTURE' : 'NULL_PRODUCTION_EQUIVALENT',
      width,
      ...metrics,
      status: 'PASS',
    });
    captures.push(
      await screenshot(page, 'icp-' + (expected ? 'fixture' : 'null') + '-' + width + '.png'),
    );
  }
  await setViewport(page, 1440);
  await prepareNormalScreenshot(page);
}

async function auditIcpClientFailures(page, records, captures) {
  for (const state of ['BLANK_RESPONSE', 'REQUEST_FAILURE']) {
    const response =
      state === 'REQUEST_FAILURE'
        ? 'Promise.reject(new Error("synthetic isolated policy failure"))'
        : 'Promise.resolve(new Response(JSON.stringify({icpNumber:"   "}),{status:200,headers:{"content-type":"application/json"}}))';
    const injected = await page.send('Page.addScriptToEvaluateOnNewDocument', {
      source:
        'const original=window.fetch.bind(window);window.__policyFixtureCalls=0;window.fetch=(input,init)=>{if(String(input).includes("/api/public/policy")){window.__policyFixtureCalls++;return ' +
        response +
        ';}return original(input,init);};',
    });
    try {
      await page.send('Page.reload', { ignoreCache: true });
      await waitFor(
        page,
        'window.__policyFixtureCalls>0 && document.querySelector(".home-page")!==null',
        'isolated policy fixture request',
      );
      await sleep(300);
      await setViewport(page, 320);
      if (await page.evaluate('Boolean(document.querySelector(".home-icp-footer"))'))
        throw new Error('ICP should be hidden: ' + state);
      records.push({
        state,
        source: 'BROWSER_ONLY_SYNTHETIC_FETCH_FIXTURE',
        width: 320,
        present: false,
        status: 'PASS',
      });
      captures.push(await screenshot(page, 'icp-' + state.toLowerCase() + '-320.png'));
    } finally {
      await page.send('Page.removeScriptToEvaluateOnNewDocument', {
        identifier: injected.identifier,
      });
    }
  }
  await page.send('Page.reload', { ignoreCache: true });
  await waitFor(
    page,
    "document.querySelectorAll('.platform-hero__fragment').length===4",
    'home restored after policy fixtures',
  );
  await setViewport(page, 1440);
}

async function auditAcceptedHeroWrap(page, records) {
  await setViewport(page, 320);
  await prepareNormalScreenshot(page);
  const metrics = await page.evaluate(
    '(()=>{const tiles=[...document.querySelectorAll(".platform-hero__fragment")],tile=tiles.find(n=>n.textContent.includes("王者荣耀")),label=tile?.querySelector(".platform-hero__fragment-short"),r=tile?.getBoundingClientRect(),lr=label?.getBoundingClientRect(),heights=tiles.map(n=>n.getBoundingClientRect().height);return {found:!!tile,tileHeights:heights,heightSpread:Math.max(...heights)-Math.min(...heights),labelInside:!!r&&!!lr&&lr.left>=r.left&&lr.right<=r.right+1&&lr.bottom<=r.bottom+1,documentWidth:document.documentElement.scrollWidth,viewport:innerWidth,point:r?{x:r.x+r.width/2,y:r.y+r.height/2}:null}})()',
  );
  if (
    !metrics.found ||
    !metrics.labelInside ||
    metrics.heightSpread > 1 ||
    metrics.documentWidth > 320 + 1
  )
    throw new Error('320 tile defect: ' + JSON.stringify(metrics));
  await page.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    button: 'left',
    clickCount: 1,
    ...metrics.point,
  });
  await page.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    button: 'left',
    clickCount: 1,
    ...metrics.point,
  });
  await waitFor(
    page,
    "location.pathname === '/world/honor-of-kings'",
    '320 tile real pointer click',
  );
  await navigate(page, '/');
  await waitFor(
    page,
    "document.querySelectorAll('.platform-hero__fragment').length===4",
    'hero reload',
  );
  await setViewport(page, 320);
  await page.evaluate(
    '[...document.querySelectorAll(".platform-hero__fragment")].find(n=>n.textContent.includes("王者荣耀")).focus()',
  );
  const focusVisible = await page.evaluate('document.activeElement.matches(":focus-visible")');
  await page.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'Enter',
    code: 'Enter',
    windowsVirtualKeyCode: 13,
  });
  await page.send('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key: 'Enter',
    code: 'Enter',
    windowsVirtualKeyCode: 13,
  });
  await waitFor(page, "location.pathname === '/world/honor-of-kings'", '320 tile keyboard Enter');
  records.push({
    case: 'HUMAN_ACCEPTED_CURRENT_WRAP',
    width: 320,
    ...metrics,
    focusVisible,
    pointerClick: 'PASS',
    keyboardEnter: 'PASS',
    status: 'PASS',
  });
  await navigate(page, '/');
  await waitFor(
    page,
    "document.querySelectorAll('.platform-hero__fragment').length===4",
    'hero restored',
  );
  await setViewport(page, 1440);
}

async function auditLegalCopy(page, screen, records) {
  await waitFor(
    page,
    'document.querySelector(\'a[href="mailto:194968882@qq.com"]\') !== null',
    'approved support email',
  );
  const text = await bodyText(page);
  if (/待人工.*确认|正式上线前必须完成|发布前由人工确认|7.?24|绝对安全|不使用Cookie/.test(text))
    throw new Error('Unfinished or unsupported legal copy');
  const emails = await page.evaluate(
    '[...document.querySelectorAll("a[href^=\\"mailto:\\"]")].map(n=>n.getAttribute("href"))',
  );
  if (!emails.length || emails.some((v) => v !== 'mailto:194968882@qq.com'))
    throw new Error('Support email mismatch');
  if (screen !== 'support') {
    await clickText(page, '联系支持');
    await waitFor(page, "location.pathname === '/support'", 'legal support navigation');
    await waitText(page, '194968882@qq.com');
    await navigate(page, screen === 'privacy-policy' ? '/legal/privacy' : '/legal/terms');
    await waitText(page, screen === 'privacy-policy' ? '隐私政策' : '用户协议');
  }
  records.push({
    screen,
    placeholderAbsent: true,
    singleSupportEmail: true,
    supportNavigation: screen === 'support' ? 'ON_SUPPORT' : 'PASS',
    status: 'PASS',
  });
}

async function prepareNormalScreenshot(page) {
  await page.evaluate('document.activeElement?.blur(); window.scrollTo(0, 0); true');
  await sleep(100);
}

async function setViewport(page, width, height = width >= 1000 ? 900 : 844) {
  await page.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    screenWidth: width,
    screenHeight: height,
    deviceScaleFactor: 1,
    mobile: width < 600,
  });
  await sleep(150);
}

async function auditCurrent(page, surface, width, records) {
  await setViewport(page, width);
  const metrics = await page.evaluate(`(()=>{
    const visible=(node)=>{const r=node.getBoundingClientRect(),s=getComputedStyle(node);return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none'};
    const controls=[...document.querySelectorAll('button,a,input,textarea,summary')].filter(visible);
    const primary=controls.filter((node)=>node.matches('button,.primary-cta,.secondary-cta,input'));
    const outside=controls.filter((node)=>{const r=node.getBoundingClientRect();return r.left < -1 || r.right > innerWidth + 1}).map((node)=>String(node.textContent||node.getAttribute('aria-label')||node.tagName).trim().slice(0,80));
    const effectiveRect=(node)=>node.matches('input[type=checkbox],input[type=radio]')&&node.labels?.[0]?node.labels[0].getBoundingClientRect():node.getBoundingClientRect();
    const tinyPrimary=primary.filter((node)=>{const r=effectiveRect(node);return r.width<44||r.height<40}).map((node)=>{const r=effectiveRect(node);return {name:String(node.labels?.[0]?.textContent||node.textContent||node.getAttribute('aria-label')||node.tagName).trim().slice(0,80),width:Math.round(r.width),height:Math.round(r.height)}});
    const oversizedChoiceInputs=controls.filter((node)=>node.matches('input[type=checkbox],input[type=radio]')).filter((node)=>{const r=node.getBoundingClientRect();return r.width>32||r.height>32}).map((node)=>{const r=node.getBoundingClientRect();return {name:String(node.labels?.[0]?.textContent||node.getAttribute('aria-label')||node.tagName).trim().slice(0,80),width:Math.round(r.width),height:Math.round(r.height)}});
    const clipped=[...document.querySelectorAll('main *')].filter((node)=>{if(!visible(node))return false;const s=getComputedStyle(node);return node.scrollWidth>node.clientWidth+2&&['hidden','clip'].includes(s.overflowX)&&s.whiteSpace==='nowrap'}).map((node)=>String(node.textContent||'').trim().slice(0,80));
    const unlabeled=[...document.querySelectorAll('input:not([type=hidden]),textarea,select')].filter((node)=>!node.labels?.length&&!node.getAttribute('aria-label')&&!node.getAttribute('aria-labelledby')).map((node)=>node.outerHTML.slice(0,160));
    const imagesWithoutAlt=[...document.querySelectorAll('img')].filter((node)=>visible(node)&&!node.hasAttribute('alt')).map((node)=>node.src);
    const headings=[...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(visible).map((node)=>Number(node.tagName.slice(1)));
    const headingSkips=headings.filter((level,index)=>index>0&&level>headings[index-1]+1);
    return {
      url:location.pathname,
      viewport:{width:innerWidth,height:innerHeight},
      documentWidth:document.documentElement.scrollWidth,
      bodyWidth:document.body.scrollWidth,
      horizontalOverflow:document.documentElement.scrollWidth>innerWidth+1||document.body.scrollWidth>innerWidth+1,
      outside,
      tinyPrimary,
      oversizedChoiceInputs,
      clipped,
      unlabeled,
      imagesWithoutAlt,
      headingSkips,
      recoveryKeyWrap:document.querySelector('.account-recovery-key code')?document.querySelector('.account-recovery-key code').scrollWidth<=document.querySelector('.account-recovery-key code').clientWidth+2:null,
    };
  })()`);
  records.push({ surface, width, ...metrics });
  if (
    metrics.horizontalOverflow ||
    metrics.viewport.width !== width ||
    metrics.outside.length ||
    metrics.tinyPrimary.length ||
    metrics.oversizedChoiceInputs.length ||
    metrics.clipped.length ||
    metrics.unlabeled.length ||
    metrics.imagesWithoutAlt.length ||
    metrics.headingSkips.length ||
    metrics.recoveryKeyWrap === false
  ) {
    throw new Error(
      `Mobile/basic usability failure on ${surface}@${width}: ${JSON.stringify(metrics)}`,
    );
  }
  return metrics;
}

async function auditWidths(page, surface, records, widths = [320, 375, 390, 1440]) {
  for (const width of widths) {
    await auditCurrent(page, surface, width, records);
    if (surface !== 'recovery-key') {
      await prepareNormalScreenshot(page);
      screenshots.push(
        await fullPageScreenshot(page, 'viewport-' + surface + '-' + width + '.png'),
      );
    }
  }
  await setViewport(page, 1440, 900);
}

async function auditKeyboardFocus(page, surface, records) {
  await page.evaluate('document.activeElement?.blur()');
  await page.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'Tab',
    code: 'Tab',
    windowsVirtualKeyCode: 9,
  });
  await page.send('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key: 'Tab',
    code: 'Tab',
    windowsVirtualKeyCode: 9,
  });
  await sleep(100);
  const focus = await page.evaluate(`(()=>{
    const node=document.activeElement;
    const style=node?getComputedStyle(node):null;
    return {
      tag:node?.tagName??null,
      name:String(node?.getAttribute?.('aria-label')||node?.textContent||node?.getAttribute?.('name')||'').replace(/\\s+/g,' ').trim().slice(0,120),
      interactive:Boolean(node?.matches?.('a,button,input,textarea,select,summary,[tabindex]:not([tabindex="-1"])')),
      focusVisible:Boolean(node?.matches?.(':focus-visible')),
      outline:style?style.outlineStyle+' '+style.outlineWidth:null,
    };
  })()`);
  records.push({ surface, ...focus });
  if (!focus.interactive || !focus.name || !focus.focusVisible) {
    throw new Error(`Keyboard focus failure on ${surface}: ${JSON.stringify(focus)}`);
  }
}

async function answerQuestion(page, doubleSubmit = false) {
  const before = await page.evaluate('location.pathname');
  await waitFor(
    page,
    `Boolean(document.querySelector('.question-card')) && Boolean(document.querySelector('[role=radio],.image-choice,.typed-confirm,.allocation-row input,input[type=range]'))`,
    `question controls ${before}`,
  );
  const prepared = await page.evaluate(`(()=>{
    const setValue=(input,value)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,String(value));input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}))};
    const allocation=[...document.querySelectorAll('.allocation-row input')];
    if(allocation.length){allocation.forEach((input,index)=>setValue(input,index===0?input.max:0));return 'allocation'}
    const image=document.querySelector('.image-choice:not([disabled])');if(image){image.click();return 'image-choice'}
    const radio=document.querySelector('[role=radio]:not([aria-disabled=true])');if(radio){radio.click();return 'choice'}
    const confirm=document.querySelector('.typed-confirm:not([disabled])');if(confirm){confirm.click();return 'typed'}
    return null;
  })()`);
  if (!prepared) throw new Error(`No answer control at ${before}`);
  await waitFor(
    page,
    `Boolean(document.querySelector('.typed-confirm:not([disabled])')) || Boolean(document.querySelector('.question-actions button:not([disabled]):last-child'))`,
    `answer ready ${before}`,
  );
  const typedNeedsConfirm = await page.evaluate(
    `(()=>{const button=document.querySelector('.typed-confirm:not([disabled])');return Boolean(button)&&!String(button.textContent).includes('已保存')})()`,
  );
  if (typedNeedsConfirm) await clickSelector(page, '.typed-confirm:not([disabled])');
  await waitFor(
    page,
    `Boolean(document.querySelector('.question-actions button:not([disabled]):last-child'))`,
    `next enabled ${before}`,
  );
  await page.evaluate(
    `(()=>{const button=document.querySelector('.question-actions button:last-child');button.click();${
      doubleSubmit ? 'button.click();' : ''
    }return true})()`,
  );
  await waitFor(
    page,
    `location.pathname !== ${JSON.stringify(before)}`,
    `advance from ${before}`,
    45_000,
  );
  await sleep(100);
}

async function startWorld(page, worldSlug) {
  await navigate(page, '/worlds');
  await waitFor(
    page,
    `document.querySelectorAll('button.world-card').length >= 6`,
    'world selection cards',
  );
  const selected = await page.evaluate(`(async()=>{
    const response=await fetch('/api/public/catalog',{cache:'no-store'});
    const payload=await response.json();
    const entry=payload.catalog?.find((candidate)=>candidate.world?.slug===${JSON.stringify(worldSlug)});
    const title=entry?.world?.name;
    const button=[...document.querySelectorAll('button.world-card')].find((candidate)=>candidate.textContent.includes(title));
    if(!button)return {clicked:false,title:title??null};
    button.click();
    return {clicked:true,title};
  })()`);
  if (!selected.clicked)
    throw new Error(`Cannot select world ${worldSlug}: ${JSON.stringify(selected)}`);
  await waitFor(
    page,
    `location.pathname === ${JSON.stringify(`/world/${worldSlug}`)}`,
    `world entry ${worldSlug}`,
  );
  try {
    await waitText(page, '开始探索');
  } catch (error) {
    const state = await page.evaluate(
      `({path:location.pathname,text:document.body?.innerText?.slice(0,1200)??''})`,
    );
    throw new Error(`${error.message}: ${JSON.stringify(state)}`, { cause: error });
  }
  await clickText(page, '开始探索');
  await waitText(page, '我准备好了');
  await clickText(page, '我准备好了');
  await waitFor(page, `location.pathname.includes('/question/')`, 'first question');
}

async function completeCurrentWorld(page, { doubleSubmitFirst = false } = {}) {
  let index = 0;
  while (await page.evaluate(`location.pathname.includes('/question/')`)) {
    await answerQuestion(page, doubleSubmitFirst && index === 0);
    index += 1;
    if (index > 128) throw new Error('Question loop exceeded safety bound');
  }
  if (await page.evaluate(`location.pathname.endsWith('/reveal')`)) {
    await waitFor(page, `Boolean(document.querySelector('.reveal-screen__skip'))`, 'result reveal');
    await clickSelector(page, '.reveal-screen__skip');
  }
  await waitFor(
    page,
    `location.pathname.startsWith('/result') && !location.pathname.endsWith('/reveal')`,
    'result page',
  );
  await waitText(page, '为什么你像');
  return index;
}

async function closeAndReopenTab(browser, pathname) {
  const targetId = browser.page.target.id;
  browser.page.close();
  await fetch(`http://127.0.0.1:${browser.port}/json/close/${targetId}`);
  browser.page = await newTarget(browser.port, `${BASE_URL}${pathname}`);
  await waitFor(browser.page, `location.pathname === ${JSON.stringify(pathname)}`, 'reopened tab');
  await waitFor(browser.page, `Boolean(document.body)`, 'reopened body');
  return browser.page;
}

async function fillAccountForm(page, mode, values) {
  const firstLabel = mode === 'register' ? '昵称' : '登录名';
  await waitFor(
    page,
    `[...document.querySelectorAll('label')].some(node=>node.textContent.includes(${JSON.stringify(firstLabel)}))`,
    `${mode} account form`,
  );
  if (mode === 'register') await setInput(page, '昵称', values.displayName);
  await setInput(page, '登录名', values.loginName);
  await setInput(page, mode === 'recover' ? '恢复密钥' : '密码', values.passwordOrKey);
  if (mode === 'register') {
    await setInput(page, '再次输入密码', values.passwordOrKey);
  } else if (mode === 'recover') {
    await setInput(page, '新密码', values.newPassword);
    await setInput(page, '再次输入新密码', values.newPassword);
  }
}

async function identityStatus(page) {
  return page.evaluate(
    `fetch('/api/identity/status',{cache:'no-store'}).then(async response=>({status:response.status,body:await response.json()}))`,
  );
}

async function safeUpstreamRequest(pathname, init = {}) {
  const response = await fetch(`${UPSTREAM_URL}${pathname}`, {
    ...init,
    headers: {
      host: CANONICAL_HOST,
      origin: BASE_URL,
      'x-forwarded-for': '127.0.0.1',
      'x-forwarded-host': CANONICAL_HOST,
      'x-forwarded-proto': 'https',
      'x-real-ip': '127.0.0.1',
      ...(init.headers ?? {}),
    },
  });
  const text = await response.text();
  return { status: response.status, text };
}

const browsers = [];
const screenshots = [];
const mobile = [];
const accessibility = [];
const journey = [];
const negative = [];
const finalChecks = { hero: [], icp: [], legal: [], canonicalRoutes: [] };
if (process.env.GATE13_F3_FOOTER_ONLY === '1') {
  const probe = await launchBrowser('footer-only', 9441);
  try {
    await navigate(probe.page, '/');
    await waitFor(probe.page, "document.querySelector('.home-page') !== null", 'home footer probe');
    await auditIcpFooter(probe.page, finalChecks.icp, screenshots);
    await auditIcpClientFailures(probe.page, finalChecks.icp, screenshots);
    writeJson('icp-runtime-check.json', {
      status: 'PASS',
      artifact: process.env.GATE13_F3_ARTIFACT_SHA256,
      checks: finalChecks.icp,
      screenshots,
    });
    console.log(
      JSON.stringify({ status: 'PASS', mode: 'FOOTER_ONLY', checks: finalChecks.icp.length }),
    );
  } finally {
    await closeBrowser(probe);
  }
  process.exit(0);
}
const database = postgres(DATABASE_URL, { max: 2, onnotice: () => {} });

try {
  const suffix = randomBytes(5).toString('hex');
  const mainAccount = {
    displayName: '本地验收旅人',
    loginName: `gate13_${suffix}`,
    password: `F3-old-${randomBytes(12).toString('base64url')}!`,
    newPassword: `F3-new-${randomBytes(12).toString('base64url')}!`,
  };
  const unrelated = {
    displayName: '无关验收账号',
    loginName: `other_${suffix}`,
    password: `F3-other-${randomBytes(12).toString('base64url')}!`,
  };

  const fresh = await launchBrowser('fresh', 9441);
  browsers.push(fresh);
  let page = fresh.page;
  const initialCookies = await page.send('Network.getAllCookies');
  if (initialCookies.cookies.length !== 0) {
    throw new Error('Fresh browser unexpectedly contained Gate 13 cookies');
  }
  await page.send('Page.addScriptToEvaluateOnNewDocument', {
    source:
      'window.__gate13InitialStorage={local:localStorage.length,session:sessionStorage.length}',
  });
  await navigate(page, '/');
  await waitFor(
    page,
    `document.querySelectorAll('.world-card,.world-selection-card').length >= 6 || document.body.innerText.includes('王者荣耀')`,
    'fresh landing content',
  );
  const initialStorage = await page.evaluate('window.__gate13InitialStorage');
  if (initialStorage.local !== 0 || initialStorage.session !== 0)
    throw new Error('Fresh browser storage was not empty');
  for (const route of ['/', '/worlds', '/legal/privacy', '/legal/terms', '/support', '/account']) {
    const response = await safeUpstreamRequest(route);
    if (response.status !== 200 || !response.text.includes('<html'))
      throw new Error('Canonical route failed: ' + route);
    finalChecks.canonicalRoutes.push({ route, httpStatus: response.status, status: 'PASS' });
  }
  await auditIcpFooter(page, finalChecks.icp, screenshots);
  await auditIcpClientFailures(page, finalChecks.icp, screenshots);
  await auditAcceptedHeroWrap(page, finalChecks.hero);
  screenshots.push(await screenshot(page, '01-fresh-landing-desktop.png'));
  await auditWidths(page, 'landing', mobile);
  await auditKeyboardFocus(page, 'landing', accessibility);
  await navigate(page, '/worlds');
  await waitFor(
    page,
    `document.querySelectorAll('.world-card,.world-selection-card').length >= 6 || document.body.innerText.includes('王者荣耀')`,
    'six-world catalog',
  );
  const catalog = await page.evaluate(
    `fetch('/api/public/catalog').then(response=>response.json())`,
  );
  if (!Array.isArray(catalog.catalog) || catalog.catalog.length !== 6) {
    throw new Error(`Expected six worlds, received ${catalog.catalog?.length ?? 'invalid'}`);
  }
  await auditWidths(page, 'world-selection', mobile);
  await setViewport(page, 320, 844);
  screenshots.push(await screenshot(page, '02-six-worlds-320.png'));
  await setViewport(page, 1440, 900);

  await startWorld(page, 'three-kingdoms');
  await auditWidths(page, 'question', mobile);
  await answerQuestion(page, true);
  const resumePath = await page.evaluate('location.pathname');
  await page.send('Page.reload', { ignoreCache: true });
  await waitFor(page, `location.pathname === ${JSON.stringify(resumePath)}`, 'refresh resume path');
  await waitFor(
    page,
    `Boolean(document.querySelector('.question-card'))`,
    'refresh resume question',
  );
  const refreshProgress = normalizeText(
    await page.evaluate(
      `document.querySelector('.progress')?.textContent ?? document.querySelector('[aria-label="探索进度"]')?.textContent ?? ''`,
    ),
  );
  page = await closeAndReopenTab(fresh, resumePath);
  await waitFor(page, `Boolean(document.querySelector('.question-card'))`, 'tab reopen resume');
  await navigate(page, '/worlds');
  await page.evaluate('history.back()');
  await waitFor(
    page,
    `location.pathname === ${JSON.stringify(resumePath)}`,
    'navigation back resume',
  );
  await waitFor(
    page,
    `Boolean(document.querySelector('.question-card'))`,
    'navigation back question',
  );
  await auditWidths(page, 'refresh-recovery', mobile);
  await setViewport(page, 375, 844);
  screenshots.push(await screenshot(page, '03-resumed-question-375.png'));
  await setViewport(page, 1440, 900);
  await completeCurrentWorld(page);
  await auditWidths(page, 'result', mobile);
  for (const width of [320, 375, 390, 1440]) {
    await setViewport(page, width);
    await page.evaluate('window.scrollTo(0,document.documentElement.scrollHeight)');
    screenshots.push(await screenshot(page, 'result-bottom-' + width + '.png'));
  }
  await setViewport(page, 1440);
  await prepareNormalScreenshot(page);
  const resultText = await bodyText(page);
  for (const required of ['为什么你像', '哪里不太一样', '%']) {
    if (!resultText.includes(required)) throw new Error(`Result page is missing ${required}`);
  }
  if (/socialEnergy|decisionWarmth|resultTemplateVersion|modelVersion/.test(resultText)) {
    throw new Error('Internal personality property leaked into the result UI');
  }
  screenshots.push(await screenshot(page, '04-first-result-desktop.png'));
  await setViewport(page, 1440, 900);
  screenshots.push(
    await screenshotElements(
      page,
      ['.profile-evidence', '.profile-contrast'],
      '04a-result-explanations-desktop.png',
    ),
  );
  screenshots.push(
    await screenshotElements(page, ['.result-product-save'], '04b-result-save-desktop.png'),
  );
  await clickSelector(page, '.profile-advanced > details > summary');
  await waitFor(
    page,
    `document.querySelector('.profile-advanced > details')?.open === true`,
    'expanded result analysis',
  );
  await auditWidths(page, 'result-expanded', mobile);
  screenshots.push(
    await screenshotElements(page, ['.profile-source-notes'], '04c-result-next-world-desktop.png'),
  );
  await setViewport(page, 390, 844);
  screenshots.push(
    await screenshotElements(
      page,
      ['.profile-evidence', '.profile-contrast'],
      '04d-result-explanations-390.png',
    ),
  );
  screenshots.push(
    await screenshotElements(page, ['.result-product-save'], '04e-result-save-390.png'),
  );
  screenshots.push(
    await screenshotElements(page, ['.profile-source-notes'], '04f-result-next-world-390.png'),
  );
  await setViewport(page, 1440, 900);
  await clickText(page, '保存到我的档案');
  await waitFor(page, `location.pathname === '/account/register'`, 'registration route');
  await waitText(page, '创建账号');
  await auditWidths(page, 'account-registration', mobile);
  await auditKeyboardFocus(page, 'account-registration', accessibility);
  await fillAccountForm(page, 'register', {
    displayName: mainAccount.displayName,
    loginName: mainAccount.loginName,
    passwordOrKey: mainAccount.password,
  });
  await clickText(page, '创建账号并保存');
  await waitText(page, '请保存你的账号恢复密钥', 45_000);
  const firstRecoveryKey = await page.evaluate(
    `document.querySelector('.recovery-key code')?.textContent ?? document.querySelector('code')?.textContent ?? ''`,
  );
  if (firstRecoveryKey.length < 20) throw new Error('One-time recovery key was not shown');
  const persistedSecret = await page.evaluate(
    `JSON.stringify({local:{...localStorage},session:{...sessionStorage}}).includes(${JSON.stringify(firstRecoveryKey)})`,
  );
  if (persistedSecret) throw new Error('Recovery key reached browser persistence');
  await auditWidths(page, 'recovery-key', mobile);
  await page.evaluate(
    `(()=>{const code=document.querySelector('.recovery-key code')??document.querySelector('code');if(code)code.textContent='[已遮盖的一次性恢复密钥]'})()`,
  );
  await setViewport(page, 390, 844);
  await prepareNormalScreenshot(page);
  screenshots.push(await screenshot(page, '05-recovery-key-normal-redacted-390.png'));
  await setViewport(page, 1440, 900);
  await setCheckbox(page, '我已把恢复密钥保存到安全的地方');
  await clickText(page, '我已安全保存，继续');
  await waitFor(page, `location.pathname === '/my-mystery/profile'`, 'claimed profile');
  await waitText(page, '这是当前阶段的你');
  const firstUser = await database`
    select ai.user_id
    from web_credentials wc join auth_identities ai on ai.id = wc.auth_identity_id
    where wc.login_name_normalized = ${mainAccount.loginName}
  `;
  const mainUserId = firstUser[0]?.user_id;
  if (!mainUserId) throw new Error('Registered user was not persisted');
  const claimCounts = await database`
    select
      (select count(*)::int from test_attempts where user_id=${mainUserId}) as attempts,
      (select count(*)::int from result_snapshots r join test_attempts a on a.id=r.attempt_id where a.user_id=${mainUserId} and r.supersedes_result_snapshot_id is null) as results,
      (select count(*)::int from identity_claim_requests where target_user_id=${mainUserId}) as claim_requests,
      (select count(distinct ps.result_id)::int from profile_sources ps join result_snapshots r on r.id=ps.result_id join test_attempts a on a.id=r.attempt_id where a.user_id=${mainUserId}) as distinct_profile_sources
  `;
  if (
    claimCounts[0].attempts !== 1 ||
    claimCounts[0].results !== 1 ||
    claimCounts[0].claim_requests !== 1 ||
    claimCounts[0].distinct_profile_sources !== 1
  ) {
    throw new Error(`Claim duplication invariant failed: ${JSON.stringify(claimCounts[0])}`);
  }
  journey.push({
    step: 'fresh_guest_register_claim',
    status: 'PASS',
    refreshProgress,
    ...claimCounts[0],
  });
  await navigate(page, '/my-mystery/timeline');
  await waitText(page, '查看当时的结果');
  await clickText(page, '查看当时的结果');
  await waitText(page, '当时的契合度');
  await clickText(page, '分享当时的结果');
  await waitFor(
    page,
    `Boolean(document.querySelector('input[aria-label="公开分享链接"]'))`,
    'share link',
  );
  const shareUrl = await page.evaluate(
    `document.querySelector('input[aria-label="公开分享链接"]')?.value ?? ''`,
  );
  if (!shareUrl.startsWith(`${BASE_URL}/s/`)) throw new Error('Public share URL was not created');
  const sharePage = await newTarget(fresh.port, shareUrl);
  await waitFor(
    sharePage,
    `Boolean(document.querySelector('.growth-public-share__layout h1')) && Boolean(document.querySelector('.growth-public-share__layout .primary-cta'))`,
    'public share snapshot',
  );
  const shareBeforeDelete = await sharePage.evaluate(`({
    identity:document.querySelector('.growth-public-share__layout h1')?.textContent?.trim()??'',
    cta:document.querySelector('.growth-public-share__layout .primary-cta')?.textContent?.trim()??'',
    hasError:Boolean(document.querySelector('[role=alert]')),
  })`);
  if (!shareBeforeDelete.identity || !shareBeforeDelete.cta || shareBeforeDelete.hasError) {
    throw new Error(
      `Public share did not resolve before deletion: ${JSON.stringify(shareBeforeDelete)}`,
    );
  }
  sharePage.close();

  const downloadRoot = path.join(RUNTIME_ROOT, 'downloads');
  mkdirSync(downloadRoot, { recursive: true });
  await page.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadRoot });
  await navigate(page, '/account');
  await waitText(page, '导出我的数据');
  await auditWidths(page, 'account-export', mobile);
  await clickText(page, '导出我的数据');
  await waitText(page, '数据已导出：');
  const downloadDeadline = Date.now() + 15_000;
  let downloaded = null;
  while (Date.now() < downloadDeadline) {
    downloaded = readdirSync(downloadRoot).find((name) => name.endsWith('.json')) ?? null;
    if (downloaded) break;
    await sleep(200);
  }
  if (!downloaded) throw new Error('User-facing export did not download a JSON file');
  const exportedText = readFileSync(path.join(downloadRoot, downloaded), 'utf8');
  const exported = JSON.parse(exportedText);
  if (
    exported.schemaVersion !== 2 ||
    exported.kind !== 'ANSWER_MYSTERY_USER_DATA' ||
    !exported.data?.attempts?.length ||
    !exported.data?.resultSnapshots?.length
  ) {
    throw new Error('Export omitted expected account history');
  }
  if (/password|recovery.*(?:hash|salt|key)|session.*(?:hash|token)|pepper/i.test(exportedText)) {
    throw new Error('Export exposed secret/security material');
  }
  journey.push({ step: 'export', status: 'PASS', bytes: Buffer.byteLength(exportedText) });
  await clickText(page, '退出账号');
  await waitFor(page, `location.pathname === '/'`, 'logout');

  const returning = await launchBrowser('returning', 9442);
  browsers.push(returning);
  const returningPage = returning.page;
  await navigate(returningPage, '/account/login');
  await waitText(returningPage, '登录');
  await auditWidths(returningPage, 'account-login', mobile);
  await waitText(returningPage, '登录');
  await fillAccountForm(returningPage, 'login', {
    loginName: mainAccount.loginName,
    passwordOrKey: mainAccount.password,
  });
  await clickText(returningPage, '登录');
  await waitFor(returningPage, `location.pathname === '/my-mystery/profile'`, 'returning login');
  await waitText(returningPage, '这是当前阶段的你');
  await navigate(returningPage, '/my-mystery/timeline');
  await waitText(returningPage, '查看当时的结果');
  journey.push({ step: 'returning_login_history', status: 'PASS' });
  await startWorld(returningPage, 'honor-of-kings');
  await completeCurrentWorld(returningPage);
  const honorDom = await returningPage.evaluate(
    `(()=>{const hero=document.querySelector('.identity-hero__image');const style=hero?getComputedStyle(hero):null;const before=hero?getComputedStyle(hero,'::before'):null;return {html:document.documentElement.outerHTML,images:[...document.images].map(image=>image.src),backgrounds:[...document.querySelectorAll('[style]')].map(node=>node.style.backgroundImage).filter(Boolean),safeComposition:style?{backgroundImage:style.backgroundImage,beforeContent:before?.content??null}:null}})()`,
  );
  if (JSON.stringify(honorDom).includes('/assets/gate-7/')) {
    throw new Error('Unapproved Honor of Kings character art reached production DOM');
  }
  if (
    !honorDom.safeComposition?.backgroundImage.includes('gradient') ||
    !honorDom.safeComposition?.beforeContent.includes('阵')
  ) {
    throw new Error(
      `Honor of Kings safe fallback composition is incomplete: ${JSON.stringify(honorDom.safeComposition)}`,
    );
  }
  screenshots.push(await screenshot(returningPage, '06-honor-of-kings-safe-fallback.png'));
  await navigate(returningPage, '/my-mystery/profile');
  await waitText(returningPage, '已探索世界');
  const profileText = await bodyText(returningPage);
  if (!profileText.includes('2')) throw new Error('Stage Profile did not reflect the second world');
  await auditWidths(returningPage, 'stage-profile', mobile);
  screenshots.push(await screenshot(returningPage, '07-two-world-stage-profile.png'));
  await navigate(returningPage, '/my-mystery/timeline');
  await waitText(returningPage, '王者');
  await auditWidths(returningPage, 'history', mobile);

  for (const policy of [
    ['/legal/privacy', 'privacy-policy'],
    ['/legal/terms', 'user-agreement'],
    ['/support', 'support'],
  ]) {
    await navigate(returningPage, policy[0]);
    await auditLegalCopy(returningPage, policy[1], finalChecks.legal);
    await auditWidths(returningPage, policy[1], mobile);
  }
  await navigate(returningPage, '/account/cancellation');
  await waitText(returningPage, '永久注销账号');
  await auditWidths(returningPage, 'account-cancellation', mobile);
  screenshots.push(await screenshot(returningPage, '08-cancellation-warning.png'));

  const recovery = await launchBrowser('recovery', 9443);
  browsers.push(recovery);
  const recoveryPage = recovery.page;
  await navigate(recoveryPage, '/account/recover');
  await waitText(recoveryPage, '使用恢复密钥设置新密码');
  await fillAccountForm(recoveryPage, 'recover', {
    loginName: mainAccount.loginName,
    passwordOrKey: firstRecoveryKey,
    newPassword: mainAccount.newPassword,
  });
  await clickText(recoveryPage, '更新密码');
  await waitText(recoveryPage, '请保存新的账号恢复密钥', 45_000);
  const replacementRecoveryKey = await recoveryPage.evaluate(
    `document.querySelector('.recovery-key code')?.textContent ?? document.querySelector('code')?.textContent ?? ''`,
  );
  if (replacementRecoveryKey.length < 20 || replacementRecoveryKey === firstRecoveryKey) {
    throw new Error('Recovery did not rotate the one-time key');
  }
  const revokedIdentity = await identityStatus(returningPage);
  const activeSessionsAfterRecovery = await database`
    select count(*)::int as active
    from auth_session_credentials
    where user_id=${mainUserId} and revoked_at is null
  `;
  if (
    revokedIdentity.status !== 401 ||
    revokedIdentity.body.error !== 'authentication_required' ||
    activeSessionsAfterRecovery[0].active !== 0
  ) {
    throw new Error(
      `Prior session survived password recovery: ${JSON.stringify({ revokedIdentity, activeSessions: activeSessionsAfterRecovery[0].active })}`,
    );
  }
  await recoveryPage.evaluate(
    `(()=>{const code=document.querySelector('.recovery-key code')??document.querySelector('code');if(code)code.textContent='[已遮盖的新恢复密钥]'})()`,
  );
  await setCheckbox(recoveryPage, '我已把恢复密钥保存到安全的地方');
  await clickText(recoveryPage, '我已安全保存，继续');
  await waitFor(recoveryPage, `location.pathname === '/account/login'`, 'post-recovery login');
  await fillAccountForm(recoveryPage, 'login', {
    loginName: mainAccount.loginName,
    passwordOrKey: mainAccount.newPassword,
  });
  await clickText(recoveryPage, '登录');
  await waitFor(recoveryPage, `location.pathname === '/my-mystery/profile'`, 'new password login');
  await waitText(recoveryPage, '这是当前阶段的你');
  journey.push({ step: 'password_recovery', status: 'PASS', priorSessionRevoked: true });

  const failures = await launchBrowser('failures', 9444);
  browsers.push(failures);
  const failurePage = failures.page;
  await navigate(failurePage, '/account/login');
  await fillAccountForm(failurePage, 'login', {
    loginName: mainAccount.loginName,
    passwordOrKey: mainAccount.password,
  });
  await clickText(failurePage, '登录');
  await waitFor(
    failurePage,
    `Boolean(document.querySelector('[role=alert]'))`,
    'old password rejection',
    45_000,
  );
  const oldPasswordMessage = normalizeText(
    await failurePage.evaluate(`document.querySelector('[role=alert]')?.textContent ?? ''`),
  );
  if (!oldPasswordMessage.includes('不正确'))
    throw new Error('Old password failure was not understandable');
  negative.push({ case: 'old_password', status: 'PASS', message: oldPasswordMessage });
  await navigate(failurePage, '/account/recover');
  await fillAccountForm(failurePage, 'recover', {
    loginName: mainAccount.loginName,
    passwordOrKey: firstRecoveryKey,
    newPassword: `${mainAccount.newPassword}x`,
  });
  await clickText(failurePage, '更新密码');
  await waitFor(
    failurePage,
    `Boolean(document.querySelector('[role=alert]'))`,
    'old recovery rejection',
    45_000,
  );
  const oldRecoveryMessage = normalizeText(
    await failurePage.evaluate(`document.querySelector('[role=alert]')?.textContent ?? ''`),
  );
  if (!oldRecoveryMessage.includes('不正确'))
    throw new Error('Old recovery-key failure was not understandable');
  negative.push({ case: 'old_recovery_key', status: 'PASS', message: oldRecoveryMessage });
  await navigate(failurePage, '/account/register');
  await fillAccountForm(failurePage, 'register', {
    displayName: '重复账号',
    loginName: mainAccount.loginName,
    passwordOrKey: mainAccount.newPassword,
  });
  await clickText(failurePage, '创建账号');
  await waitFor(
    failurePage,
    `Boolean(document.querySelector('[role=alert]'))`,
    'duplicate registration',
    45_000,
  );
  negative.push({
    case: 'duplicate_registration',
    status: 'PASS',
    message: normalizeText(
      await failurePage.evaluate(`document.querySelector('[role=alert]')?.textContent ?? ''`),
    ),
  });

  await navigate(failurePage, '/account/login');
  await fillAccountForm(failurePage, 'login', {
    loginName: mainAccount.loginName,
    passwordOrKey: mainAccount.newPassword,
  });
  await failurePage.evaluate(
    `window.__gate13Fetch=window.fetch;window.fetch=()=>Promise.reject(new DOMException('offline','NetworkError'))`,
  );
  await clickText(failurePage, '登录');
  await waitFor(failurePage, `Boolean(document.querySelector('[role=alert]'))`, 'offline error');
  const offlineMessage = normalizeText(
    await failurePage.evaluate(`document.querySelector('[role=alert]')?.textContent ?? ''`),
  );
  if (!offlineMessage.includes('网络连接')) throw new Error('Offline UI exposed an internal error');
  await failurePage.evaluate(`window.fetch=window.__gate13Fetch`);
  negative.push({ case: 'backend_unavailable', status: 'PASS', message: offlineMessage });
  await failurePage.evaluate(
    `window.fetch=()=>new Promise((resolve,reject)=>setTimeout(()=>reject(new DOMException('timeout','AbortError')),100))`,
  );
  await clickText(failurePage, '登录');
  await waitFor(failurePage, `Boolean(document.querySelector('[role=alert]'))`, 'timeout error');
  const timeoutMessage = normalizeText(
    await failurePage.evaluate(`document.querySelector('[role=alert]')?.textContent ?? ''`),
  );
  await failurePage.evaluate(`window.fetch=window.__gate13Fetch`);
  negative.push({
    case: 'api_timeout',
    status: timeoutMessage.includes('网络连接') ? 'PASS' : 'FAIL',
    message: timeoutMessage,
  });
  await failurePage.evaluate(
    `window.fetch=()=>Promise.resolve(new Response(JSON.stringify({error:'persistence_unavailable'}),{status:503,headers:{'content-type':'application/json'}}))`,
  );
  await clickText(failurePage, '登录');
  await waitFor(
    failurePage,
    `document.querySelector('[role=alert]')?.textContent?.includes('账户服务暂时无法连接') === true`,
    'safe simulated 5xx',
  );
  const serverErrorMessage = normalizeText(
    await failurePage.evaluate(`document.querySelector('[role=alert]')?.textContent ?? ''`),
  );
  await failurePage.evaluate(`window.fetch=window.__gate13Fetch`);
  negative.push({
    case: 'server_5xx_simulated',
    status:
      /账户服务暂时无法连接/.test(serverErrorMessage) &&
      !/stack|sql|exception|persistence_unavailable/i.test(serverErrorMessage)
        ? 'PASS'
        : 'FAIL',
    httpStatus: 503,
    message: serverErrorMessage,
  });
  await failurePage.evaluate(`document.querySelectorAll('input').forEach(input=>input.value='')`);
  await auditWidths(failurePage, 'account-error', mobile);
  screenshots.push(await screenshot(failurePage, '09-safe-network-error.png'));

  await navigate(recoveryPage, '/my-mystery/results/not-a-real-result');
  await waitText(recoveryPage, '这份历史结果暂时无法读取');
  await auditWidths(recoveryPage, 'empty-history', mobile);
  negative.push({
    case: 'invalid_history_id',
    status: 'PASS',
    message: 'safe user-facing not-found state',
  });
  const invalidResult = await safeUpstreamRequest('/api/me/results/not-a-real-result', {
    headers: { cookie: '' },
  });
  negative.push({
    case: 'invalid_result_id',
    status:
      [401, 404].includes(invalidResult.status) && !/stack|sql|exception/i.test(invalidResult.text)
        ? 'PASS'
        : 'FAIL',
    httpStatus: invalidResult.status,
  });
  const crossOrigin = await safeUpstreamRequest('/api/guest/session', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://evil.invalid' },
    body: '{}',
  });
  negative.push({
    case: 'cross_origin_mutation',
    status:
      crossOrigin.status === 403 && !/stack|sql|exception/i.test(crossOrigin.text)
        ? 'PASS'
        : 'FAIL',
    httpStatus: crossOrigin.status,
  });
  const badRequest = await safeUpstreamRequest('/api/web-account/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{"unexpected":true}',
  });
  negative.push({
    case: 'server_4xx',
    status:
      badRequest.status === 400 && !/stack|sql|exception/i.test(badRequest.text) ? 'PASS' : 'FAIL',
    httpStatus: badRequest.status,
  });

  const unrelatedBrowser = await launchBrowser('unrelated', 9445);
  browsers.push(unrelatedBrowser);
  const unrelatedPage = unrelatedBrowser.page;
  await navigate(unrelatedPage, '/account/register');
  await fillAccountForm(unrelatedPage, 'register', {
    displayName: unrelated.displayName,
    loginName: unrelated.loginName,
    passwordOrKey: unrelated.password,
  });
  await clickText(unrelatedPage, '创建账号');
  await waitText(unrelatedPage, '请保存你的账号恢复密钥', 45_000);
  await setCheckbox(unrelatedPage, '我已把恢复密钥保存到安全的地方');
  await clickText(unrelatedPage, '我已安全保存，继续');
  await waitFor(unrelatedPage, `location.pathname === '/my-mystery/profile'`, 'unrelated account');

  const requiredDurableAnalytics = [
    'landing_view',
    'world_view',
    'test_started',
    'question_progressed',
    'test_completed',
    'result_viewed',
    'result_evidence_viewed',
    'account_prompt_viewed',
    'registration_succeeded',
    'registration_failed',
    'login_succeeded',
    'login_failed',
    'guest_claim_succeeded',
    'history_opened',
    'historical_result_opened',
    'profile_viewed',
    'share_created',
    'return_visit',
    'recovery_started',
    'recovery_succeeded',
    'recovery_failed',
    'account_export_started',
    'account_export_succeeded',
  ];
  let durableAnalytics = [];
  let missingDurableAnalytics = requiredDurableAnalytics;
  const analyticsDeadline = Date.now() + 15_000;
  while (Date.now() < analyticsDeadline) {
    durableAnalytics = await database`
      select name, count(*)::int as count from analytics_events group by name order by name
    `;
    const durableAnalyticsNames = new Set(durableAnalytics.map((entry) => entry.name));
    missingDurableAnalytics = requiredDurableAnalytics.filter(
      (name) => !durableAnalyticsNames.has(name),
    );
    if (missingDurableAnalytics.length === 0) break;
    await sleep(200);
  }
  if (missingDurableAnalytics.length) {
    throw new Error(`Missing durable funnel analytics: ${missingDurableAnalytics.join(', ')}`);
  }

  await navigate(recoveryPage, '/account/cancellation');
  await waitText(recoveryPage, '永久注销账号');
  await setInput(recoveryPage, '输入当前登录名', mainAccount.loginName);
  await setCheckbox(recoveryPage, '我已了解：注销后账号和相关数据无法恢复');
  await clickText(recoveryPage, '永久注销账号');
  await waitFor(recoveryPage, `location.pathname === '/'`, 'account cancellation', 45_000);
  const deletedIdentity = await identityStatus(recoveryPage);
  if (
    deletedIdentity.body.state !== 'EMPTY' &&
    deletedIdentity.body.state !== 'GUEST' &&
    !(deletedIdentity.status === 401 && deletedIdentity.body.error === 'authentication_required')
  )
    throw new Error('Deleted account session remained active');
  const unrelatedIdentity = await identityStatus(unrelatedPage);
  if (unrelatedIdentity.body.state !== 'AUTHENTICATED')
    throw new Error('Unrelated account was affected');
  await navigate(unrelatedPage, new URL(shareUrl).pathname);
  await waitFor(unrelatedPage, `document.body.innerText.length > 0`, 'revoked share');
  const revokedShareText = await bodyText(unrelatedPage);
  if (!/无法|不存在|失效|未找到|暂时/.test(revokedShareText)) {
    throw new Error('Revoked share URL still appeared live after cancellation');
  }
  const postDelete = await database`
    select
      (select status from users where id=${mainUserId}) as status,
      (select count(*)::int from test_attempts where user_id=${mainUserId}) as attempts,
      (select count(*)::int from result_snapshots r join test_attempts a on a.id=r.attempt_id where a.user_id=${mainUserId}) as results,
      (select count(*)::int from auth_session_credentials where user_id=${mainUserId} and revoked_at is null) as active_sessions,
      (select count(*)::int from web_credentials wc join auth_identities ai on ai.id=wc.auth_identity_id join users u on u.id=ai.user_id where wc.login_name_normalized=${unrelated.loginName} and u.status='active') as active_unrelated
  `;
  if (
    postDelete[0].status !== 'deleted' ||
    postDelete[0].attempts !== 0 ||
    postDelete[0].results !== 0 ||
    postDelete[0].active_sessions !== 0 ||
    postDelete[0].active_unrelated !== 1
  ) {
    throw new Error(`Cancellation invariant failed: ${JSON.stringify(postDelete[0])}`);
  }
  journey.push({
    step: 'account_cancellation',
    status: 'PASS',
    sessionGone: true,
    shareRevoked: true,
    historyRowsAfterDelete: postDelete[0].attempts,
    authenticatedSessionsAfterDelete: postDelete[0].active_sessions,
    replacementIdentityState: deletedIdentity.body.state ?? deletedIdentity.body.error,
    unrelatedAccountSurvived: true,
  });
  const emittedAnalytics = browsers.flatMap((browser) => browser.page?.analyticsEvents ?? []);
  if (!emittedAnalytics.includes('account_delete_started')) {
    throw new Error('Cancellation analytics event was not emitted before lifecycle deletion');
  }

  const routeBoundary = {};
  const releaseOnlyRoutes = [
    { pathname: '/studio-preview', method: 'GET' },
    { pathname: '/api/mock-auth/register', method: 'POST', body: {} },
    { pathname: '/api/mock-auth/logout', method: 'POST', body: {} },
    {
      pathname: '/api/local-account/register',
      method: 'POST',
      body: {
        displayName: '生产边界验收',
        loginName: `disabled_${suffix}`,
        password: 'Disabled-local-auth-13!',
      },
    },
    {
      pathname: '/api/local-account/login',
      method: 'POST',
      body: { loginName: `disabled_${suffix}`, password: 'Disabled-local-auth-13!' },
    },
    { pathname: '/api/local-account/logout', method: 'POST', body: {} },
    { pathname: '/api/payments/mock/callback', method: 'POST', body: {} },
  ];
  for (const route of releaseOnlyRoutes) {
    const response = await safeUpstreamRequest(route.pathname, {
      method: route.method,
      ...(route.method === 'GET'
        ? {}
        : {
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(route.body),
          }),
    });
    routeBoundary[route.pathname] = response.status;
  }
  if (
    routeBoundary['/studio-preview'] !== 404 ||
    Object.entries(routeBoundary).some(
      ([route, status]) => route !== '/studio-preview' && ![403, 404, 503].includes(status),
    )
  ) {
    throw new Error(`Release-only route boundary failed: ${JSON.stringify(routeBoundary)}`);
  }

  const allMobilePassed = mobile.every(
    (entry) =>
      !entry.horizontalOverflow &&
      entry.outside.length === 0 &&
      entry.clipped.length === 0 &&
      entry.unlabeled.length === 0 &&
      entry.imagesWithoutAlt.length === 0 &&
      entry.headingSkips.length === 0,
  );
  const result = {
    status: 'PASS',
    completedAt: now(),
    baseUrl: BASE_URL,
    browser: 'Edge/Chrome headless through local TLS proxy',
    freshState: {
      cookiesBeforeVisit: initialCookies.cookies.length,
      localStorageBeforeHydration: initialStorage.local,
      sessionStorageBeforeHydration: initialStorage.session,
      priorAccount: false,
      priorHistory: false,
    },
    exactArtifactSha256: process.env.GATE13_F3_ARTIFACT_SHA256,
    journey,
    routeBoundary,
    screenshots: screenshots.map((entry) => entry.path),
    recoveryKeyPersisted: false,
    secretsRecorded: false,
  };
  writeJson('final-footer-legal-hero-checks.json', {
    status: 'PASS',
    exactArtifactSha256: process.env.GATE13_F3_ARTIFACT_SHA256,
    ...finalChecks,
    modalDialog: 'NOT_APPLICABLE_NO_MODAL_SURFACE_ACCOUNT_CANCELLATION_CONFIRMATION_PAGE_TESTED',
  });
  writeJson('browser-journey.json', result);
  writeJson('mobile-widths.json', {
    status: allMobilePassed ? 'PASS' : 'FAIL',
    widths: [320, 375, 390, 1440],
    checks: mobile,
  });
  writeJson('accessibility-basics.json', {
    status: 'PASS',
    scope: 'Practical keyboard focus and DOM semantics review; not a WCAG certification',
    keyboardFocus: accessibility,
    semanticChecks: {
      formLabels: 'PASS',
      headingHierarchy: 'PASS',
      imageAltBehavior: 'PASS',
      horizontalOverflow: 'PASS',
    },
  });
  writeJson('negative-cases.json', {
    status: negative.every((entry) => entry.status === 'PASS') ? 'PASS' : 'FAIL',
    cases: negative,
  });
  writeJson('analytics-funnel.json', {
    status: 'PASS',
    durableRequiredBeforeCancellation: requiredDurableAnalytics,
    durableMissingBeforeCancellation: missingDurableAnalytics,
    durableCountsBeforeCancellation: Object.fromEntries(
      durableAnalytics.map((entry) => [entry.name, entry.count]),
    ),
    cancellationEvent: {
      name: 'account_delete_started',
      emittedByBrowser: true,
      durableAfterDeletion: false,
      reason: 'F2 account lifecycle policy deletes user-linked analytics during cancellation',
    },
    secondWorldClassification:
      'derived from distinct world_id values across test_started/test_completed',
    rawAnswersRecorded: false,
    credentialsRecorded: false,
    recoverySecretsRecorded: false,
  });
  writeJson('screenshots-index.json', { status: 'AUTOMATED_BROWSER', items: screenshots });
  console.log(
    JSON.stringify({
      status: 'PASS',
      browserJourney: journey.length,
      mobileChecks: mobile.length,
      negativeCases: negative.length,
      screenshots: screenshots.length,
      analyticsEvents: durableAnalytics.length,
    }),
  );
} finally {
  await database.end({ timeout: 5 });
  for (const browser of browsers.reverse()) await closeBrowser(browser);
}
