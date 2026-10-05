import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const toolingRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const contractPath = path.join(toolingRoot, 'scripts/gate-14b/packaging-source-contract.json');
export const LOCKED_GIT_BASES = Object.freeze({
  schema17: 'f70c364b2d85ae12f360a1b92488e3829a85cf27',
  schema18: '6c2447bd1c70134dd101e8009c896a7e4810f598',
});
const overlayPaths = [
  'apps/client/app/_server/config.ts',
  'apps/client/next-env.d.ts',
  'apps/studio/app/_server/config.ts',
  'apps/studio/app/_server/http.ts',
  'apps/studio/app/api/studio/identity/route.ts',
  'apps/studio/app/api/studio/session/route.ts',
  'apps/studio/next-env.d.ts',
  'apps/studio/next.config.ts',
  'packages/database/historical-migration-provenance.json',
  'packages/database/scripts/migrate-production.mjs',
  'packages/database/scripts/migration-preflight.d.mts',
  'packages/database/scripts/migration-preflight.mjs',
  'packages/database/scripts/migration-support.d.mts',
  'packages/database/scripts/migration-support.mjs',
  'packages/database/scripts/target-migration.d.mts',
  'packages/database/scripts/target-migration.mjs',
  'scripts/gate-14b/answer-mystery-studio-gateway.service.template',
  'scripts/gate-14b/answer-mystery-studio.service.template',
  'scripts/gate-14b/production-runtime-contract.d.mts',
  'scripts/gate-14b/production-runtime-contract.mjs',
  'scripts/gate-14b/recovery-database-port-contract.d.mts',
  'scripts/gate-14b/recovery-database-port-contract.mjs',
  'scripts/gate-14b/start-production-runtime.mjs',
  'scripts/gate-14b/studio-operator-access.d.mts',
  'scripts/gate-14b/studio-operator-access.mjs',
  'scripts/gate-14b/studio-operator-gateway.d.mts',
  'scripts/gate-14b/studio-operator-gateway.mjs',
];
const requiredPaths = [
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'apps/client/app/api/health/ready/route.ts',
  'apps/client/app/_server/runtime.ts',
  'apps/client/next.config.ts',
  'apps/studio/app/_server/runtime.ts',
  'apps/studio/app/[...studioPath]/page.tsx',
  'apps/studio/app/api/studio/session/route.ts',
  'apps/client/app/_server/config.ts',
  'apps/studio/app/_server/config.ts',
  'packages/application/src/index.ts',
  'packages/database/schema-version.json',
  'packages/database/drizzle/meta/_journal.json',
  'packages/database/scripts/migration-status-production.mjs',
  'scripts/gate-13/release-support.mjs',
  ...overlayPaths,
];
const schema18RequiredPaths = [
  'apps/client/app/[...slug]/page.tsx',
  'apps/client/app/_lib/use-published-guest-attempt.ts',
  'apps/client/app/_server/public-entry.ts',
  'apps/client/app/api/attempt/current/route.ts',
  'apps/client/app/api/public/catalog/route.ts',
  'apps/client/app/api/public/tests/[slug]/route.ts',
  'apps/client/app/closed-launch.tsx',
  'apps/client/app/page.tsx',
  'apps/studio/app/api/studio/health/route.ts',
  'apps/studio/app/api/studio/identity/route.ts',
  'packages/application/src/published-content-service.ts',
  'packages/application/src/studio-auth-service.ts',
  'packages/application/src/studio-identity.ts',
  'packages/application/src/studio-admin-governance-service.ts',
  'packages/database/src/postgres/studio-repositories.ts',
  'packages/domain/src/studio-authoring/contracts.ts',
  'packages/domain/src/studio-authoring/repositories.ts',
  'packages/domain/src/studio-authoring/rbac.ts',
];
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const identity = (value) => hash(JSON.stringify(value));
const record = ({ path, bytes, sha256 }) => ({ path, bytes, sha256 });
const fail = (reason) => {
  throw new Error(reason);
};
function targetFor(schema) {
  if (!Object.hasOwn(LOCKED_GIT_BASES, schema)) fail('UNKNOWN_PACKAGING_SCHEMA');
}
function safeSourcePath(name) {
  return (
    typeof name === 'string' &&
    ![...name].some((character) => character < ' ' || character === '\\' || character === ':') &&
    !/[?*]/.test(name) &&
    !name.startsWith('/') &&
    !name
      .split('/')
      .some((part) =>
        ['', '..', '.', 'review', 'evidence', 'node_modules', '.next', 'dist', '.git'].includes(
          part,
        ),
      ) &&
    !name.split('/').some((part) => part.startsWith('.env'))
  );
}
function checkRecords(files) {
  if (!Array.isArray(files) || !files.length) fail('EMPTY_SOURCE_MANIFEST');
  const names = files.map((file) => file.path);
  if (
    !isDeepStrictEqual(names, [...new Set(names)].sort()) ||
    files.some(
      (file) =>
        !safeSourcePath(file.path) ||
        !Number.isSafeInteger(file.bytes) ||
        file.bytes < 0 ||
        !/^[a-f0-9]{64}$/.test(file.sha256),
    )
  )
    fail('INVALID_SOURCE_MANIFEST');
}
function sourceFilesFor(contract, schema) {
  const merged = new Map(
    contract.targets[schema].baseFiles.map((file) => [file.path, record(file)]),
  );
  for (const file of contract.overlays) merged.set(file.path, record(file));
  return [...merged.values()].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

export function loadSourceContract(filename = contractPath) {
  const contract = JSON.parse(readFileSync(filename, 'utf8'));
  if (
    contract.packagingContractVersion !== 1 ||
    contract.identity !== 'GATE14B_PHASE2B_R1A_DUAL_SCHEMA_V1' ||
    !isDeepStrictEqual(Object.keys(contract.targets).sort(), Object.keys(LOCKED_GIT_BASES).sort())
  )
    fail('INVALID_PACKAGING_CONTRACT');
  checkRecords(contract.overlays);
  if (
    !isDeepStrictEqual(
      contract.overlays.map((file) => file.path),
      overlayPaths,
    )
  )
    fail('MISSING_OR_UNDECLARED_OVERLAY');
  for (const file of contract.overlays) {
    if (
      typeof file.content !== 'string' ||
      Buffer.byteLength(file.content) !== file.bytes ||
      hash(file.content) !== file.sha256
    )
      fail('OVERLAY_PAYLOAD_HASH_MISMATCH');
  }
  if (identity(contract.overlays.map(record)) !== contract.overlayContractIdentity)
    fail('OVERLAY_IDENTITY_MISMATCH');
  for (const schema of Object.keys(LOCKED_GIT_BASES)) {
    const target = contract.targets[schema];
    if (
      target.gitBase !== LOCKED_GIT_BASES[schema] ||
      target.builderSchema !== (schema === 'schema17' ? '0017' : '0018')
    )
      fail('WRONG_GIT_BASE');
    checkRecords(target.baseFiles);
    if (
      target.baseFiles.some(
        (file) => !/^[a-f0-9]{40}$/.test(file.gitBlob) || !['100644', '100755'].includes(file.mode),
      ) ||
      identity(target.baseFiles) !== target.baseManifestIdentity
    )
      fail('BASE_MANIFEST_IDENTITY_MISMATCH');
    const files = sourceFilesFor(contract, schema);
    const required = [...requiredPaths, ...(schema === 'schema18' ? schema18RequiredPaths : [])];
    const missing = required.find((name) => !files.some((file) => file.path === name));
    if (missing) fail('MISSING_REQUIRED_RUNTIME_SOURCE:' + missing);
    if (
      files.length !== target.sourceFileCount ||
      identity(files) !== target.sourceManifestIdentity ||
      hash(files.map((file) => `${file.sha256}  ${file.path}\n`).join('')) !==
        target.sourceSnapshotSha256
    )
      fail('FIXED_SOURCE_MANIFEST_MISMATCH');
  }
  return contract;
}
function provenanceFor(contract, schema) {
  const target = contract.targets[schema];
  const files = sourceFilesFor(contract, schema);
  return {
    schemaVersion: 1,
    sourceKind: 'VERSIONED_PACKAGING_SOURCE',
    packagingContractVersion: contract.packagingContractVersion,
    packagingContractIdentity: contract.identity,
    packagingContractSha256: hash(readFileSync(contractPath)),
    schemaTarget: schema,
    builderSchema: target.builderSchema,
    baselineCommit: target.gitBase,
    baseManifestIdentity: target.baseManifestIdentity,
    overlayContractIdentity: contract.overlayContractIdentity,
    packagingOverlays: contract.overlays.map((file) => ({
      ...record(file),
      lockedGitBlobSha256: target.baseFiles.find((base) => base.path === file.path)?.sha256 ?? null,
      source: 'EMBEDDED_VERSIONED_CONTRACT_PAYLOAD',
    })),
    sourceManifestIdentity: target.sourceManifestIdentity,
    sourceFileCount: files.length,
    sourceSnapshotSha256: target.sourceSnapshotSha256,
    sourceFiles: files,
    packageLockSha256: files.find((file) => file.path === 'pnpm-lock.yaml').sha256,
    builderRelevantProvenance: {
      platform: 'linux',
      architecture: 'x64',
      nodeVersion: 'v24.21.0',
      pnpmVersion: '11.19.0',
      tooling: [
        'scripts/gate-14b/prepare-packaging-source.mjs',
        'scripts/gate-14b/build-linux-runtime-release.mjs',
        'scripts/gate-13/release-support.mjs',
      ].map((name) => ({ path: name, sha256: hash(readFileSync(path.join(toolingRoot, name))) })),
    },
    unapprovedOverlayCount: 0,
    productionSecretValuesRead: false,
  };
}
function sourceManifest(provenance) {
  return {
    schemaVersion: 1,
    schemaTarget: provenance.schemaTarget,
    sourceManifestIdentity: provenance.sourceManifestIdentity,
    files: provenance.sourceFiles,
  };
}
function git(repository, args, input) {
  const result = spawnSync('git', ['--no-optional-locks', '-C', repository, ...args], {
    input,
    maxBuffer: 256 * 1024 * 1024,
    windowsHide: true,
  });
  if (result.error || result.status !== 0) fail('LOCKED_GIT_OBJECT_UNAVAILABLE');
  return result.stdout;
}
function readBaseObjects(repository, target) {
  if (
    git(repository, ['rev-parse', '--verify', `${target.gitBase}^{commit}`])
      .toString()
      .trim() !== target.gitBase
  )
    fail('WRONG_GIT_BASE');
  const tree = new Map(
    git(repository, ['ls-tree', '-r', '-z', target.gitBase])
      .toString('utf8')
      .split('\0')
      .filter(Boolean)
      .map((line) => {
        const [meta, name] = line.split('\t');
        return [name, meta];
      }),
  );
  for (const file of target.baseFiles)
    if (tree.get(file.path) !== `${file.mode} blob ${file.gitBlob}`)
      fail('LOCKED_GIT_BASE_MANIFEST_MISMATCH');
  const ids = [...new Set(target.baseFiles.map((file) => file.gitBlob))];
  const output = git(repository, ['cat-file', '--batch'], ids.join('\n') + '\n');
  const blobs = new Map();
  let offset = 0;
  for (const id of ids) {
    const end = output.indexOf(10, offset);
    const [oid, type, size] = output.subarray(offset, end).toString().split(' ');
    const length = Number(size);
    if (
      end < offset ||
      oid !== id ||
      type !== 'blob' ||
      !Number.isSafeInteger(length) ||
      length < 0
    )
      fail('INVALID_GIT_BLOB');
    const bytes = output.subarray(end + 1, end + 1 + length);
    if (bytes.length !== length || output[end + 1 + length] !== 10) fail('INVALID_GIT_BLOB');
    blobs.set(id, bytes);
    offset = end + length + 2;
  }
  if (offset !== output.length) fail('UNDECLARED_GIT_OBJECT_INPUT');
  for (const file of target.baseFiles) {
    const bytes = blobs.get(file.gitBlob);
    if (bytes.length !== file.bytes || hash(bytes) !== file.sha256)
      fail('LOCKED_GIT_BLOB_HASH_MISMATCH:' + file.path);
  }
  return blobs;
}

export function preparePackagingSource({ repository, schema, output, gitBase }) {
  targetFor(schema);
  if (gitBase !== undefined && gitBase !== LOCKED_GIT_BASES[schema]) fail('WRONG_GIT_BASE');
  if (!repository || !output) fail('EXPLICIT_SOURCE_DIRECTORIES_REQUIRED');
  if (existsSync(output)) fail('SOURCE_OUTPUT_ALREADY_EXISTS');
  const contract = loadSourceContract();
  const target = contract.targets[schema];
  const blobs = readBaseObjects(repository, target);
  const provenance = provenanceFor(contract, schema);
  mkdirSync(output, { recursive: true });
  for (const file of target.baseFiles) {
    const destination = path.join(output, file.path);
    mkdirSync(path.dirname(destination), { recursive: true });
    writeFileSync(destination, blobs.get(file.gitBlob));
    chmodSync(destination, file.mode === '100755' ? 0o755 : 0o644);
  }
  for (const file of contract.overlays) {
    const destination = path.join(output, file.path);
    mkdirSync(path.dirname(destination), { recursive: true });
    writeFileSync(destination, file.content, 'utf8');
  }
  for (const [name, value] of [
    ['source-provenance.json', provenance],
    ['source-manifest.json', sourceManifest(provenance)],
  ])
    writeFileSync(path.join(output, name), JSON.stringify(value, null, 2) + '\n', 'utf8');
  return verifyPreparedSource({ root: output, schema });
}
function generatedPath(name) {
  return (
    name === 'node_modules' ||
    /^(?:apps|packages)\/[^/]+\/node_modules$/.test(name) ||
    /^apps\/(client|studio)\/\.next$/.test(name) ||
    /^apps\/(client|studio)\/tsconfig\.tsbuildinfo$/.test(name)
  );
}
function filesBelow(root, allowBuildOutputs, current = root) {
  return readdirSync(current).flatMap((name) => {
    const full = path.join(current, name);
    const relative = path.relative(root, full).replaceAll('\\', '/');
    if (allowBuildOutputs && generatedPath(relative)) return [];
    const info = lstatSync(full);
    if (info.isSymbolicLink()) fail('SOURCE_SYMLINK_REJECTED');
    if (info.isDirectory()) return filesBelow(root, allowBuildOutputs, full);
    if (!info.isFile()) fail('SOURCE_NONREGULAR_FILE_REJECTED');
    return [relative];
  });
}

export function verifyPreparedSource({ root, schema, allowBuildOutputs = false }) {
  targetFor(schema);
  const contract = loadSourceContract();
  const expected = provenanceFor(contract, schema);
  if (!existsSync(path.join(root, 'source-provenance.json'))) fail('SOURCE_PROVENANCE_REQUIRED');
  const actual = JSON.parse(readFileSync(path.join(root, 'source-provenance.json'), 'utf8'));
  if (!isDeepStrictEqual(actual, expected)) fail('SOURCE_PROVENANCE_MISMATCH');
  if (
    !existsSync(path.join(root, 'source-manifest.json')) ||
    !isDeepStrictEqual(
      JSON.parse(readFileSync(path.join(root, 'source-manifest.json'), 'utf8')),
      sourceManifest(expected),
    )
  )
    fail('SOURCE_MANIFEST_MISMATCH');
  const names = filesBelow(root, allowBuildOutputs).sort();
  const wanted = [
    ...expected.sourceFiles.map((file) => file.path),
    'source-manifest.json',
    'source-provenance.json',
  ].sort();
  const missing = expected.sourceFiles.filter((file) => !names.includes(file.path));
  if (missing.length) fail('MISSING_REQUIRED_RUNTIME_SOURCE:' + missing[0].path);
  if (!isDeepStrictEqual(names, wanted)) fail('UNDECLARED_SOURCE_INPUT');
  for (const file of expected.sourceFiles) {
    const bytes = readFileSync(path.join(root, file.path));
    if (bytes.length !== file.bytes || hash(bytes) !== file.sha256)
      fail('SOURCE_FILE_HASH_MISMATCH:' + file.path);
  }
  return actual;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const values = {};
  for (let index = 2; index < process.argv.length; index += 2) {
    const key = process.argv[index];
    if (
      !['--schema', '--output', '--repository', '--git-base'].includes(key) ||
      !process.argv[index + 1] ||
      Object.hasOwn(values, key)
    )
      fail('INVALID_SOURCE_PREPARATION_ARGUMENT');
    values[key] = process.argv[index + 1];
  }
  const result = preparePackagingSource({
    repository: values['--repository'] ?? toolingRoot,
    schema: values['--schema'],
    output: values['--output'],
    gitBase: values['--git-base'],
  });
  console.log(
    JSON.stringify({
      status: 'PASS',
      schema: result.schemaTarget,
      gitBase: result.baselineCommit,
      sourceIdentity: result.sourceSnapshotSha256,
      fileCount: result.sourceFileCount,
    }),
  );
}
