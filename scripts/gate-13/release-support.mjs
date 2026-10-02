import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const slash = (value) => value.replaceAll('\\', '/');

export function isWindowsNativePath(name) {
  return /win32|\.(?:dll|exe)$/i.test(name);
}

export function containsWindowsAbsolutePath(value) {
  return /(?:^|[^A-Za-z0-9])[A-Za-z]:[\\/]+[A-Za-z0-9_.-]+/.test(value);
}

function run(file, args, options = {}) {
  const result = spawnSync(file, args, { encoding: null, maxBuffer: 64 * 1024 * 1024, ...options });
  if (result.error || result.status !== 0) {
    throw (
      result.error ?? new Error(`${file} ${args.join(' ')} failed: ${result.stderr?.toString()}`)
    );
  }
  return result.stdout;
}

function git(root, args) {
  return run('git', ['-C', root, ...args]);
}

export function isProductionSourcePath(name) {
  const normalized = slash(name);
  if (
    !normalized ||
    path.posix.isAbsolute(normalized) ||
    path.win32.isAbsolute(normalized) ||
    normalized.split('/').includes('..')
  )
    return false;
  if (
    normalized
      .split('/')
      .some((part) => ['node_modules', '.next', 'dist', 'dist-h5', '.git'].includes(part))
  )
    return false;
  if (
    normalized !== '.env.production.example' &&
    normalized.split('/').some((part) => part.toLowerCase().startsWith('.env'))
  )
    return false;
  return (
    [
      'package.json',
      'pnpm-lock.yaml',
      'pnpm-workspace.yaml',
      'tsconfig.json',
      'tsconfig.base.json',
      '.env.production.example',
      'GATE13_CHINA_REAL_CHANNEL_MATRIX.md',
      'apps/studio/package.json',
      'apps/wechat-miniapp/package.json',
    ].includes(normalized) ||
    normalized.startsWith('apps/client/') ||
    [
      'apps/wechat-miniapp/config/commercial-asset-approvals.json',
      'apps/wechat-miniapp/config/production-assets.json',
    ].includes(normalized) ||
    /^apps\/wechat-miniapp\/src\/review-assets\/gate-7\/[^/]+\.webp$/.test(normalized) ||
    normalized.startsWith('packages/') ||
    normalized.startsWith('scripts/gate-11/') ||
    normalized.startsWith('scripts/gate-13/')
  );
}

function fileRecord(root, name) {
  const bytes = readFileSync(path.join(root, ...name.split('/')));
  return { path: name, bytes: bytes.length, sha256: sha256(bytes) };
}

function aggregate(files) {
  return sha256(
    Buffer.from(files.map((file) => `${file.sha256}  ${file.path}\n`).join(''), 'utf8'),
  );
}

export function captureSourceProvenance(root) {
  const baselineCommit = git(root, ['rev-parse', 'HEAD']).toString().trim();
  const branch = git(root, ['branch', '--show-current']).toString().trim();
  const trackedDiffSha256 = sha256(git(root, ['diff', '--binary', 'HEAD', '--']));
  const tracked = git(root, ['ls-files', '-z']).toString().split('\0').filter(Boolean);
  const untracked = git(root, ['ls-files', '--others', '--exclude-standard', '-z'])
    .toString()
    .split('\0')
    .filter(Boolean);
  const sourcePaths = [
    ...new Set([...tracked, ...untracked].map(slash).filter(isProductionSourcePath)),
  ].sort();
  const sourceFiles = sourcePaths.map((name) => fileRecord(root, name));
  const untrackedSet = new Set(untracked.map(slash));
  return {
    schemaVersion: 1,
    sourceKind: 'WORKTREE_SNAPSHOT',
    baselineCommit,
    branch,
    trackedDiffSha256,
    untrackedProductionSourceManifest: sourceFiles.filter((entry) => untrackedSet.has(entry.path)),
    sourceFiles,
    sourceSnapshotSha256: aggregate(sourceFiles),
    packageLockSha256: sha256(readFileSync(path.join(root, 'pnpm-lock.yaml'))),
  };
}

export function verifySourceProvenance(root, provenance) {
  if (provenance?.schemaVersion !== 1 || provenance.sourceKind !== 'WORKTREE_SNAPSHOT') {
    throw new Error('Invalid WORKTREE_SNAPSHOT provenance');
  }
  if (
    !/^[a-f0-9]{40}$/.test(provenance.baselineCommit) ||
    !/^[a-f0-9]{64}$/.test(provenance.trackedDiffSha256)
  ) {
    throw new Error('Invalid baseline or tracked diff hash');
  }
  if (!Array.isArray(provenance.sourceFiles) || provenance.sourceFiles.length === 0)
    throw new Error('Source manifest is empty');
  const paths = provenance.sourceFiles.map((entry) => entry.path);
  if (paths.some((name) => !isProductionSourcePath(name)) || new Set(paths).size !== paths.length) {
    throw new Error('Source manifest contains an unsafe or duplicate path');
  }
  const actual = provenance.sourceFiles.map((entry) => fileRecord(root, entry.path));
  if (
    actual.some(
      (entry, index) =>
        entry.sha256 !== provenance.sourceFiles[index].sha256 ||
        entry.bytes !== provenance.sourceFiles[index].bytes,
    )
  ) {
    throw new Error('Source file differs from recorded WORKTREE_SNAPSHOT');
  }
  if (
    aggregate(actual) !== provenance.sourceSnapshotSha256 ||
    sha256(readFileSync(path.join(root, 'pnpm-lock.yaml'))) !== provenance.packageLockSha256
  ) {
    throw new Error('Source aggregate or lockfile hash differs');
  }
  return provenance;
}

export function copySourceSnapshot(source, target, provenance) {
  verifySourceProvenance(source, provenance);
  for (const entry of provenance.sourceFiles) {
    const destination = path.join(target, ...entry.path.split('/'));
    mkdirSync(path.dirname(destination), { recursive: true });
    copyFileSync(path.join(source, ...entry.path.split('/')), destination);
  }
  verifySourceProvenance(target, provenance);
}

export function requireLinuxBuild() {
  if (process.platform !== 'linux' || process.arch !== 'x64') {
    throw new Error('Gate 13 production release builds require linux/x64');
  }
}

export function requireSecretFreeBuildEnvironment() {
  for (const name of [
    'DATABASE_URL',
    'TEST_DATABASE_URL',
    'GUEST_SESSION_HMAC_KEYS',
    'AUTH_SESSION_HMAC_KEYS',
    'WEB_CREDENTIAL_PEPPER',
    'WECHAT_APP_SECRET',
    'ANSWER_MYSTERY_RATE_LIMIT_HMAC_KEY',
    'MOCK_AUTH_SESSION_SECRET',
    'ANSWER_MYSTERY_PRODUCTION_MIGRATION_CONFIRM',
    'ANSWER_MYSTERY_PRODUCTION_MIGRATION_CHANGE_ID',
  ]) {
    if (process.env[name]) throw new Error(`Release build environment must not contain ${name}`);
  }
}

export function buildMetadata(source) {
  requireLinuxBuild();
  return {
    ...source,
    buildTimeUtc: new Date().toISOString(),
    buildPlatform: process.platform,
    buildArchitecture: process.arch,
    nodeVersion: process.version,
    pnpmVersion: run('pnpm', ['--version']).toString().trim(),
  };
}

function filesBelow(root, current = root) {
  return readdirSync(current).flatMap((child) => {
    const absolute = path.join(current, child);
    const info = lstatSync(absolute);
    if (info.isSymbolicLink())
      throw new Error(`Release artifact has a symlink: ${slash(path.relative(root, absolute))}`);
    if (info.isDirectory()) return filesBelow(root, absolute);
    if (!info.isFile()) throw new Error(`Release artifact has a non-file: ${absolute}`);
    return [absolute];
  });
}

export function manifestFor(root) {
  const files = filesBelow(root)
    .map((absolute) => fileRecord(root, slash(path.relative(root, absolute))))
    .sort((left, right) => left.path.localeCompare(right.path, 'en'));
  return { schemaVersion: 1, aggregateSha256: aggregate(files), files };
}

export function verifyManifest(root, manifest) {
  const actual = manifestFor(root);
  if (JSON.stringify(actual) !== JSON.stringify(manifest))
    throw new Error('Release manifest verification failed');
  return actual;
}

export function archiveAndVerify({ root, outputDirectory, name, provenance, manifest }) {
  requireLinuxBuild();
  mkdirSync(outputDirectory, { recursive: true });
  const archive = path.join(outputDirectory, `${name}.tar.gz`);
  if (existsSync(archive)) throw new Error(`Release archive already exists: ${archive}`);
  run('tar', ['-czf', archive, '-C', root, '.']);
  const archiveSha256 = sha256(readFileSync(archive));
  const verifyRoot = mkdtempSync(path.join(tmpdir(), 'gate13-release-verify-'));
  try {
    if (sha256(readFileSync(archive)) !== archiveSha256) throw new Error('Archive SHA256 mismatch');
    run('tar', ['-xzf', archive, '-C', verifyRoot]);
    verifyManifest(verifyRoot, manifest);
  } finally {
    rmSync(verifyRoot, { recursive: true, force: true });
  }
  return {
    status: 'PASS',
    archive,
    archiveSha256,
    fileCount: manifest.files.length,
    totalBytes: manifest.files.reduce((total, entry) => total + entry.bytes, 0),
    aggregateSha256: manifest.aggregateSha256,
    sourceSnapshotSha256: provenance.sourceSnapshotSha256,
    buildPlatform: provenance.buildPlatform,
    buildArchitecture: provenance.buildArchitecture,
    unpackVerification: 'PASS',
  };
}

export function writeJson(filename, value) {
  mkdirSync(path.dirname(filename), { recursive: true });
  writeFileSync(filename, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}
