import { cpSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  archiveAndVerify,
  buildMetadata,
  captureSourceProvenance,
  manifestFor,
  requireLinuxBuild,
  requireSecretFreeBuildEnvironment,
  verifySourceProvenance,
  writeJson,
} from './release-support.mjs';
import { migrationPlan } from '../../packages/database/scripts/migration-support.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUTPUT_ROOT = path.resolve(
  process.env.GATE13_RELEASE_OUTPUT_DIR ??
    path.join(ROOT, 'apps', 'client', '.next', 'gate13-local', 'linux-release'),
);
const EVIDENCE_ROOT = path.resolve(
  process.env.GATE13_RELEASE_EVIDENCE_DIR ??
    path.join(ROOT, 'review', 'GATE13_PRODUCTION_DEPLOYMENT_HARDENING', 'evidence'),
);
requireLinuxBuild();
requireSecretFreeBuildEnvironment();
const input = process.env.GATE13_SOURCE_PROVENANCE_INPUT;
const source = input
  ? verifySourceProvenance(ROOT, JSON.parse(readFileSync(input, 'utf8')))
  : captureSourceProvenance(ROOT);
const provenance = buildMetadata(source);
if (provenance.nodeVersion !== 'v24.21.0' || provenance.pnpmVersion !== '11.19.0') {
  throw new Error('Gate 13 release requires Node 24.21.0 and pnpm 11.19.0');
}
const releaseId =
  process.env.GATE13_RELEASE_ID ??
  `gate13-${source.sourceSnapshotSha256.slice(0, 16)}-${Date.now()}`;
if (!/^[a-z0-9-]{8,90}$/.test(releaseId)) throw new Error('Invalid release ID');
const artifactRoot = path.join(
  ROOT,
  'apps',
  'client',
  '.next',
  'gate13-local',
  `migration-${releaseId}`,
);
if (existsSync(artifactRoot)) throw new Error('Migration artifact target already exists');
const packageRoot = path.join(artifactRoot, 'packages', 'database');
mkdirSync(packageRoot, { recursive: true });
const dbSource = path.join(ROOT, 'packages', 'database');
for (const filename of [
  'package.json',
  'schema-version.json',
  'scripts/migration-support.mjs',
  'scripts/migration-preflight.mjs',
  'scripts/migrate-production.mjs',
  'scripts/migration-status-production.mjs',
  'scripts/migration-dry-run.mjs',
]) {
  const target = path.join(packageRoot, filename);
  mkdirSync(path.dirname(target), { recursive: true });
  cpSync(path.join(dbSource, filename), target);
}
cpSync(path.join(dbSource, 'drizzle'), path.join(packageRoot, 'drizzle'), {
  recursive: true,
  dereference: true,
});
for (const dependency of ['drizzle-orm', 'postgres']) {
  const target = path.join(artifactRoot, 'node_modules', dependency);
  mkdirSync(path.dirname(target), { recursive: true });
  cpSync(path.join(ROOT, 'node_modules', dependency), target, {
    recursive: true,
    dereference: true,
  });
}
writeJson(path.join(artifactRoot, 'release-provenance.json'), provenance);
const plan = migrationPlan();
const manifest = manifestFor(artifactRoot);
const names = manifest.files.map((entry) => entry.path);
if (
  names.some((name) =>
    /(?:^|\/)(?:review|tests|apps)(?:\/|$)|(?:^|\/)\.env|\.(?:backup|dump|zip|pem|key)$/i.test(
      name,
    ),
  )
) {
  throw new Error('Migration artifact contains forbidden files');
}
const archive = archiveAndVerify({
  root: artifactRoot,
  outputDirectory: OUTPUT_ROOT,
  name: `migration-${releaseId}`,
  provenance,
  manifest,
});
const receipt = {
  ...archive,
  gate: 'GATE13_PRODUCTION_DEPLOYMENT_HARDENING',
  releaseId,
  migrationEntry: 'packages/database/scripts/migrate-production.mjs',
  readOnlyStatusEntry: 'packages/database/scripts/migration-status-production.mjs',
  requiredMigrationTag: plan.required.requiredMigrationTag,
  requiredMigrationCount: plan.entries.length,
  productionDataAccessed: false,
};
writeJson(path.join(EVIDENCE_ROOT, 'migration-manifest.json'), manifest);
writeJson(path.join(EVIDENCE_ROOT, 'migration-package-receipt.json'), receipt);
console.log(JSON.stringify(receipt, null, 2));
