import { generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createOperatorGateway,
  operatorCommand,
} from '../scripts/gate-14b/studio-operator-gateway.mjs';
import {
  OPERATOR_ISSUER,
  OPERATOR_STUDIO_ORIGIN,
  operatorLoopbackAccess,
} from '../scripts/gate-14b/studio-operator-access.mjs';
import { productionRuntimeContract } from '../scripts/gate-14b/production-runtime-contract.mjs';
import { readStudioServerConfig } from '../apps/studio/app/_server/config';
import { verifyStudioIdentity } from '../packages/application/src/studio-identity';

const keys = generateKeyPairSync('ed25519');
const values = {
  NODE_ENV: 'production',
  ANSWER_MYSTERY_ENV: 'PRODUCTION',
  HOSTNAME: '127.0.0.1',
  PORT: '3001',
  STUDIO_OPERATOR_ACCESS: 'SSH_LOOPBACK',
  DATABASE_URL:
    'postgres://answer_mystery_app:unit-generated-credential@127.0.0.1:5432/answer_mystery?sslmode=disable',
  ANSWER_MYSTERY_DATABASE_HOSTING: 'SELF_HOSTED_SAME_HOST',
  ANSWER_MYSTERY_STUDIO_ORIGIN: OPERATOR_STUDIO_ORIGIN,
  ANSWER_MYSTERY_APP_ORIGIN: 'https://answer.cn',
  ANSWER_MYSTERY_STUDIO_MOCK_ADMIN: 'false',
  ANSWER_MYSTERY_STUDIO_IDENTITY_PROVIDER: 'signed_gateway',
  STUDIO_IDENTITY_ISSUER: OPERATOR_ISSUER,
  STUDIO_IDENTITY_AUDIENCE: OPERATOR_STUDIO_ORIGIN,
  STUDIO_IDENTITY_LOGIN_URL: 'http://127.0.0.1:3002/login',
  STUDIO_IDENTITY_KEY_ID: 'ed25519-unit',
  STUDIO_IDENTITY_PUBLIC_KEY: keys.publicKey.export({ type: 'spki', format: 'pem' }).toString(),
  PAYMENT_PROVIDER: 'disabled',
  LOG_LEVEL: 'info',
  ANSWER_MYSTERY_TRUST_PROXY: '1',
  ANSWER_MYSTERY_REVIEW_APIS_ENABLED: 'false',
  ANSWER_MYSTERY_TEST_CREDENTIALS_ENABLED: 'false',
};
describe('explicit production SSH operator access', () => {
  it('admits only the exact Studio contract without weakening ordinary production', () => {
    expect(readStudioServerConfig(values).identity?.issuer).toBe(OPERATOR_ISSUER);
    expect(readStudioServerConfig(values).ownerBootstrapEnabled).toBe(false);
    expect(productionRuntimeContract('studio', '0018', values).port).toBe(3001);
    expect(() => productionRuntimeContract('studio', '0017', values)).toThrow();
    expect(() => productionRuntimeContract('client', '0018', values)).toThrow();
    expect(() =>
      readStudioServerConfig({ ...values, STUDIO_OPERATOR_ACCESS: undefined }),
    ).toThrow();
  });
  it.each([
    { HOSTNAME: '0.0.0.0' },
    { PORT: '3003' },
    { NODE_ENV: 'test' },
    { STUDIO_OPERATOR_ACCESS: 'true' },
    { ANSWER_MYSTERY_STUDIO_ORIGIN: 'http://localhost:3001' },
    { STUDIO_IDENTITY_ISSUER: 'urn:untrusted' },
    { STUDIO_IDENTITY_AUDIENCE: 'http://127.0.0.1:3002' },
    { STUDIO_IDENTITY_LOGIN_URL: 'http://127.0.0.1:3002/login?approval=true' },
    { ANSWER_MYSTERY_STUDIO_MOCK_ADMIN: 'true' },
  ])('rejects broadened SSH contract %j', (change) => {
    expect(() => operatorLoopbackAccess({ ...values, ...change })).toThrow();
  });
});

describe.sequential('first-party gateway HTTP and restricted operator channel', () => {
  let directory: string;
  let socket: string;
  let gateway: ReturnType<typeof createOperatorGateway>;
  let port: number;
  let bootstrapEnabled: boolean;
  let events: Record<string, unknown>[];
  async function http(path: string, input?: unknown, origin = `http://127.0.0.1:${port}`) {
    return new Promise<{ status: number; body: Record<string, unknown> }>((resolve, reject) => {
      const req = request(
        {
          host: '127.0.0.1',
          port,
          path,
          method: input === undefined ? 'GET' : 'POST',
          headers: { accept: 'application/json', 'content-type': 'application/json', origin },
        },
        (response) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk) => chunks.push(chunk));
          response.on('end', () =>
            resolve({
              status: response.statusCode!,
              body: JSON.parse(Buffer.concat(chunks).toString()),
            }),
          );
        },
      );
      req.on('error', reject);
      req.end(input === undefined ? undefined : JSON.stringify(input));
    });
  }
  async function challenge(purpose = 'login', nonce = randomBytes(32).toString('base64url')) {
    const query = new URLSearchParams({
      nonce,
      purpose,
      audience: OPERATOR_STUDIO_ORIGIN,
      return_uri: OPERATOR_STUDIO_ORIGIN + '/login',
    });
    const response = await http('/login?' + query);
    expect(response.status).toBe(200);
    return { ...response.body, nonce } as { id: string; pollToken: string; nonce: string };
  }
  beforeEach(async () => {
    directory = mkdtempSync(join(tmpdir(), 'studio-operator-gateway-'));
    socket =
      process.platform === 'win32'
        ? '\\\\.\\pipe\\studio-operator-' + randomUUID()
        : join(directory, 'operator.sock');
    bootstrapEnabled = false;
    events = [];
    gateway = createOperatorGateway({
      privateKey: keys.privateKey,
      stateDirectory: directory,
      bootstrapEnabled: () => bootstrapEnabled,
      log: (event) => events.push(event),
    });
    await new Promise<void>((resolve) => gateway.publicServer.listen(0, '127.0.0.1', resolve));
    await new Promise<void>((resolve) => gateway.operatorServer.listen(socket, resolve));
    port = (gateway.publicServer.address() as { port: number }).port;
  });
  afterEach(async () => {
    gateway.publicServer.closeAllConnections();
    gateway.operatorServer.closeAllConnections();
    await Promise.all([
      new Promise<void>((resolve) => gateway.publicServer.close(() => resolve())),
      new Promise<void>((resolve) => gateway.operatorServer.close(() => resolve())),
    ]);
    rmSync(directory, { recursive: true, force: true });
  });
  it('cannot sign anonymously; root-channel approval signs and delivers only once', async () => {
    const c = await challenge();
    expect((await http('/approve', { id: c.id, purpose: 'login' })).status).toBe(401);
    expect((await http('/poll', { id: c.id, token: c.pollToken })).body).toEqual({ pending: true });
    await operatorCommand(socket, '/approve', { id: c.id, purpose: 'login' });
    expect(
      (await http('/poll', { id: c.id, token: c.pollToken }, 'http://attacker.local')).status,
    ).toBe(401);
    const delivered = await http('/poll', { id: c.id, token: c.pollToken });
    const assertion = String(delivered.body.assertion);
    const claims = verifyStudioIdentity(
      assertion,
      c.nonce,
      {
        issuer: OPERATOR_ISSUER,
        audience: OPERATOR_STUDIO_ORIGIN,
        keyId: gateway.keyId,
        publicKey: values.STUDIO_IDENTITY_PUBLIC_KEY,
        bootstrapSubject: 'owner-primary',
      },
      new Date(),
    );
    expect(claims.sub).toBe('owner-primary');
    expect(claims.exp - claims.iat).toBe(120);
    expect((await http('/poll', { id: c.id, token: c.pollToken })).status).toBe(401);
    await expect(
      operatorCommand(socket, '/approve', { id: c.id, purpose: 'login' }),
    ).rejects.toThrow();
    const logged = JSON.stringify(events);
    for (const secret of [
      c.nonce,
      c.pollToken,
      assertion,
      keys.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    ])
      expect(logged).not.toContain(secret);
    expect(events.every((event) => event.requestId && event.result && event.timestamp)).toBe(true);
  });
  it('requires a separately enabled bootstrap purpose and permanently seals the gateway', async () => {
    const c = await challenge('bootstrap');
    await expect(
      operatorCommand(socket, '/approve', { id: c.id, purpose: 'bootstrap' }),
    ).rejects.toThrow();
    bootstrapEnabled = true;
    await expect(
      operatorCommand(socket, '/approve', { id: c.id, purpose: 'login' }),
    ).rejects.toThrow();
    await expect(
      operatorCommand(socket, '/approve', {
        id: c.id,
        purpose: 'bootstrap',
        subject: 'another-owner',
      }),
    ).rejects.toThrow();
    await operatorCommand(socket, '/approve', { id: c.id, purpose: 'bootstrap' });
    await operatorCommand(socket, '/seal-bootstrap', {});
    const other = await challenge('bootstrap');
    await expect(
      operatorCommand(socket, '/approve', { id: other.id, purpose: 'bootstrap' }),
    ).rejects.toThrow();
    expect((await http('/health')).body.bootstrapSealed).toBe(true);
  });
  it('retains used nonce protection after a new gateway instance and rejects wrong audience', async () => {
    const c = await challenge();
    await operatorCommand(socket, '/approve', { id: c.id, purpose: 'login' });
    expect(
      (
        await http(
          '/login?' +
            new URLSearchParams({
              nonce: c.nonce,
              purpose: 'login',
              audience: OPERATOR_STUDIO_ORIGIN,
              return_uri: OPERATOR_STUDIO_ORIGIN + '/login',
            }),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await http(
          '/login?' +
            new URLSearchParams({
              nonce: randomBytes(32).toString('base64url'),
              purpose: 'login',
              audience: 'http://attacker.local',
              return_uri: OPERATOR_STUDIO_ORIGIN + '/login',
            }),
        )
      ).status,
    ).toBe(401);
    const restarted = createOperatorGateway({
      privateKey: keys.privateKey,
      stateDirectory: directory,
      log: () => {},
    });
    expect(restarted.keyId).toBe(gateway.keyId);
    const originalPort = port;
    await new Promise<void>((resolve) => restarted.publicServer.listen(0, '127.0.0.1', resolve));
    port = (restarted.publicServer.address() as { port: number }).port;
    expect(
      (
        await http(
          '/login?' +
            new URLSearchParams({
              nonce: c.nonce,
              purpose: 'login',
              audience: OPERATOR_STUDIO_ORIGIN,
              return_uri: OPERATOR_STUDIO_ORIGIN + '/login',
            }),
        )
      ).status,
    ).toBe(401);
    restarted.publicServer.closeAllConnections();
    await new Promise<void>((resolve) => restarted.publicServer.close(() => resolve()));
    port = originalPort;
  });
});
