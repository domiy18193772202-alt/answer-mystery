#!/usr/local/bin/node
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  randomBytes,
  randomUUID,
  sign,
} from 'node:crypto';
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { createServer, request } from 'node:http';
import { isAbsolute, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { OPERATOR_ISSUER, OPERATOR_STUDIO_ORIGIN } from './studio-operator-access.mjs';

const fingerprint = (key) =>
  createHash('sha256')
    .update(createPublicKey(key).export({ type: 'spki', format: 'der' }))
    .digest('hex');
const hash = (value) => createHash('sha256').update(value).digest('hex');
const subjectValid = (value) =>
  typeof value === 'string' &&
  /^[A-Za-z0-9._:@-]{1,200}$/.test(value) &&
  !/^studio-(development|preview|mock)/i.test(value);
const browserScript = `const fields=document.querySelector('main').dataset;async function poll(){const r=await fetch('/poll',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:fields.id,token:fields.token})});if(!r.ok){document.querySelector('#state').textContent='身份请求已失效，请返回后台重新登录。';return}const b=await r.json();if(b.assertion){if(fields.purpose==='login')location.replace(fields.returnUri+'#assertion='+encodeURIComponent(b.assertion));else document.querySelector('#state').textContent='初始化凭证只允许受控操作流程使用。';return}setTimeout(poll,2000)}poll();`;

function reply(response, status, body, type = 'application/json; charset=utf-8') {
  response.writeHead(status, {
    'content-type': type,
    'cache-control': 'no-store',
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'content-security-policy':
      "default-src 'none'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
  });
  response.end(type.startsWith('application/json') ? JSON.stringify(body) : body);
}
async function body(request) {
  if (request.headers['content-type'] !== 'application/json') throw new Error();
  let bytes = 0;
  const chunks = [];
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > 1024) throw new Error();
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export function createOperatorGateway({
  privateKey,
  stateDirectory,
  bootstrapEnabled = () => false,
  log = (entry) => process.stdout.write(JSON.stringify(entry) + '\n'),
  now = () => Date.now(),
}) {
  if (privateKey.asymmetricKeyType !== 'ed25519' || !isAbsolute(stateDirectory))
    throw new Error('INVALID_OPERATOR_GATEWAY_CONFIGURATION');
  mkdirSync(stateDirectory, { recursive: true, mode: 0o700 });
  const keyFingerprint = fingerprint(privateKey);
  const keyId = 'ed25519-' + keyFingerprint.slice(0, 40);
  const challenges = new Map();
  const seal = join(stateDirectory, 'bootstrap.sealed');
  const event = (requestId, result, actorId = null) =>
    log({
      event: 'studio_operator_gateway',
      requestId,
      result,
      timestamp: new Date(now()).toISOString(),
      actorId,
      operatorAuthentication: actorId ? 'ROOT_RESTRICTED_UNIX_SOCKET' : null,
    });
  const prune = () => {
    for (const [id, entry] of challenges) if (entry.expires <= now()) challenges.delete(id);
    for (const file of readdirSync(stateDirectory)) {
      if (!/^[a-f0-9]{64}\.nonce$/.test(file)) continue;
      if (Number(readFileSync(join(stateDirectory, file), 'utf8')) <= now())
        unlinkSync(join(stateDirectory, file));
    }
  };
  const publicServer = createServer(async (req, res) => {
    const requestId = randomUUID();
    try {
      const address = publicServer.address();
      const origin = `http://127.0.0.1:${address.port}`;
      if (
        req.headers.host !== `127.0.0.1:${address.port}` ||
        !['127.0.0.1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
      )
        throw new Error();
      const url = new URL(req.url, origin);
      if (req.method === 'GET' && url.pathname === '/health' && !url.search) {
        reply(res, 200, {
          ok: true,
          issuer: OPERATOR_ISSUER,
          audience: OPERATOR_STUDIO_ORIGIN,
          keyId,
          publicKeyFingerprint: keyFingerprint,
          bootstrapSealed: existsSync(seal),
        });
        return;
      }
      if (req.method === 'GET' && url.pathname === '/operator-login.js' && !url.search) {
        reply(res, 200, browserScript, 'text/javascript; charset=utf-8');
        return;
      }
      if (req.method === 'GET' && url.pathname === '/login') {
        const nonce = url.searchParams.get('nonce');
        const purpose = url.searchParams.get('purpose');
        if (
          !/^[A-Za-z0-9_-]{43}$/.test(nonce ?? '') ||
          !['login', 'bootstrap'].includes(purpose) ||
          url.searchParams.get('audience') !== OPERATOR_STUDIO_ORIGIN ||
          url.searchParams.get('return_uri') !== OPERATOR_STUDIO_ORIGIN + '/login' ||
          [...url.searchParams].length !== 4
        )
          throw new Error();
        prune();
        if (challenges.size >= 128 || existsSync(join(stateDirectory, hash(nonce) + '.nonce')))
          throw new Error();
        const id = randomUUID();
        const pollToken = randomBytes(32).toString('base64url');
        challenges.set(id, {
          nonce,
          purpose,
          tokenHash: hash(pollToken),
          expires: now() + 120_000,
          assertion: null,
        });
        event(requestId, 'OPERATOR_APPROVAL_REQUIRED');
        if (req.headers.accept === 'application/json')
          reply(res, 200, {
            id,
            pollToken,
            purpose,
            expiresInSeconds: 120,
            operatorApprovalRequired: true,
          });
        else
          reply(
            res,
            200,
            `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>后台操作身份确认</title><main data-id="${id}" data-token="${pollToken}" data-purpose="${purpose}" data-return-uri="${OPERATOR_STUDIO_ORIGIN}/login"><h1>确认本次后台登录</h1><p>请使用服务器 SSH 身份执行以下受控命令，确认当前请求。</p><pre>sudo /usr/local/sbin/answer-mystery-studio-gateway approve-${purpose} ${id}</pre><p id="state">等待已认证的服务器操作者确认；此页面本身不授予身份。</p></main><script src="/operator-login.js"></script></html>`,
            'text/html; charset=utf-8',
          );
        return;
      }
      if (
        req.method === 'POST' &&
        url.pathname === '/poll' &&
        !url.search &&
        req.headers.origin === origin
      ) {
        const input = await body(req);
        const entry = challenges.get(input.id);
        if (
          Object.keys(input).sort().join(',') !== 'id,token' ||
          !entry ||
          entry.expires <= now() ||
          typeof input.token !== 'string' ||
          hash(input.token) !== entry.tokenHash
        )
          throw new Error();
        if (!entry.assertion) {
          reply(res, 200, { pending: true });
          return;
        }
        challenges.delete(input.id);
        event(requestId, 'ASSERTION_DELIVERED');
        reply(res, 200, { assertion: entry.assertion });
        return;
      }
      throw new Error();
    } catch {
      event(requestId, 'REJECTED');
      reply(res, 401, { ok: false, code: 'OPERATOR_AUTH_REQUIRED' });
    }
  });
  publicServer.requestTimeout = 10_000;
  publicServer.headersTimeout = 10_000;
  const operatorServer = createServer(async (req, res) => {
    const requestId = randomUUID();
    try {
      if (req.method !== 'POST') throw new Error();
      const input = await body(req);
      if (req.url === '/seal-bootstrap' && Object.keys(input).length === 0) {
        if (!existsSync(seal))
          writeFileSync(seal, 'PERMANENTLY_DISABLED\n', { mode: 0o600, flag: 'wx' });
        event(requestId, 'BOOTSTRAP_SEALED', 'owner-primary');
        reply(res, 200, { sealed: true });
        return;
      }
      const entry = challenges.get(input.id);
      const subject = input.subject ?? 'owner-primary';
      if (
        req.url !== '/approve' ||
        Object.keys(input).some((key) => !['id', 'purpose', 'subject'].includes(key)) ||
        !entry ||
        entry.expires <= now() ||
        entry.assertion ||
        input.purpose !== entry.purpose ||
        !subjectValid(subject)
      )
        throw new Error();
      if (
        entry.purpose === 'bootstrap' &&
        (subject !== 'owner-primary' || !bootstrapEnabled() || existsSync(seal))
      )
        throw new Error();
      const seconds = Math.floor(now() / 1000);
      const header = Buffer.from(
        JSON.stringify({ alg: 'EdDSA', typ: `studio-${entry.purpose}+jwt`, kid: keyId }),
      ).toString('base64url');
      const payload = Buffer.from(
        JSON.stringify({
          iss: OPERATOR_ISSUER,
          aud: OPERATOR_STUDIO_ORIGIN,
          sub: subject,
          nonce: entry.nonce,
          jti: randomUUID(),
          iat: seconds,
          exp: seconds + 120,
        }),
      ).toString('base64url');
      writeFileSync(join(stateDirectory, hash(entry.nonce) + '.nonce'), String(now() + 300_000), {
        flag: 'wx',
        mode: 0o600,
      });
      entry.assertion = `${header}.${payload}.${sign(null, Buffer.from(`${header}.${payload}`), privateKey).toString('base64url')}`;
      event(requestId, 'OPERATOR_APPROVED', subject);
      reply(res, 200, { approved: true, subject, purpose: entry.purpose, requestId });
    } catch {
      event(requestId, 'REJECTED');
      reply(res, 401, { ok: false, code: 'OPERATOR_AUTH_REQUIRED' });
    }
  });
  operatorServer.requestTimeout = 10_000;
  return { publicServer, operatorServer, keyId, keyFingerprint };
}

export async function operatorCommand(socketPath, path, value) {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        socketPath,
        path,
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        timeout: 5000,
      },
      (response) => {
        const chunks = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () =>
          response.statusCode === 200
            ? resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
            : reject(new Error('OPERATOR_APPROVAL_REJECTED')),
        );
      },
    );
    req.on('error', () => reject(new Error('OPERATOR_SOCKET_UNAVAILABLE')));
    req.on('timeout', () => req.destroy());
    req.end(JSON.stringify(value));
  });
}

async function main() {
  if (process.platform !== 'linux') throw new Error('LINUX_OPERATOR_GATEWAY_REQUIRED');
  const operation = process.argv[2];
  const config = JSON.parse(
    readFileSync('/etc/answer-mystery/studio-gateway/gateway.json', 'utf8'),
  );
  if (operation !== 'serve') {
    if (process.getuid() !== 0) throw new Error('ROOT_SSH_OPERATOR_REQUIRED');
    if (operation === 'seal-bootstrap')
      process.stdout.write(
        JSON.stringify(await operatorCommand(config.socketPath, '/seal-bootstrap', {})) + '\n',
      );
    else if (
      ['approve-login', 'approve-bootstrap'].includes(operation) &&
      /^[a-f0-9-]{36}$/.test(process.argv[3] ?? '') &&
      process.argv.length <= 5
    ) {
      process.stdout.write(
        JSON.stringify(
          await operatorCommand(config.socketPath, '/approve', {
            id: process.argv[3],
            purpose: operation.slice(8),
            subject: process.argv[4] ?? 'owner-primary',
          }),
        ) + '\n',
      );
    } else throw new Error('INVALID_OPERATOR_COMMAND');
    return;
  }
  if (process.getuid() === 0) throw new Error('NONROOT_GATEWAY_SERVICE_REQUIRED');
  const keyFile = lstatSync(config.privateKeyPath);
  if (
    !keyFile.isFile() ||
    (keyFile.mode & 0o777) !== 0o600 ||
    keyFile.uid !== process.getuid() ||
    !config.privateKeyPath.startsWith('/etc/answer-mystery/studio-gateway/')
  )
    throw new Error('PROTECTED_GATEWAY_PRIVATE_KEY_REQUIRED');
  if (
    config.socketPath !== '/run/answer-mystery-studio-gateway/operator.sock' ||
    config.stateDirectory !== '/var/lib/answer-mystery-studio-gateway'
  )
    throw new Error('INVALID_OPERATOR_SERVICE_PATHS');
  const gateway = createOperatorGateway({
    privateKey: createPrivateKey(readFileSync(config.privateKeyPath)),
    stateDirectory: config.stateDirectory,
    bootstrapEnabled: () => existsSync('/etc/answer-mystery/studio-gateway/bootstrap.enabled'),
  });
  await new Promise((resolve, reject) => {
    gateway.operatorServer.once('error', reject);
    gateway.operatorServer.listen(config.socketPath, resolve);
  });
  chmodSync(config.socketPath, 0o600);
  await new Promise((resolve, reject) => {
    gateway.publicServer.once('error', reject);
    gateway.publicServer.listen(3002, '127.0.0.1', resolve);
  });
  for (const signal of ['SIGTERM', 'SIGINT'])
    process.on(signal, () => {
      gateway.publicServer.close();
      gateway.operatorServer.close();
    });
  process.stdout.write(
    JSON.stringify({
      event: 'studio_operator_gateway',
      requestId: randomUUID(),
      result: 'READY',
      timestamp: new Date().toISOString(),
      bind: '127.0.0.1:3002',
      keyId: gateway.keyId,
      publicKeyFingerprint: gateway.keyFingerprint,
    }) + '\n',
  );
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url)
  main().catch(() => {
    process.stderr.write(
      JSON.stringify({
        event: 'studio_operator_gateway',
        requestId: randomUUID(),
        result: 'REJECTED',
        timestamp: new Date().toISOString(),
      }) + '\n',
    );
    process.exitCode = 2;
  });
