import { createHash } from 'node:crypto';
import { closeSync, lstatSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readStudioServerConfig } from '../../apps/studio/app/_server/config';
import {
  executeF3,
  F3Stop,
  type F3Action,
  type F3Approval,
  type F3Execution,
} from './f3-publication';

const allowed = [
  'kind',
  'action',
  'input-root',
  'frozen',
  'approval',
  'token-file',
  'confirm',
  'receipt',
];
function argumentsFrom(values: string[]) {
  const result: Record<string, string> = {};
  for (let index = 0; index < values.length; index += 2) {
    const key = values[index]?.slice(2);
    if (
      !values[index]?.startsWith('--') ||
      !allowed.includes(key) ||
      Object.hasOwn(result, key) ||
      !values[index + 1]
    )
      throw new F3Stop('STOP_ARGUMENTS');
    result[key] = values[index + 1];
  }
  if (allowed.filter((key) => key !== 'confirm').some((key) => !result[key]))
    throw new F3Stop('STOP_ARGUMENTS');
  return result;
}
function privateFile(path: string, production: boolean) {
  const stat = lstatSync(path);
  if (
    !stat.isFile() ||
    stat.isSymbolicLink() ||
    stat.size > 32 * 1024 ||
    (production && (stat.uid !== 0 || (stat.mode & 0o777) !== 0o600))
  )
    throw new F3Stop('STOP_PRIVATE_FILE');
  return readFileSync(path, 'utf8');
}
function safeCode(error: unknown) {
  if (error instanceof F3Stop) return error.code;
  const code = (error as { code?: unknown })?.code;
  return typeof code === 'string' && /^[A-Z0-9_]{2,64}$/.test(code) ? code : 'F3_EXECUTION_STOP';
}
async function main() {
  let receipt: number | undefined;
  let execution: F3Execution | undefined;
  try {
    const args = argumentsFrom(process.argv.slice(2));
    if (
      !['PRODUCTION', 'DISPOSABLE'].includes(args.kind) ||
      !['precheck', 'prepare', 'verify', 'activate', 'offline', 'status'].includes(args.action)
    )
      throw new F3Stop('STOP_ARGUMENTS');
    const production = args.kind === 'PRODUCTION';
    // Reserve an exclusive, private receipt before doing work. Never overwrite old evidence.
    receipt = openSync(args.receipt, 'wx', 0o600);
    const approval = JSON.parse(privateFile(args.approval, production)) as F3Approval;
    if (
      createHash('sha256').update(readFileSync(process.argv[1])).digest('hex') !==
      approval.candidateCliSha256
    )
      throw new F3Stop('STOP_CANDIDATE_ARTIFACT_DRIFT');
    const token = privateFile(args['token-file'], production).trim();
    let machineIdSha256 = 'DISPOSABLE-LOCAL-55441';
    let instanceId = 'DISPOSABLE-LOCAL-55441';
    const config = production ? readStudioServerConfig() : null;
    if (production) {
      if (process.platform !== 'linux') throw new F3Stop('STOP_PRODUCTION_IDENTITY_MISMATCH');
      machineIdSha256 = createHash('sha256').update(readFileSync('/etc/machine-id')).digest('hex');
      const response = await fetch('http://metadata.tencentyun.com/latest/meta-data/instance-id', {
        redirect: 'error',
        signal: AbortSignal.timeout(3000),
      });
      if (!response.ok) throw new F3Stop('STOP_PRODUCTION_IDENTITY_MISMATCH');
      instanceId = (await response.text()).trim();
    }
    execution = {
      kind: args.kind as F3Execution['kind'],
      databaseUrl: config?.databaseUrl ?? process.env.DATABASE_URL ?? '',
      environment: process.env.ANSWER_MYSTERY_ENV ?? '',
      inputRoot: args['input-root'],
      frozenPath: args.frozen,
      token,
      identity: config?.identity ? { ...config.identity, audience: config.appOrigin } : null,
      approval,
      confirmation: args.confirm ?? '',
      machineIdSha256,
      instanceId,
    };
    const result = await executeF3(execution, args.action as F3Action);
    const output = {
      at: new Date().toISOString(),
      kind: execution.kind,
      target: approval.target,
      result,
    };
    writeFileSync(receipt, JSON.stringify(output, null, 2) + '\n');
    process.stdout.write(
      JSON.stringify({
        status: result.status,
        kind: execution.kind,
        action: args.action,
        receipt: args.receipt,
      }) + '\n',
    );
  } catch (error) {
    // A lost COMMIT acknowledgement is not proof of rollback. Inspect on a new connection.
    let observed: unknown = { status: 'UNKNOWN_KEEP_INGRESS_CLOSED' };
    if (execution) {
      try {
        observed = await executeF3({ ...execution, confirmation: '' }, 'status');
      } catch {
        /* remain unknown */
      }
    }
    const output = {
      at: new Date().toISOString(),
      status: 'STOP',
      code: safeCode(error),
      observed,
      rawErrorLogged: false,
    };
    if (receipt !== undefined) writeFileSync(receipt, JSON.stringify(output, null, 2) + '\n');
    process.stdout.write(JSON.stringify(output) + '\n');
    process.exitCode = 2;
  } finally {
    if (receipt !== undefined) closeSync(receipt);
  }
}
// The same built module supplies the isolated failure-injection harness.
export { executeF3 };
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) await main();
