import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectCommercialAssetWorkflow } from '../gate-11/commercial-asset-workflow.mjs';
import {
  archiveAndVerify,
  buildMetadata,
  captureSourceProvenance,
  containsWindowsAbsolutePath,
  isWindowsNativePath,
  manifestFor,
  requireLinuxBuild,
  requireSecretFreeBuildEnvironment,
  verifySourceProvenance,
  writeJson,
} from './release-support.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CLIENT_ROOT = path.join(ROOT, 'apps', 'client');
const OUTPUT_ROOT = path.resolve(
  process.env.GATE13_RELEASE_OUTPUT_DIR ??
    path.join(CLIENT_ROOT, '.next', 'gate13-local', 'linux-release'),
);
const EVIDENCE_ROOT = path.resolve(
  process.env.GATE13_RELEASE_EVIDENCE_DIR ??
    path.join(ROOT, 'review', 'GATE13_PRODUCTION_DEPLOYMENT_HARDENING', 'evidence'),
);

requireLinuxBuild();
requireSecretFreeBuildEnvironment();
const inputPath = process.env.GATE13_SOURCE_PROVENANCE_INPUT;
const source = inputPath
  ? verifySourceProvenance(ROOT, JSON.parse(readFileSync(inputPath, 'utf8')))
  : captureSourceProvenance(ROOT);
const provenance = buildMetadata(source);
if (provenance.nodeVersion !== 'v24.21.0' || provenance.pnpmVersion !== '11.19.0') {
  throw new Error('Gate 13 release requires Node 24.21.0 and pnpm 11.19.0');
}
const releaseId =
  process.env.GATE13_RELEASE_ID ??
  `gate13-${source.sourceSnapshotSha256.slice(0, 16)}-${Date.now()}`;
if (!/^[a-z0-9-]{8,90}$/.test(releaseId)) throw new Error('Invalid release ID');
const artifactRoot = path.join(CLIENT_ROOT, '.next', 'gate13-local', `web-${releaseId}`);
if (existsSync(artifactRoot)) throw new Error('Release artifact target already exists');

function runPnpm(args) {
  const runner = process.env.npm_execpath;
  if (!runner || !existsSync(runner)) throw new Error('Run the package builder through pnpm');
  const result = spawnSync(process.execPath, [runner, ...args], {
    cwd: ROOT,
    env: { ...process.env, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1' },
    stdio: 'inherit',
  });
  if (result.error || result.status !== 0)
    throw result.error ?? new Error(`pnpm ${args.join(' ')} failed`);
}

const assets = inspectCommercialAssetWorkflow(ROOT);
if (!assets.status.ready) throw new Error('Commercial asset manifests are not current');
runPnpm(['--filter', '@answer-mystery/client', 'build']);
const standalone = path.join(CLIENT_ROOT, '.next', 'standalone');
if (!existsSync(path.join(standalone, 'apps', 'client', 'server.js')))
  throw new Error('Next standalone server entry is missing');
mkdirSync(path.dirname(artifactRoot), { recursive: true });
mkdirSync(artifactRoot);
const copyStandalone = spawnSync('cp', ['-aL', `${standalone}/.`, artifactRoot], {
  stdio: 'inherit',
});
if (copyStandalone.error || copyStandalone.status !== 0) {
  throw copyStandalone.error ?? new Error('Could not materialize the Linux standalone trace');
}
const deployedClient = path.join(artifactRoot, 'apps', 'client');
const nextModules = path.dirname(
  realpathSync(path.join(standalone, 'apps', 'client', 'node_modules', 'next')),
);
for (const dependency of ['@next/env', '@swc/helpers', 'styled-jsx']) {
  const sourcePath = path.join(nextModules, ...dependency.split('/'));
  if (!existsSync(sourcePath)) throw new Error(`Next runtime dependency is missing: ${dependency}`);
  const installedPath = path.join(ROOT, path.relative(standalone, realpathSync(sourcePath)));
  if (!existsSync(installedPath)) {
    throw new Error(`Full Linux runtime dependency is missing: ${dependency}`);
  }
  for (const parent of [
    path.join(artifactRoot, 'node_modules'),
    path.join(deployedClient, 'node_modules'),
  ]) {
    const target = path.join(parent, ...dependency.split('/'));
    mkdirSync(path.dirname(target), { recursive: true });
    cpSync(installedPath, target, { recursive: true, dereference: true });
  }
}
cpSync(path.join(CLIENT_ROOT, '.next', 'static'), path.join(deployedClient, '.next', 'static'), {
  recursive: true,
  dereference: true,
});
const publicSource = path.join(CLIENT_ROOT, 'public');
cpSync(publicSource, path.join(deployedClient, 'public'), {
  recursive: true,
  dereference: true,
  filter(candidate) {
    const name = path.relative(publicSource, candidate).replaceAll('\\', '/');
    return name !== 'assets/gate-7' && !name.startsWith('assets/gate-7/');
  },
});

const manifest = manifestFor(artifactRoot);
const names = manifest.files.map((entry) => entry.path);
const unsafe = names.filter(
  (name) =>
    path.basename(name).toLowerCase().startsWith('.env') ||
    /(?:^|\/)(?:review|evidence|human.review)(?:\/|$)/i.test(name) ||
    (/(?:^|\/)(?:tests|__tests__)(?:\/|$)/i.test(name) &&
      !name.startsWith('apps/client/.next/server/app/api/public/tests/')) ||
    /\.(?:backup|dump|zip|pem|key)$/i.test(name),
);
const studio = names.filter((name) => /(?:^|\/)apps\/studio(?:\/|$)/i.test(name));
const miniapp = names.filter((name) => /(?:^|\/)apps\/wechat-miniapp(?:\/|$)/i.test(name));
const windowsNative = names.filter(isWindowsNativePath);
const unapproved = JSON.parse(readFileSync(assets.registryPath, 'utf8')).assets.filter(
  (entry) => entry.reviewStatus !== 'approved' || entry.commercialUseApproved !== true,
);
const forbiddenHashes = new Set(
  unapproved.map((entry) => entry.contentHash.replace('sha256:', '')),
);
const forbiddenReferences = unapproved.map((entry) => Buffer.from(entry.sourceReference, 'utf8'));
const forbiddenValues = (process.env.GATE13_F3_FORBIDDEN_VALUES ?? '')
  .split('\n')
  .map((value) => value.trim())
  .filter((value) => value.length >= 12)
  .map((value) => Buffer.from(value, 'utf8'));
const unapprovedAssets = manifest.files
  .filter((entry) => entry.path.includes('/assets/gate-7/') || forbiddenHashes.has(entry.sha256))
  .map((entry) => entry.path);
const contentHits = {
  secrets: [],
  windowsBuildPaths: [],
  unapprovedAssetReferences: [],
  forbiddenValues: [],
};
const secretPattern =
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|postgres(?:ql)?:\/\/[^\s:@/]+:[^\s@/]+@/i;
for (const entry of manifest.files) {
  const bytes = readFileSync(path.join(artifactRoot, ...entry.path.split('/')));
  if (forbiddenReferences.some((value) => bytes.includes(value)))
    contentHits.unapprovedAssetReferences.push(entry.path);
  if (forbiddenValues.some((value) => bytes.includes(value)))
    contentHits.forbiddenValues.push(entry.path);
  if (/\.(?:js|json|map|html|txt|css|mjs|cjs)$/i.test(entry.path)) {
    const value = bytes.toString('utf8');
    if (secretPattern.test(value)) contentHits.secrets.push(entry.path);
    if (
      (entry.path === 'apps/client/server.js' || entry.path.startsWith('apps/client/.next/')) &&
      containsWindowsAbsolutePath(value)
    ) {
      contentHits.windowsBuildPaths.push(entry.path);
    }
  }
}
const preview = readFileSync(path.join(CLIENT_ROOT, 'app', 'studio-preview', 'page.tsx'), 'utf8');
const config = readFileSync(path.join(CLIENT_ROOT, 'app', '_server', 'config.ts'), 'utf8');
const checks = {
  STUDIO_APP_EXCLUDED: studio.length === 0,
  CLIENT_STUDIO_PREVIEW_ROUTE_PRODUCTION_404:
    preview.includes('if (!isReviewSurfaceEnabled()) notFound()') &&
    config.includes("if (answerMysteryEnvironment === 'PRODUCTION') return false"),
  MINIAPP_EXCLUDED: miniapp.length === 0,
  REVIEW_AND_EVIDENCE_EXCLUDED: unsafe.length === 0,
  WINDOWS_NATIVE_EXCLUDED: windowsNative.length === 0,
  WINDOWS_BUILD_PATHS_EXCLUDED: contentHits.windowsBuildPaths.length === 0,
  UNAPPROVED_ASSETS_EXCLUDED:
    unapprovedAssets.length === 0 && contentHits.unapprovedAssetReferences.length === 0,
  SECRETS_EXCLUDED: contentHits.secrets.length === 0 && contentHits.forbiddenValues.length === 0,
};
if (Object.values(checks).some((value) => !value)) {
  throw new Error(
    `Production package boundary failed: ${JSON.stringify({ checks, unsafe, studio, miniapp, windowsNative, unapprovedAssets, contentHits })}`,
  );
}
const archive = archiveAndVerify({
  root: artifactRoot,
  outputDirectory: OUTPUT_ROOT,
  name: `web-${releaseId}`,
  provenance,
  manifest,
});
const receipt = {
  ...archive,
  gate: 'GATE13_PRODUCTION_DEPLOYMENT_HARDENING',
  releaseId,
  releaseTarget: 'PUBLIC_CLIENT_API',
  serverEntry: 'apps/client/server.js',
  checks,
  productionDataAccessed: false,
};
writeJson(path.join(EVIDENCE_ROOT, 'web-manifest.json'), manifest);
writeJson(path.join(EVIDENCE_ROOT, 'web-package-receipt.json'), receipt);
writeJson(path.join(EVIDENCE_ROOT, 'provenance.json'), provenance);
console.log(JSON.stringify(receipt, null, 2));
