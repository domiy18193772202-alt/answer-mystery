import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  archiveAndVerify,
  buildMetadata,
  manifestFor,
  requireLinuxBuild,
  requireSecretFreeBuildEnvironment,
  writeJson,
} from '../gate-13/release-support.mjs';
import { preparePackagingSource, verifyPreparedSource } from './prepare-packaging-source.mjs';

const repository =
  process.env.GATE14B_RELEASE_REPOSITORY ??
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const root = process.env.GATE14B_RELEASE_SOURCE_DIR;
const output = process.env.GATE14B_RELEASE_OUTPUT_DIR;
const evidence = process.env.GATE14B_RELEASE_EVIDENCE_DIR;
const schema = process.env.GATE14B_RELEASE_SCHEMA;
if (!root || !output || !evidence || !['0017', '0018'].includes(schema))
  throw new Error('Explicit release directories and schema are required');
const target = schema === '0017' ? 'schema17' : 'schema18';
if (!existsSync(root)) preparePackagingSource({ repository, schema: target, output: root });
const source = verifyPreparedSource({ root, schema: target });
if (process.argv.includes('--verify-source')) {
  console.log(
    JSON.stringify({ status: 'PASS', schema, sourceIdentity: source.sourceSnapshotSha256 }),
  );
  process.exit(0);
}
requireLinuxBuild();
requireSecretFreeBuildEnvironment();
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const provenance = buildMetadata(source);
if (provenance.nodeVersion !== 'v24.21.0' || provenance.pnpmVersion !== '11.19.0')
  throw new Error('Locked Linux toolchain required');
const installation = spawnSync('pnpm', ['install', '--frozen-lockfile'], {
  cwd: root,
  env: { ...process.env, CI: 'true' },
  stdio: 'inherit',
});
if (installation.status !== 0) throw new Error('Locked build dependency installation failed');
verifyPreparedSource({ root, schema: target, allowBuildOutputs: true });
const { migrationPlan } = await import(
  pathToFileURL(path.join(root, 'packages/database/scripts/migration-support.mjs')).href
);
const { CLIENT_REQUIRED_ENV_KEYS, STUDIO_REQUIRED_ENV_KEYS } = await import(
  pathToFileURL(path.join(root, 'scripts/gate-14b/production-runtime-contract.mjs')).href
);
const runtimeRoot = path.join(output, '.build-runtime-' + schema);
if (existsSync(runtimeRoot)) throw new Error('Artifact target already exists');
mkdirSync(runtimeRoot, { recursive: true });
for (const app of ['client', 'studio']) {
  const result = spawnSync('pnpm', ['--filter', `@answer-mystery/${app}`, 'build'], {
    cwd: root,
    env: { ...process.env, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1' },
    stdio: 'inherit',
  });
  if (result.status !== 0) throw new Error(`Linux ${app} production build failed`);
  const appRoot = path.join(root, 'apps', app);
  const standalone = path.join(appRoot, '.next/standalone');
  const destination = path.join(runtimeRoot, app);
  mkdirSync(destination);
  const copy = spawnSync('cp', ['-aL', `${standalone}/.`, destination], { stdio: 'inherit' });
  if (copy.status !== 0) throw new Error('Standalone materialization failed');
  const deployed = path.join(destination, 'apps', app);
  mkdirSync(path.join(deployed, '.next/cache'), { recursive: true });
  const nextModules = path.dirname(realpathSync(path.join(appRoot, 'node_modules/next')));
  for (const dependency of ['@next/env', '@swc/helpers', 'styled-jsx']) {
    const dependencySource = realpathSync(path.join(nextModules, dependency));
    for (const parent of [
      path.join(destination, 'node_modules'),
      path.join(deployed, 'node_modules'),
    ]) {
      mkdirSync(path.dirname(path.join(parent, dependency)), { recursive: true });
      cpSync(dependencySource, path.join(parent, dependency), {
        recursive: true,
        dereference: true,
      });
    }
  }
  cpSync(path.join(appRoot, '.next/static'), path.join(deployed, '.next/static'), {
    recursive: true,
    dereference: true,
  });
  if (existsSync(path.join(appRoot, 'public')))
    cpSync(path.join(appRoot, 'public'), path.join(deployed, 'public'), {
      recursive: true,
      dereference: true,
      filter(candidate) {
        const name = path.relative(path.join(appRoot, 'public'), candidate).replaceAll('\\', '/');
        return name !== 'assets/gate-7' && !name.startsWith('assets/gate-7/');
      },
    });
  if (!existsSync(path.join(deployed, 'server.js')))
    throw new Error('Standalone server is missing');
}
verifyPreparedSource({ root, schema: target, allowBuildOutputs: true });
for (const name of [
  'schema-version.json',
  'historical-migration-provenance.json',
  'drizzle',
  'scripts/migration-support.mjs',
]) {
  const dest = path.join(runtimeRoot, 'packages/database', name);
  mkdirSync(path.dirname(dest), { recursive: true });
  cpSync(path.join(root, 'packages/database', name), dest, { recursive: true, dereference: true });
}
for (const name of [
  'production-runtime-contract.mjs',
  'recovery-database-port-contract.mjs',
  'studio-operator-access.mjs',
  'studio-operator-gateway.mjs',
  'answer-mystery-studio-gateway.service.template',
  'start-production-runtime.mjs',
  'answer-mystery-studio.service.template',
]) {
  mkdirSync(path.join(runtimeRoot, 'scripts/gate-14b'), { recursive: true });
  cpSync(
    path.join(root, 'scripts/gate-14b', name),
    path.join(runtimeRoot, 'scripts/gate-14b', name),
  );
}
mkdirSync(path.join(runtimeRoot, 'node_modules'), { recursive: true });
cpSync(
  realpathSync(path.join(root, 'node_modules/postgres')),
  path.join(runtimeRoot, 'node_modules/postgres'),
  { recursive: true, dereference: true },
);
writeJson(path.join(runtimeRoot, 'release-provenance.json'), provenance);
cpSync(path.join(root, 'source-manifest.json'), path.join(runtimeRoot, 'source-manifest.json'));
writeJson(path.join(runtimeRoot, 'runtime-contract.json'), {
  schema,
  sourceCommit: source.baselineCommit,
  sourceSnapshotSha256: source.sourceSnapshotSha256,
  client: {
    entry: 'client/apps/client/server.js',
    wrapper: 'scripts/gate-14b/start-production-runtime.mjs client',
    health: '/api/health/ready',
    requiredEnvKeys: CLIENT_REQUIRED_ENV_KEYS,
  },
  studio: {
    entry: 'studio/apps/studio/server.js',
    wrapper: 'scripts/gate-14b/start-production-runtime.mjs studio',
    health: schema === '0018' ? '/api/studio/health' : '/login',
    requiredEnvKeys: schema === '0018' ? STUDIO_REQUIRED_ENV_KEYS : ['STUDIO_RECOVERY_MODE'],
    adminReadiness:
      schema === '0018'
        ? 'FORMAL_UPSTREAM_REQUIRED'
        : 'NOT_READY_LOCKED_VERSION_NO_FORMAL_IDENTITY',
  },
  binding: '127.0.0.1',
  applicationUser: 'answer_mystery_app',
  productionSecretValuesIncluded: false,
});
const runtimeManifest = manifestFor(runtimeRoot);
const forbidden = runtimeManifest.files.filter((file) =>
  /(?:^|\/)\.env|(?:^|\/)(review|evidence)(?:\/|$)|\.(?:pem|key|dump|pgdump|exe|dll)$/i.test(
    file.path,
  ),
);
if (forbidden.length) throw new Error('Unsafe runtime artifact files');
const runtimeArchive = archiveAndVerify({
  root: runtimeRoot,
  outputDirectory: output,
  name: 'schema' + schema.slice(2) + '-linux-runtime',
  provenance,
  manifest: runtimeManifest,
});
writeJson(path.join(evidence, 'SCHEMA' + schema.slice(2) + '_FILE_MANIFEST.json'), runtimeManifest);
writeJson(path.join(evidence, 'SCHEMA' + schema.slice(2) + '_ARTIFACT_RECEIPT.json'), {
  ...runtimeArchive,
  sourceCommit: source.baselineCommit,
  provenance,
  runtimeEntrypoints: ['client/apps/client/server.js', 'studio/apps/studio/server.js'],
});

if (schema === '0018') {
  const plan = migrationPlan(path.join(root, 'packages/database'));
  if (plan.entries.length !== 19)
    throw new Error('Migration release must use the locked 0000-0018 catalog');
  for (const target of ['0017', '0018']) {
    const payload = path.join(output, '.build-target-' + target);
    const db = path.join(payload, 'packages/database');
    mkdirSync(db, { recursive: true });
    for (const name of [
      'schema-version.json',
      'historical-migration-provenance.json',
      'drizzle',
      'scripts/migration-support.mjs',
      'scripts/migration-preflight.mjs',
      'scripts/target-migration.mjs',
      'scripts/migrate-production.mjs',
      'scripts/migration-status-production.mjs',
    ]) {
      mkdirSync(path.dirname(path.join(db, name)), { recursive: true });
      cpSync(path.join(root, 'packages/database', name), path.join(db, name), {
        recursive: true,
        dereference: true,
      });
    }
    mkdirSync(path.join(payload, 'node_modules'), { recursive: true });
    cpSync(
      realpathSync(path.join(root, 'node_modules/postgres')),
      path.join(payload, 'node_modules/postgres'),
      { recursive: true, dereference: true },
    );
    const release = {
      schemaVersion: 1,
      target,
      from: target === '0017' ? '0016' : '0017',
      catalogEnd: '0018',
      sourceCommit: source.baselineCommit,
      sourceSnapshotSha256: source.sourceSnapshotSha256,
      historicalProvenanceSha256: sha256(
        readFileSync(path.join(db, 'historical-migration-provenance.json')),
      ),
      migrations: plan.entries.map(({ index, tag, timestamp, sha256 }) => ({
        index,
        tag,
        timestamp,
        sha256,
      })),
    };
    writeJson(path.join(db, 'target-release.json'), release);
    const releaseSha = sha256(readFileSync(path.join(db, 'target-release.json')));
    writeFileSync(
      path.join(payload, 'run-target.mjs'),
      `import { fileURLToPath } from 'node:url';\nif (process.env.TARGET_MIGRATION && process.env.TARGET_MIGRATION !== '${target}') throw new Error('TARGET_RELEASE_OVERRIDE_REJECTED');\nprocess.env.TARGET_MIGRATION = '${target}';\nprocess.env.MIGRATION_RELEASE_MANIFEST = fileURLToPath(new URL('./packages/database/target-release.json', import.meta.url));\nprocess.env.MIGRATION_RELEASE_MANIFEST_SHA256 = '${releaseSha}';\nawait import('./packages/database/scripts/migrate-production.mjs');\n`,
    );
    writeJson(path.join(payload, 'release-provenance.json'), provenance);
    const manifest = manifestFor(payload);
    const receipt = archiveAndVerify({
      root: payload,
      outputDirectory: output,
      name: 'target' + target + '-migration',
      provenance,
      manifest,
    });
    writeJson(path.join(evidence, 'TARGET' + target + '_RELEASE_MANIFEST.json'), {
      ...release,
      releaseManifestSha256: releaseSha,
      archive: receipt,
      files: manifest,
    });
  }
}
console.log(
  JSON.stringify({ status: 'PASS', schema, runtimeArtifactSha256: runtimeArchive.archiveSha256 }),
);
