import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { inspectCommercialAssetWorkflow } from '../gate-11/commercial-asset-workflow.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CLIENT_ROOT = path.join(ROOT, 'apps', 'client');
const GENERATED_PARENT = path.join(
  ROOT,
  'review',
  'gate-12-production-release-candidate',
  'generated',
);
const ARTIFACT_ROOT = path.join(GENERATED_PARENT, 'web-production-rc');

function filesBelow(root) {
  if (!existsSync(root)) return [];
  const files = [];
  for (const child of readdirSync(root)) {
    const candidate = path.join(root, child);
    if (statSync(candidate).isDirectory()) files.push(...filesBelow(candidate));
    else files.push(candidate);
  }
  return files;
}

function normalizedRelative(root, candidate) {
  return path.relative(root, candidate).replaceAll('\\', '/');
}

function sha256(filename) {
  return `sha256:${createHash('sha256').update(readFileSync(filename)).digest('hex')}`;
}

const assetWorkflow = inspectCommercialAssetWorkflow(ROOT);
if (!assetWorkflow.status.ready) {
  throw new Error('Commercial asset manifests must be current before a Web production build');
}

const packageRunner = process.env.npm_execpath;
if (!packageRunner || !existsSync(packageRunner)) {
  throw new Error('Run the Web production RC builder through pnpm');
}
const build = spawnSync(
  process.execPath,
  [packageRunner, '--filter', '@answer-mystery/client', 'build'],
  {
    cwd: ROOT,
    env: { ...process.env, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1' },
    stdio: 'inherit',
  },
);
if (build.error) throw build.error;
if (build.status !== 0) throw new Error(`Web production build failed with exit ${build.status}`);

const standaloneRoot = path.join(CLIENT_ROOT, '.next', 'standalone');
if (!existsSync(standaloneRoot)) throw new Error('Next.js standalone output is missing');
if (path.dirname(ARTIFACT_ROOT) !== GENERATED_PARENT) {
  throw new Error('Unsafe Web production artifact path');
}
mkdirSync(GENERATED_PARENT, { recursive: true });
rmSync(ARTIFACT_ROOT, { recursive: true, force: true });
const deploy = spawnSync(
  process.execPath,
  [
    packageRunner,
    '--config.inject-workspace-packages=true',
    '--filter',
    '@answer-mystery/client',
    'deploy',
    '--prod',
    ARTIFACT_ROOT,
  ],
  {
    cwd: ROOT,
    env: { ...process.env, PNPM_MAX_WORKERS: '1' },
    stdio: 'inherit',
  },
);
if (deploy.error) throw deploy.error;
if (deploy.status !== 0) throw new Error(`Web production deploy failed with exit ${deploy.status}`);

const standaloneServerEntry = path.join(standaloneRoot, 'apps', 'client', 'server.js');
if (!existsSync(standaloneServerEntry)) {
  throw new Error('Next.js standalone server entry is missing');
}
const serverEntry = path.join(ARTIFACT_ROOT, 'server.js');
cpSync(standaloneServerEntry, serverEntry);
for (const generatedOnly of [
  path.join(ARTIFACT_ROOT, '.next', 'standalone'),
  path.join(ARTIFACT_ROOT, '.next', 'cache'),
  path.join(ARTIFACT_ROOT, '.next', 'dev'),
]) {
  rmSync(generatedOnly, { recursive: true, force: true });
}

const deployedClientRoot = ARTIFACT_ROOT;
const deployedStaticRoot = path.join(deployedClientRoot, '.next', 'static');
rmSync(deployedStaticRoot, { recursive: true, force: true });
cpSync(path.join(CLIENT_ROOT, '.next', 'static'), deployedStaticRoot, { recursive: true });
const publicRoot = path.join(CLIENT_ROOT, 'public');
rmSync(path.join(deployedClientRoot, 'public'), { recursive: true, force: true });
cpSync(publicRoot, path.join(deployedClientRoot, 'public'), {
  recursive: true,
  filter(source) {
    const relative = normalizedRelative(publicRoot, source);
    return relative !== 'assets/gate-7' && !relative.startsWith('assets/gate-7/');
  },
});

const registry = JSON.parse(readFileSync(assetWorkflow.registryPath, 'utf8'));
const forbiddenHashes = new Set(
  registry.assets
    .filter((entry) => entry.reviewStatus !== 'approved' || entry.commercialUseApproved !== true)
    .map((entry) => entry.contentHash),
);
const artifactFiles = filesBelow(ARTIFACT_ROOT);
const embeddedEnvironmentFiles = artifactFiles
  .map((filename) => normalizedRelative(ARTIFACT_ROOT, filename))
  .filter((filename) => path.basename(filename).toLowerCase().startsWith('.env'));
const forbiddenPathHits = artifactFiles
  .map((filename) => normalizedRelative(ARTIFACT_ROOT, filename))
  .filter(
    (filename) => filename.includes('/assets/gate-7/') || filename.startsWith('assets/gate-7/'),
  );
const forbiddenReferences = registry.assets
  .filter((entry) => entry.reviewStatus !== 'approved' || entry.commercialUseApproved !== true)
  .map((entry) => ({
    sourceReference: entry.sourceReference,
    bytes: Buffer.from(entry.sourceReference, 'utf8'),
  }));
const forbiddenReferenceHits = artifactFiles.flatMap((filename) => {
  const bytes = readFileSync(filename);
  return forbiddenReferences
    .filter((entry) => bytes.includes(entry.bytes))
    .map((entry) => ({
      filename: normalizedRelative(ARTIFACT_ROOT, filename),
      sourceReference: entry.sourceReference,
    }));
});
const forbiddenHashHits = artifactFiles
  .filter((filename) => /\.(?:avif|gif|jpe?g|png|svg|webp)$/i.test(filename))
  .map((filename) => ({ filename, hash: sha256(filename) }))
  .filter((entry) => forbiddenHashes.has(entry.hash))
  .map((entry) => normalizedRelative(ARTIFACT_ROOT, entry.filename));
if (
  forbiddenPathHits.length ||
  forbiddenReferenceHits.length ||
  forbiddenHashHits.length ||
  embeddedEnvironmentFiles.length
) {
  throw new Error('Unsafe art or environment configuration reached the Web production artifact');
}

const receipt = {
  schemaVersion: 1,
  gate: 'Gate 12 Production Release Candidate',
  releaseTarget: 'PUBLIC_CLIENT_API',
  excludedTargets: ['INTERNAL_STUDIO'],
  status: 'PASS_WEB_PRODUCTION_ART_EXCLUSION',
  artifactRoot: normalizedRelative(ROOT, ARTIFACT_ROOT),
  serverEntry: normalizedRelative(ARTIFACT_ROOT, serverEntry),
  packagingStrategy: 'PNPM_INJECTED_PRODUCTION_DEPLOY_WITH_NEXT_STANDALONE_ENTRY',
  embeddedEnvironmentFileCount: embeddedEnvironmentFiles.length,
  approvedProductionAssetCount: assetWorkflow.status.approvedProductionAssetCount,
  registeredUnapprovedAssetCount: assetWorkflow.status.unapprovedProductionAssetCount,
  unapprovedGate7PathHitCount: forbiddenPathHits.length,
  unapprovedGate7ReferenceHitCount: forbiddenReferenceHits.length,
  unapprovedGate7HashHitCount: forbiddenHashHits.length,
  productionFallback: 'NON_CHARACTER_WORLD_PRESENTATION',
  productionDataAccessed: false,
};
writeFileSync(
  path.join(ARTIFACT_ROOT, 'gate12-web-production-rc.json'),
  `${JSON.stringify(receipt, null, 2)}\n`,
  'utf8',
);
process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
