import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import net from 'node:net';

const ROOT = process.env.ANSWER_MYSTERY_ROOT || 'D:\\Projects2\\answer-mystery';
const REVIEW_REL = 'review/gate-7-world-character-rebuild-mega';
const REVIEW = resolve(ROOT, REVIEW_REL);
const SHOTS = resolve(REVIEW, 'screenshots/formal-matrix');
const FORMAL = resolve(REVIEW, 'formal-matrix');
const LOGS = resolve(REVIEW, 'logs');
const CLIENT = 'http://localhost:3100';
const STUDIO = 'http://localhost:3101';
const CDP_PORT = Number(process.env.GATE7_CDP_PORT || 9337);
const BASELINE = 'd3a8b660c7e989b79c301930af4303af4d1448a6';
mkdirSync(SHOTS, { recursive: true });
mkdirSync(FORMAL, { recursive: true });
mkdirSync(LOGS, { recursive: true });

const targets = [
  {
    key: '01-three-kingdoms-cai-wenji',
    world: '三国秘境',
    testId: 'test.gate7.three-kingdoms.main',
    name: '蔡文姬',
    characterId: 'character.gate7.three-kingdoms.cai-wenji',
  },
  {
    key: '02-three-kingdoms-zhang-fei',
    world: '三国秘境',
    testId: 'test.gate7.three-kingdoms.main',
    name: '张飞',
    characterId: 'character.gate7.three-kingdoms.zhang-fei',
  },
  {
    key: '03-shanhai-kunpeng',
    world: '山海经秘境',
    testId: 'test.gate7.shanhai.main',
    name: '鲲鹏',
    characterId: 'character.gate7.shanhai.kunpeng',
  },
  {
    key: '04-shanhai-taotie',
    world: '山海经秘境',
    testId: 'test.gate7.shanhai.main',
    name: '饕餮',
    characterId: 'character.gate7.shanhai.taotie',
  },
  {
    key: '05-journey-west-sun-wukong',
    world: '西游秘境',
    testId: 'test.gate7.journey-west.main',
    name: '孙悟空',
    characterId: 'character.gate7.journey-west.sun-wukong',
  },
  {
    key: '06-journey-west-tieshan',
    world: '西游秘境',
    testId: 'test.gate7.journey-west.main',
    name: '铁扇公主',
    characterId: 'character.gate7.journey-west.tieshan',
  },
  {
    key: '07-honor-of-kings-li-bai',
    world: '王者荣耀秘境',
    testId: 'test.gate7.honor-of-kings.main',
    name: '李白',
    characterId: 'character.gate7.honor-of-kings.hok-131',
  },
  {
    key: '08-honor-of-kings-da-qiao',
    world: '王者荣耀秘境',
    testId: 'test.gate7.honor-of-kings.main',
    name: '大乔',
    characterId: 'character.gate7.honor-of-kings.hok-191',
  },
  {
    key: '09-afterlight-han-du',
    world: '末日秘境',
    testId: 'test.gate7.afterlight.main',
    name: '韩渡',
    characterId: 'character.gate7.afterlight.han-du',
  },
  {
    key: '10-afterlight-qiao-lan',
    world: '末日秘境',
    testId: 'test.gate7.afterlight.main',
    name: '乔岚',
    characterId: 'character.gate7.afterlight.qiao-lan',
  },
  {
    key: '11-greek-myth-athena',
    world: '希腊神话秘境',
    testId: 'test.gate7.greek-myth.main',
    name: '雅典娜',
    characterId: 'character.gate7.greek-myth.athena',
  },
  {
    key: '12-greek-myth-hephaestus',
    world: '希腊神话秘境',
    testId: 'test.gate7.greek-myth.main',
    name: '赫淮斯托斯',
    characterId: 'character.gate7.greek-myth.hephaestus',
  },
];
const viewports = [
  { label: 'desktop', width: 1440, height: 900 },
  { label: 'mobile', width: 375, height: 812 },
];
const screens = ['reveal', 'result'];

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
function log(...args) {
  console.log(`[${new Date().toLocaleTimeString()}]`, ...args);
}

async function portOpen(port, host = '127.0.0.1') {
  return await new Promise((resolvePort) => {
    const socket = net.connect({ port, host });
    const done = (v) => {
      socket.destroy();
      resolvePort(v);
    };
    socket.setTimeout(800);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

async function waitHttp(url, timeoutMs = 60000) {
  const end = Date.now() + timeoutMs;
  let last;
  while (Date.now() < end) {
    try {
      const r = await fetch(url, { redirect: 'manual' });
      if (r.status > 0) return r.status;
    } catch (e) {
      last = e;
    }
    await sleep(500);
  }
  throw new Error(`Timed out waiting for ${url}: ${last?.message || 'no response'}`);
}

function edgeCandidates() {
  if (process.platform !== 'win32') return ['/usr/bin/chromium', '/usr/bin/google-chrome'];
  const env = process.env;
  return [
    env.GATE7_BROWSER_EXE,
    `${env['PROGRAMFILES(X86)'] || ''}\\Microsoft\\Edge\\Application\\msedge.exe`,
    `${env.PROGRAMFILES || ''}\\Microsoft\\Edge\\Application\\msedge.exe`,
    `${env.LOCALAPPDATA || ''}\\Microsoft\\Edge\\Application\\msedge.exe`,
    `${env.PROGRAMFILES || ''}\\Google\\Chrome\\Application\\chrome.exe`,
    `${env['PROGRAMFILES(X86)'] || ''}\\Google\\Chrome\\Application\\chrome.exe`,
  ].filter(Boolean);
}

async function launchBrowser() {
  const exe = edgeCandidates().find((p) => existsSync(p));
  if (!exe) throw new Error('找不到 Edge/Chrome。可设置 GATE7_BROWSER_EXE 指向浏览器 exe。');
  const profile = resolve(REVIEW, 'tmp-browser-profile-chatgpt');
  mkdirSync(profile, { recursive: true });
  const args = [
    `--remote-debugging-port=${CDP_PORT}`,
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-sync',
    '--disable-features=Translate,OptimizationHints',
    '--headless=new',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    `${STUDIO}/experience-preview`,
  ];
  const child = spawn(exe, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  child.stdout?.on('data', (d) =>
    writeFileSync(resolve(LOGS, 'chatgpt-browser-stdout.log'), d, { flag: 'a' }),
  );
  child.stderr?.on('data', (d) =>
    writeFileSync(resolve(LOGS, 'chatgpt-browser-stderr.log'), d, { flag: 'a' }),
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
  throw new Error('浏览器已启动但 CDP 未在 30 秒内就绪。');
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
    this.ws.addEventListener('message', (event) => {
      const msg = JSON.parse(String(event.data));
      if (msg.id) {
        const p = this.pending.get(msg.id);
        if (!p) return;
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error.message));
        else p.resolve(msg.result);
      } else if (msg.method) this.events.push(msg);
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
  const target =
    list.find((t) => t.type === 'page' && String(t.url).includes('localhost:3101')) ||
    list.find((t) => t.type === 'page');
  if (!target) throw new Error('CDP 没有 page target');
  return target;
}

async function evalMain(cdp, expression, returnByValue = true) {
  const r = await cdp.send('Runtime.evaluate', {
    expression,
    returnByValue,
    awaitPromise: true,
    userGesture: true,
  });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text || 'Runtime.evaluate failed');
  return r.result?.value;
}
async function waitEval(cdp, expression, timeoutMs = 30000, label = expression.slice(0, 80)) {
  const end = Date.now() + timeoutMs;
  let last;
  while (Date.now() < end) {
    try {
      const v = await evalMain(cdp, expression);
      if (v) return v;
    } catch (e) {
      last = e;
    }
    await sleep(250);
  }
  throw new Error(`等待失败: ${label}; ${last?.message || ''}`);
}
async function setSelect(cdp, aria, value) {
  const expr = `(()=>{const e=[...document.querySelectorAll('select')].find(x=>x.getAttribute('aria-label')===${JSON.stringify(aria)}); if(!e) return false; const o=[...e.options].find(o=>o.value===${JSON.stringify(value)}||o.textContent.trim()===${JSON.stringify(value)}); if(!o) return 'NO_OPTION:'+e.innerText; e.value=o.value; e.dispatchEvent(new Event('change',{bubbles:true})); return true})()`;
  const v = await evalMain(cdp, expr);
  if (v !== true) throw new Error(`设置 ${aria}=${value} 失败: ${v}`);
}
async function clickText(cdp, text) {
  const expr = `(()=>{const e=[...document.querySelectorAll('button,a')].find(x=>x.textContent.trim().includes(${JSON.stringify(text)})); if(!e) return false; e.click(); return true})()`;
  return await evalMain(cdp, expr);
}

async function currentFrames(cdp) {
  const { frameTree } = await cdp.send('Page.getFrameTree');
  const out = [];
  const walk = (n) => {
    out.push(n.frame);
    for (const c of n.childFrames || []) walk(c);
  };
  walk(frameTree);
  return out;
}
async function clientFrameContext(cdp) {
  const frames = await currentFrames(cdp);
  const frame = frames.find((f) => String(f.url).startsWith(`${CLIENT}/studio-preview`));
  if (!frame) return null;
  const w = await cdp.send('Page.createIsolatedWorld', {
    frameId: frame.id,
    worldName: `gate7-${Date.now()}`,
  });
  return { frame, contextId: w.executionContextId };
}
async function evalFrame(cdp, expression) {
  const ctx = await clientFrameContext(cdp);
  if (!ctx) return null;
  const r = await cdp.send('Runtime.evaluate', {
    expression,
    contextId: ctx.contextId,
    returnByValue: true,
    awaitPromise: true,
  });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text || 'frame evaluate failed');
  return r.result?.value;
}

function serializeAx(nodes) {
  return (
    nodes
      .map((n) => {
        const role = n.role?.value || 'generic',
          name = n.name?.value || '',
          value = n.value?.value;
        return `- ${role}${name ? ` "${name}"` : ''}${value !== undefined ? `: ${JSON.stringify(value)}` : ''}`;
      })
      .join('\n') + '\n'
  );
}

async function studioSnapshot(cdp) {
  return await evalMain(
    cdp,
    `(()=>({
    url: location.href,
    ready: document.readyState,
    title: document.title,
    body: document.body?.innerText?.slice(0,12000) || '',
    hasControls: !!document.querySelector('select[aria-label="预览世界"]'),
    hasLogin: !![...document.querySelectorAll('button')].find(b=>b.textContent.includes('使用开发管理员登录')),
    alert: document.querySelector('[role="alert"]')?.textContent || '',
    boot: document.querySelector('.studio-boot')?.textContent || ''
  }))()`,
  );
}

async function saveStudioDiagnostic(cdp, label, extra = {}) {
  let snapshot;
  try {
    snapshot = await studioSnapshot(cdp);
  } catch (error) {
    snapshot = { snapshotError: String(error) };
  }
  writeJson(resolve(LOGS, `chatgpt-studio-${label}.json`), {
    capturedAt: now(),
    snapshot,
    ...extra,
  });
}

async function ensureLoggedIn(cdp) {
  await cdp.send('Page.navigate', { url: `${STUDIO}/experience-preview` });
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Network.enable');
  await cdp.send('Log.enable');
  await cdp.send('Accessibility.enable');
  await waitEval(
    cdp,
    `document.readyState==='complete'||document.readyState==='interactive'`,
    60000,
    'Studio DOM',
  );

  // The first state request is intentionally unauthenticated. Establish the dev-only
  // HttpOnly session explicitly from inside the Studio origin so login failure is observable.
  const initial = await studioSnapshot(cdp);
  if (!initial?.hasControls) {
    const login = await evalMain(
      cdp,
      `(async()=>{
      try {
        const r=await fetch('/api/studio/session',{method:'POST',headers:{'content-type':'application/json'},body:'{}',credentials:'same-origin'});
        const text=await r.text();
        return {ok:r.ok,status:r.status,text:text.slice(0,4000)};
      } catch(e) { return {ok:false,status:0,text:String(e)}; }
    })()`,
    );
    writeJson(resolve(LOGS, 'chatgpt-studio-login-response.json'), {
      capturedAt: now(),
      login,
      initial,
    });
    if (!login?.ok) {
      await saveStudioDiagnostic(cdp, 'login-failed', { login });
      throw new Error(
        `Studio 开发管理员登录失败: HTTP ${login?.status ?? 0}; ${login?.text || 'no response'}`,
      );
    }
    await cdp.send('Page.reload', { ignoreCache: true });
    await waitEval(
      cdp,
      `document.readyState==='complete'||document.readyState==='interactive'`,
      60000,
      'Studio DOM after login',
    );
  }

  const end = Date.now() + 180000;
  let last = null;
  while (Date.now() < end) {
    last = await studioSnapshot(cdp);
    if (last?.hasControls) return;
    // Surface real server/UI errors instead of timing out with no clue.
    if (last?.alert) {
      await saveStudioDiagnostic(cdp, 'alert', { last });
      throw new Error(`Studio 页面报错: ${last.alert}`);
    }
    await sleep(500);
  }
  await saveStudioDiagnostic(cdp, 'controls-timeout', { last });
  throw new Error(
    `等待失败: Studio preview controls; 页面状态已保存到 review/.../logs/chatgpt-studio-controls-timeout.json`,
  );
}

async function generatePreview(cdp, target, viewport, screen, reduced = false) {
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: viewport.width,
    height: viewport.height,
    deviceScaleFactor: 1,
    mobile: viewport.label === 'mobile',
    screenWidth: viewport.width,
    screenHeight: viewport.height,
  });
  // Keeping the Studio controls reachable is easier at desktop width. Configure first, then resize for full dialog capture.
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
    screenWidth: 1440,
    screenHeight: 900,
  });
  await setSelect(cdp, '预览世界', target.testId);
  await sleep(250);
  await waitEval(
    cdp,
    `(()=>{const e=document.querySelector('select[aria-label="预览人物"]'); return !!e && [...e.options].some(o=>o.value===${JSON.stringify(target.characterId)})})()`,
    10000,
    `人物 option ${target.name}`,
  );
  await setSelect(cdp, '预览人物', target.characterId);
  await setSelect(cdp, '预览尺寸', `${viewport.width}x${viewport.height}`);
  await setSelect(cdp, '预览页面', screen);
  const reducedState = await evalMain(
    cdp,
    `(()=>{const e=[...document.querySelectorAll('input[type=checkbox]')].find(x=>x.parentElement?.textContent.includes('Reduced Motion')); if(!e) return false; if(e.checked!==${reduced}) e.click(); return e.checked===${reduced}})()`,
  );
  if (!reducedState) throw new Error('Reduced Motion 复选框状态设置失败');
  await clickText(cdp, '计算并打开 Client 预览');
  await waitEval(
    cdp,
    `(()=>{const p=document.querySelector('[role=status]');return !!p&&p.textContent.includes(${JSON.stringify(target.name)})})()`,
    30000,
    `Engine preview ${target.name}`,
  );
  await clickText(cdp, '全窗口预览');
  await waitEval(cdp, `!!document.querySelector('dialog[open]')`, 10000, 'full window dialog');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: viewport.width,
    height: viewport.height,
    deviceScaleFactor: 1,
    mobile: viewport.label === 'mobile',
    screenWidth: viewport.width,
    screenHeight: viewport.height,
  });
  await sleep(350);
  await waitEval(cdp, `!!document.querySelector('dialog[open] iframe')`, 10000, 'preview iframe');
  const end = Date.now() + 30000;
  let frameState = null;
  while (Date.now() < end) {
    frameState = await evalFrame(
      cdp,
      `(()=>({text:document.body.innerText, ready:document.readyState, w:innerWidth,h:innerHeight,sw:document.documentElement.scrollWidth,sh:document.documentElement.scrollHeight, reduced:document.querySelector('.motion-reduced')!==null, bg:[...document.querySelectorAll('[role=img]')].map(e=>({label:e.getAttribute('aria-label')||'',background:getComputedStyle(e).backgroundImage})), imgs:[...document.images].map(i=>({src:i.currentSrc||i.src,complete:i.complete,naturalWidth:i.naturalWidth,naturalHeight:i.naturalHeight}))}))()`,
    );
    if (frameState?.text?.includes(target.name)) break;
    await sleep(250);
  }
  if (!frameState?.text?.includes(target.name))
    throw new Error(`Client iframe 没有出现人物 ${target.name}`);
  return frameState;
}

async function closePreview(cdp) {
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
    screenWidth: 1440,
    screenHeight: 900,
  });
  await sleep(120);
  await clickText(cdp, '返回编辑');
  await waitEval(cdp, `!document.querySelector('dialog[open]')`, 5000, 'dialog close');
}

async function captureMatrix(cdp) {
  const items = [];
  for (const target of targets) {
    for (const viewport of viewports) {
      for (const screen of screens) {
        const key = `${target.key}-${viewport.label}-${screen}`;
        log('CAPTURE', key);
        const state = await generatePreview(cdp, target, viewport, screen, false);
        const shot = await cdp.send('Page.captureScreenshot', {
          format: 'jpeg',
          quality: 92,
          fromSurface: true,
          captureBeyondViewport: false,
        });
        const bytes = Buffer.from(shot.data, 'base64');
        const imgRel = `screenshots/formal-matrix/${key}.jpg`;
        const imgAbs = resolve(REVIEW, imgRel);
        writeFileSync(imgAbs, bytes);
        const frames = await currentFrames(cdp);
        const cf = frames.find((f) => String(f.url).startsWith(`${CLIENT}/studio-preview`));
        const ax = cf
          ? await cdp.send('Accessibility.getFullAXTree', { frameId: cf.id })
          : { nodes: [] };
        writeFileSync(resolve(FORMAL, `${key}.dom.txt`), serializeAx(ax.nodes || []), 'utf8');
        const assertions = {
          exactScreenshotViewport: state.w === viewport.width && state.h === viewport.height,
          name: state.text.includes(target.name),
          profile: /人物档案|人物特点|身份/.test(state.text),
          deeds: /代表事迹|关键经历|事迹|履历/.test(state.text),
          why: /为什么像|你为什么像|相似/.test(state.text),
          difference: /哪里不同|不同之处|差异/.test(state.text),
          topMatches: /相近人物|相似人物|TOP|接近/.test(state.text),
          revealOpening: screen === 'result' ? true : state.text.length > 30,
          honorNameNotGeneric:
            target.world !== '王者荣耀秘境' ||
            !/你的身份\s*[:：]?\s*(战士|法师|辅助|刺客|射手|坦克)\b/.test(state.text),
          noHorizontalOverflow: state.sw <= state.w + 1,
          revealFitsViewport: screen === 'result' ? true : state.sh <= state.h + 2,
          allImagesLoaded: (state.imgs || []).every((i) => i.complete && i.naturalWidth > 0),
          backgroundPresent: (state.bg || []).some((x) => x.background && x.background !== 'none'),
        };
        const meta = {
          key,
          file: imgRel,
          world: target.world,
          name: target.name,
          characterId: target.characterId,
          viewport: `${viewport.width}x${viewport.height}`,
          screen,
          capture:
            'local Edge/Chrome CDP · Studio read-only Engine preview · formal Client components',
          outerViewport: { width: viewport.width, height: viewport.height },
          frameMetrics: {
            clientWidth: state.w,
            clientHeight: state.h,
            scrollWidth: state.sw,
            scrollHeight: state.sh,
            overflowX: state.sw > state.w + 1,
            reduced: String(state.reduced),
            roleImages: state.bg,
            images: state.imgs,
          },
          assertions,
          capturedAt: now(),
          sha256: sha256(bytes),
          bytes: bytes.length,
        };
        writeJson(resolve(FORMAL, `${key}.json`), meta);
        items.push(meta);
        await closePreview(cdp);
      }
    }
  }
  return items;
}

async function captureReducedMotion(cdp) {
  const t = targets[6],
    v = viewports[1];
  const state = await generatePreview(cdp, t, v, 'reveal', true);
  const result = {
    at: now(),
    target: t.name,
    viewport: `${v.width}x${v.height}`,
    motionReducedClass: state.reduced === true,
    noHorizontalOverflow: state.sw <= state.w + 1,
  };
  // Native keyboard: Escape should close the modal dialog and return focus to Studio without script-clicking the exit button.
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'Escape',
    code: 'Escape',
    windowsVirtualKeyCode: 27,
    nativeVirtualKeyCode: 27,
  });
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key: 'Escape',
    code: 'Escape',
    windowsVirtualKeyCode: 27,
    nativeVirtualKeyCode: 27,
  });
  await sleep(250);
  result.escapeClosedDialog = await evalMain(cdp, `!document.querySelector('dialog[open]')`);
  writeJson(resolve(REVIEW, 'a11y-browser-final.json'), result);
  return result;
}

async function captureStudioAndCommerce(cdp) {
  const checks = [];
  for (const route of ['/experience-preview', '/assets', '/simulator', '/commerce']) {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
      screenWidth: 1440,
      screenHeight: 900,
    });
    await cdp.send('Page.navigate', { url: `${STUDIO}${route}` });
    await waitEval(
      cdp,
      `document.readyState==='complete'||document.readyState==='interactive'`,
      15000,
      route,
    );
    await sleep(1200);
    const body = await evalMain(cdp, `document.body.innerText`);
    const geom = await evalMain(
      cdp,
      `({w:innerWidth,h:innerHeight,sw:document.documentElement.scrollWidth,sh:document.documentElement.scrollHeight})`,
    );
    const shot = await cdp.send('Page.captureScreenshot', {
      format: 'jpeg',
      quality: 90,
      fromSurface: true,
      captureBeyondViewport: false,
    });
    const name = `studio-final-${route.slice(1).replaceAll('/', '-') || 'home'}-1440.jpg`;
    writeFileSync(resolve(REVIEW, 'screenshots', name), Buffer.from(shot.data, 'base64'));
    checks.push({
      route,
      bodyHasContent: body.length > 80,
      noHorizontalOverflow: geom.sw <= geom.w + 1,
      screenshot: `screenshots/${name}`,
    });
  }
  writeJson(resolve(REVIEW, 'studio-commerce-browser-final.json'), { at: now(), checks });
  return checks;
}

function refreshScreenshotManifest(matrix) {
  const manifestPath = resolve(REVIEW, 'screenshot-manifest.json');
  let prior = { items: [] };
  try {
    prior = JSON.parse(readFileSync(manifestPath, 'utf8'));
  } catch {
    /* A missing legacy manifest starts with no prior items. */
  }
  const baseItems = (prior.items || []).filter((item) => item.status !== 'FORMAL_MATRIX_ACCEPTED');
  const formalItems = matrix.map((meta) => {
    const bytes = readFileSync(resolve(REVIEW, meta.file));
    return {
      path: `${REVIEW_REL}/${meta.file}`.replaceAll('\\', '/'),
      sha256: sha256(bytes),
      bytes: bytes.length,
      width: meta.outerViewport.width,
      height: meta.outerViewport.height,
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
      },
      status: 'FORMAL_MATRIX_ACCEPTED',
      finalMatrixAccepted: true,
      notes: [
        'Re-captured from current source by ChatGPT-authored local browser runner using Studio read-only Engine preview and formal Client components.',
      ],
    };
  });
  writeJson(manifestPath, {
    status:
      formalItems.length === 48
        ? 'FORMAL_MATRIX_COMPLETE_PENDING_HUMAN_REVIEW'
        : 'PARTIAL_FORMAL_MATRIX',
    recordedFiles: baseItems.length + formalItems.length,
    requiredFinalMatrix: 48,
    acceptedFinalMatrix: formalItems.length,
    remainingFinalMatrix: Math.max(0, 48 - formalItems.length),
    refreshedAt: now(),
    items: [...baseItems, ...formalItems],
  });
}
function refreshSourceManifest() {
  const path = resolve(REVIEW, 'source-manifest.json');
  let d;
  try {
    d = JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return { status: 'MISSING' };
  }
  const failures = [];
  let total = 0;
  d.files = (d.files || []).map((item) => {
    const abs = resolve(ROOT, item.path);
    if (!existsSync(abs)) {
      failures.push(item.path);
      return item;
    }
    const b = readFileSync(abs);
    total += b.length;
    return { ...item, bytes: b.length, sha256: sha256(b) };
  });
  d.status = failures.length
    ? 'FINAL_REFRESH_WITH_MISSING_PATHS'
    : 'FINAL_BROWSER_REFRESHED_PENDING_PACKAGE';
  d.fileCount = d.files.length;
  d.totalBytes = total;
  d.reviewZipCreated = false;
  d.generatedAt = now();
  d.takeoverMissingPaths = failures;
  writeJson(path, d);
  return { status: d.status, fileCount: d.fileCount, missingPaths: failures };
}

async function main() {
  // Servers and DB are intentionally external to this script; the companion PowerShell launches only task-owned dev servers.
  if (!(await portOpen(55435)))
    throw new Error(
      '127.0.0.1:55435 Gate 7 review PostgreSQL 未运行。不要重置数据库；先恢复原 review DB。',
    );
  await waitHttp(CLIENT);
  await waitHttp(STUDIO);
  const browser = await launchBrowser();
  let cdp;
  const consoleIssues = [];
  try {
    const target = await getPageTarget();
    cdp = new Cdp(target.webSocketDebuggerUrl);
    await cdp.open();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');
    await cdp.send('Network.enable');
    await cdp.send('Accessibility.enable');
    // Poll events after run; exceptions/log entries are still retained in cdp.events.
    await ensureLoggedIn(cdp);
    const matrix = await captureMatrix(cdp);
    const a11y = await captureReducedMotion(cdp);
    await ensureLoggedIn(cdp);
    const studio = await captureStudioAndCommerce(cdp);
    for (const e of cdp.events) {
      if (e.method === 'Runtime.exceptionThrown')
        consoleIssues.push({ method: e.method, params: e.params });
      if (e.method === 'Log.entryAdded' && ['error', 'warning'].includes(e.params?.entry?.level))
        consoleIssues.push({ method: e.method, params: e.params });
    }
    refreshScreenshotManifest(matrix);
    const sourceManifest = refreshSourceManifest();
    const allAssertions = matrix.every((m) => Object.values(m.assertions).every(Boolean));
    const summary = {
      status:
        allAssertions &&
        a11y.motionReducedClass &&
        a11y.escapeClosedDialog &&
        studio.every((x) => x.bodyHasContent && x.noHorizontalOverflow)
          ? 'PASS'
          : 'CHECK',
      capturedAt: now(),
      baselineHead: BASELINE,
      formalMatrix: `${matrix.length}/48`,
      allMatrixAssertionsPass: allAssertions,
      a11y,
      studio,
      consoleIssuesCount: consoleIssues.length,
      sourceManifest,
    };
    writeJson(resolve(REVIEW, 'browser-final-chatgpt-run.json'), summary);
    writeJson(resolve(REVIEW, 'console-final-chatgpt.json'), {
      capturedAt: now(),
      issues: consoleIssues,
    });
    console.log(JSON.stringify(summary, null, 2));
    if (summary.status !== 'PASS') process.exitCode = 3;
  } finally {
    try {
      cdp?.close();
    } catch {
      /* The browser process cleanup remains authoritative. */
    }
    browser.kill();
  }
}
main().catch((e) => {
  console.error(e.stack || e);
  process.exitCode = 1;
});
