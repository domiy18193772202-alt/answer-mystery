import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
const path = '.env.gate14b.local';
let local;
try {
  local = JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, ''));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const container =
  local?.containerName ??
  (local ? 'answer-mystery-gate14b-phase1a' : 'answer-mystery-gate14b-phase1c');
if (!/^answer-mystery-gate14b-phase1[ac]$/.test(container))
  throw Error('Unknown review container boundary');
if (local) {
  const u = new URL(local.databaseUrl);
  if (
    local.environment !== 'DISPOSABLE_LOCAL_TEST_ONLY' ||
    u.hostname !== '127.0.0.1' ||
    u.pathname !== '/answer_mystery_gate14b_test'
  )
    throw Error('Dedicated loopback disposable review database only');
}
const docker = (args) =>
  execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
let metadata;
try {
  metadata = JSON.parse(docker(['inspect', container]))[0];
} catch {
  if (local)
    throw Error('Recorded review container is unavailable; no replacement database was created.');
  const password = randomBytes(32).toString('hex');
  docker([
    'create',
    '--name',
    container,
    '--label',
    'answer-mystery.environment=DISPOSABLE_LOCAL_TEST_ONLY',
    '--publish',
    '127.0.0.1::5432',
    '--env',
    'POSTGRES_USER=gate14b_review',
    '--env',
    'POSTGRES_PASSWORD=' + password,
    '--env',
    'POSTGRES_DB=answer_mystery_gate14b_test',
    'postgres:16-alpine',
  ]);
  metadata = JSON.parse(docker(['inspect', container]))[0];
}
const bindings = metadata.HostConfig.PortBindings?.['5432/tcp'];
if (
  !/^postgres:16(?:-|$)/.test(metadata.Config.Image) ||
  !bindings?.length ||
  bindings.some((p) => p.HostIp !== '127.0.0.1')
)
  throw Error('PostgreSQL 16 review container must bind exclusively to 127.0.0.1');
const settings = new Map(
  metadata.Config.Env.map((s) => [s.slice(0, s.indexOf('=')), s.slice(s.indexOf('=') + 1)]),
);
if (settings.get('POSTGRES_DB') !== 'answer_mystery_gate14b_test')
  throw Error('Unexpected container database boundary');
if (!metadata.State.Running) docker(['start', container]);
metadata = JSON.parse(docker(['inspect', container]))[0];
const ports = metadata.NetworkSettings.Ports?.['5432/tcp'];
if (!ports?.length || ports.some((p) => p.HostIp !== '127.0.0.1'))
  throw Error('Review PostgreSQL runtime binding is not loopback');
const url = new URL('postgres://127.0.0.1:' + ports[0].HostPort + '/answer_mystery_gate14b_test');
url.username = settings.get('POSTGRES_USER');
url.password = settings.get('POSTGRES_PASSWORD');
await writeFile(
  path,
  JSON.stringify(
    {
      environment: 'DISPOSABLE_LOCAL_TEST_ONLY',
      containerName: container,
      databaseUrl: url.toString(),
    },
    null,
    2,
  ) + '\n',
);
let ready = false;
for (let i = 0; i < 30; i++) {
  try {
    docker([
      'exec',
      container,
      'pg_isready',
      '-U',
      url.username,
      '-d',
      'answer_mystery_gate14b_test',
    ]);
    ready = true;
    break;
  } catch {
    await new Promise((r) => setTimeout(r, 500));
  }
}
if (!ready) throw Error('Review PostgreSQL readiness timed out');
console.log(
  JSON.stringify({
    databaseReady: true,
    container,
    bindAddress: '127.0.0.1',
    databasePort: Number(ports[0].HostPort),
    environment: 'DISPOSABLE_LOCAL_TEST_ONLY',
  }),
);
