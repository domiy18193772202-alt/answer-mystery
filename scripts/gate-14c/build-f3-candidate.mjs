import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const toolingRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const F3_BUILD_BASE = '1a67b295a48617555b9245f5e91139bd9889942c';
export const F3_FROZEN_SHA256 = '971292c62585ed5ea53265222ae6b3381f35542c16f45f51c001b911a39bcf62';
const INPUT_CONTRACT_SHA256 = 'e8b425b6a4b8331aa7f9baff6275c65d3454abbefc343445e981793f2d1a9e34';
export const F3_CANDIDATE_PATHS = [
  '.env.production.example',
  'packages/application/src/content-pack-service.ts',
  'packages/application/src/studio-publication-service.ts',
  'packages/database/src/postgres/studio-connection.ts',
  'scripts/gate-14c/build-f3-candidate.mjs',
  'scripts/gate-14c/f3-input-contract.json',
  'scripts/gate-14c/f3-publication-cli.ts',
  'scripts/gate-14c/f3-publication.ts',
  'tests/integration/gate14c-f3-production-publication.integration.test.ts',
];
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const fail = (code) => {
  throw new Error(code);
};
const check = (value, code) => {
  if (!value) fail(code);
};
const git = (repository, args, input) => {
  try {
    return execFileSync('git', ['--no-optional-locks', '-C', repository, ...args], {
      input,
      maxBuffer: 256 * 1024 * 1024,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
  } catch {
    fail('STOP_SOURCE_COMMIT_UNAVAILABLE');
  }
};
function exactCommit(repository, commit) {
  check(
    typeof commit === 'string' && /^[a-f0-9]{40}$/.test(commit),
    'STOP_EXPLICIT_SOURCE_COMMIT_REQUIRED',
  );
  check(
    git(repository, ['rev-parse', '--verify', `${commit}^{commit}`])
      .toString()
      .trim() === commit,
    'STOP_SOURCE_COMMIT_MISMATCH',
  );
}
function externalNewPath(repository, filename) {
  check(typeof filename === 'string' && filename.length > 0, 'STOP_EXPLICIT_OUTPUT_REQUIRED');
  const resolved = path.resolve(filename);
  check(!existsSync(resolved), 'STOP_OUTPUT_EXISTS');
  let ancestor = path.dirname(resolved);
  while (!existsSync(ancestor)) ancestor = path.dirname(ancestor);
  const physical = path.join(realpathSync(ancestor), path.relative(ancestor, resolved));
  const root = realpathSync(repository);
  const relative = path.relative(root, physical);
  check(
    relative.startsWith('..' + path.sep) || path.isAbsolute(relative),
    'STOP_EXTERNAL_OUTPUT_REQUIRED',
  );
  return resolved;
}
function admitted(name) {
  if (F3_CANDIDATE_PATHS.includes(name)) return true;
  return (
    [
      'package.json',
      'pnpm-lock.yaml',
      'pnpm-workspace.yaml',
      'tsconfig.json',
      'tsconfig.base.json',
      'apps/studio/package.json',
    ].includes(name) ||
    /^(?:packages\/|apps\/studio\/app\/_server\/|scripts\/gate-7\/|scripts\/gate-8-f3\/|scripts\/gate-14b\/|content-packs\/gate-7\/|content-calibrations\/gate-8-f3\/)/.test(
      name,
    )
  );
}
function safeName(name) {
  return (
    typeof name === 'string' &&
    ![...name].some((character) => character < ' ') &&
    !/[\\:*?]/.test(name) &&
    !name.startsWith('/') &&
    !name
      .split('/')
      .some((part) =>
        ['', '.', '..', 'review', 'evidence', 'node_modules', '.next', '.git'].includes(part),
      ) &&
    (!name.split('/').some((part) => part.startsWith('.env')) ||
      name === '.env.production.example') &&
    admitted(name)
  );
}
function commitFiles(repository, commit) {
  exactCommit(repository, commit);
  const tree = git(repository, ['ls-tree', '-r', '-z', commit])
    .toString()
    .split('\0')
    .filter(Boolean)
    .map((line) => {
      const [meta, name] = line.split('\t');
      const [mode, type, blob] = meta.split(' ');
      return { path: name, mode, type, blob };
    })
    .filter((file) => admitted(file.path));
  check(
    tree.every(
      (file) =>
        safeName(file.path) && file.type === 'blob' && ['100644', '100755'].includes(file.mode),
    ),
    'STOP_INVALID_SOURCE_TREE',
  );
  const ids = [...new Set(tree.map((file) => file.blob))];
  const output = git(repository, ['cat-file', '--batch'], ids.join('\n') + '\n');
  const blobs = new Map();
  let offset = 0;
  for (const id of ids) {
    const end = output.indexOf(10, offset);
    const [actual, type, size] = output.subarray(offset, end).toString().split(' ');
    const bytes = Number(size);
    check(
      end >= offset &&
        actual === id &&
        type === 'blob' &&
        Number.isSafeInteger(bytes) &&
        bytes >= 0 &&
        output[end + bytes + 1] === 10,
      'STOP_INVALID_GIT_BLOB',
    );
    blobs.set(id, output.subarray(end + 1, end + 1 + bytes));
    offset = end + bytes + 2;
  }
  check(offset === output.length, 'STOP_INVALID_GIT_BLOB');
  return new Map(tree.map((file) => [file.path, { mode: file.mode, bytes: blobs.get(file.blob) }]));
}
function gitCandidateBytes(repository, name) {
  const filename = path.join(repository, name);
  check(
    lstatSync(filename).isFile() && !lstatSync(filename).isSymbolicLink(),
    'STOP_SOURCE_NOT_REGULAR',
  );
  const bytes = readFileSync(filename);
  const oid = git(repository, ['hash-object', `--path=${name}`, name])
    .toString()
    .trim();
  const blob = (value) =>
    createHash('sha1').update(`blob ${value.length}\0`).update(value).digest('hex');
  if (blob(bytes) === oid) return bytes;
  const lf = Buffer.from(bytes.toString('utf8').replaceAll('\r\n', '\n'));
  check(blob(lf) === oid, 'STOP_UNSUPPORTED_SOURCE_FILTER');
  return lf;
}
function candidateFiles(repository, commit) {
  check(
    commit === F3_BUILD_BASE && git(repository, ['rev-parse', 'HEAD']).toString().trim() === commit,
    'STOP_REVIEW_BASE_MISMATCH',
  );
  const changed = [
    ...git(repository, ['diff', '--name-only', '-z']).toString().split('\0'),
    ...git(repository, ['ls-files', '--others', '--exclude-standard', '-z']).toString().split('\0'),
    ...git(repository, ['diff', '--cached', '--name-only', '-z']).toString().split('\0'),
  ].filter(Boolean);
  check(
    changed.every((name) => F3_CANDIDATE_PATHS.includes(name)),
    'STOP_UNREVIEWED_SOURCE_CHANGE',
  );
  const files = commitFiles(repository, commit);
  for (const name of F3_CANDIDATE_PATHS)
    files.set(name, {
      mode: files.get(name)?.mode ?? '100644',
      bytes: gitCandidateBytes(repository, name),
    });
  return files;
}
const records = (files) =>
  [...files]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([name, file]) => ({
      path: name,
      mode: file.mode,
      bytes: file.bytes.length,
      sha256: sha(file.bytes),
    }));
export function verifyF3FrozenInputs(files, frozenFile) {
  const contractFile = files.get('scripts/gate-14c/f3-input-contract.json');
  check(
    contractFile && sha(contractFile.bytes) === INPUT_CONTRACT_SHA256,
    'STOP_F3_INPUT_CONTRACT_DRIFT',
  );
  const contract = JSON.parse(contractFile.bytes.toString());
  check(
    contract.frozenSha256 === F3_FROZEN_SHA256 && contract.inputs.length === 7,
    'STOP_F3_INPUT_DRIFT',
  );
  for (const input of contract.inputs)
    check(
      files.has(input.path) && sha(files.get(input.path).bytes) === input.sha256,
      'STOP_F3_INPUT_DRIFT',
    );
  check(
    JSON.stringify(contract.counts) ===
      JSON.stringify({
        worlds: 6,
        tests: 6,
        questions: 100,
        options: 325,
        characters: 136,
        resultTemplates: 136,
        globalDimensions: 8,
        publications: 6,
        testVersions: 6,
        modelVersions: 6,
        resultTemplateVersions: 6,
      }),
    'STOP_F3_COUNT_DRIFT',
  );
  if (frozenFile !== undefined)
    check(sha(readFileSync(frozenFile)) === F3_FROZEN_SHA256, 'STOP_F3_INPUT_DRIFT');
  return contract;
}
export function freezeF3Source({ repository = toolingRoot, sourceCommit, output }) {
  const destination = externalNewPath(repository, output);
  const files = candidateFiles(repository, sourceCommit);
  verifyF3FrozenInputs(files);
  const manifest = {
    sourceContractVersion: 2,
    identity: 'GATE14C_REVIEWED_SOURCE_V2',
    baseCommit: F3_BUILD_BASE,
    compilerVersion: '0.28.2',
    frozenSha256: F3_FROZEN_SHA256,
    f3InputContractSha256: INPUT_CONTRACT_SHA256,
    candidatePaths: F3_CANDIDATE_PATHS,
    files: records(files),
  };
  mkdirSync(path.dirname(destination), { recursive: true });
  const bytes = Buffer.from(JSON.stringify(manifest, null, 2) + '\n');
  writeFileSync(destination, bytes, { flag: 'wx' });
  return {
    status: 'REVIEW_SOURCE_FROZEN_NOT_ADOPTED',
    sourceSha256: sha(bytes),
    sourceFileCount: manifest.files.length,
  };
}
export function verifyF3BuildSource({
  repository = toolingRoot,
  sourceKind,
  sourceCommit,
  sourceManifest,
  sourceSha256,
  frozenFile,
}) {
  check(['COMMIT', 'REVIEW_CANDIDATE'].includes(sourceKind), 'STOP_EXPLICIT_SOURCE_KIND_REQUIRED');
  check(
    typeof sourceSha256 === 'string' && /^[a-f0-9]{64}$/.test(sourceSha256),
    'STOP_EXPLICIT_SOURCE_HASH_REQUIRED',
  );
  const bytes = readFileSync(sourceManifest);
  check(sha(bytes) === sourceSha256, 'STOP_SOURCE_MANIFEST_HASH_MISMATCH');
  const manifest = JSON.parse(bytes.toString());
  check(
    manifest.sourceContractVersion === 2 &&
      manifest.identity === 'GATE14C_REVIEWED_SOURCE_V2' &&
      manifest.baseCommit === F3_BUILD_BASE &&
      manifest.compilerVersion === '0.28.2' &&
      manifest.frozenSha256 === F3_FROZEN_SHA256 &&
      manifest.f3InputContractSha256 === INPUT_CONTRACT_SHA256 &&
      JSON.stringify(manifest.candidatePaths) === JSON.stringify(F3_CANDIDATE_PATHS),
    'STOP_SOURCE_CONTRACT_MISMATCH',
  );
  exactCommit(repository, sourceCommit);
  let files;
  if (sourceKind === 'REVIEW_CANDIDATE') files = candidateFiles(repository, sourceCommit);
  else {
    git(repository, ['merge-base', '--is-ancestor', F3_BUILD_BASE, sourceCommit]);
    const changed = git(repository, ['diff', '--name-only', '-z', F3_BUILD_BASE, sourceCommit])
      .toString()
      .split('\0')
      .filter(Boolean);
    check(
      changed.every((name) => F3_CANDIDATE_PATHS.includes(name)),
      'STOP_UNREVIEWED_COMMIT_CHANGE',
    );
    files = commitFiles(repository, sourceCommit);
  }
  check(
    JSON.stringify(records(files)) === JSON.stringify(manifest.files),
    'STOP_VERSIONED_SOURCE_CONTENT_MISMATCH',
  );
  check(
    files.has('scripts/gate-14c/build-f3-candidate.mjs') &&
      sha(readFileSync(fileURLToPath(import.meta.url))) ===
        sha(files.get('scripts/gate-14c/build-f3-candidate.mjs').bytes),
    'STOP_BUILDER_NOT_APPROVED',
  );
  verifyF3FrozenInputs(files, frozenFile);
  return { files, manifest, sourceKind, sourceCommit, sourceSha256 };
}
function allFiles(root, current = root) {
  return readdirSync(current, { withFileTypes: true })
    .flatMap((entry) => {
      const filename = path.join(current, entry.name);
      check(!entry.isSymbolicLink(), 'STOP_RUNTIME_SYMLINK');
      return entry.isDirectory()
        ? allFiles(root, filename)
        : [
            {
              path: path.relative(root, filename).replaceAll('\\', '/'),
              sha256: sha(readFileSync(filename)),
              bytes: lstatSync(filename).size,
            },
          ];
    })
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}
export function verifyF3Runtime(root) {
  const manifest = JSON.parse(readFileSync(path.join(root, 'RUNTIME_MANIFEST.json'), 'utf8'));
  const actual = allFiles(root).filter(
    (file) => !['RUNTIME_MANIFEST.json', 'RUNTIME_SHA256SUMS.txt'].includes(file.path),
  );
  check(
    JSON.stringify(actual) === JSON.stringify(manifest.files),
    'STOP_RUNTIME_MANIFEST_MISMATCH',
  );
  const sums = [
    ...actual,
    {
      path: 'RUNTIME_MANIFEST.json',
      sha256: sha(readFileSync(path.join(root, 'RUNTIME_MANIFEST.json'))),
    },
  ]
    .map((file) => `${file.sha256}  ${file.path}\n`)
    .join('');
  check(
    readFileSync(path.join(root, 'RUNTIME_SHA256SUMS.txt'), 'utf8') === sums,
    'STOP_RUNTIME_MANIFEST_MISMATCH',
  );
  return manifest;
}
export async function buildF3Candidate(options) {
  const repository = options.repository ?? toolingRoot;
  const out = externalNewPath(repository, options.output);
  const sourceOut = externalNewPath(repository, options.output + '.source');
  check(options.frozenFile, 'STOP_EXPLICIT_FROZEN_FILE_REQUIRED');
  const verified = verifyF3BuildSource({ ...options, repository });
  if (options.sourceKind === 'COMMIT')
    check(
      process.platform === 'linux' && process.arch === 'x64' && process.version === 'v24.21.0',
      'STOP_LOCKED_LINUX_TOOLCHAIN_REQUIRED',
    );
  const compilerRoot = options.compilerRoot ?? toolingRoot;
  check(
    sha(gitCandidateBytes(compilerRoot, 'pnpm-lock.yaml')) ===
      sha(verified.files.get('pnpm-lock.yaml').bytes),
    'STOP_COMPILER_LOCK_MISMATCH',
  );
  const esbuild = createRequire(import.meta.url)(
    path.join(compilerRoot, 'node_modules/.pnpm/esbuild@0.28.2/node_modules/esbuild/lib/main.js'),
  );
  check(esbuild.version === verified.manifest.compilerVersion, 'STOP_COMPILER_VERSION_MISMATCH');
  mkdirSync(sourceOut, { recursive: true });
  for (const [name, file] of verified.files) {
    const filename = path.join(sourceOut, name);
    mkdirSync(path.dirname(filename), { recursive: true });
    writeFileSync(filename, file.bytes);
  }
  const workspace = new Map(
    [...verified.files]
      .filter(([name]) => /^packages\/[^/]+\/package.json$/.test(name))
      .map(([name, file]) => {
        const pkg = JSON.parse(file.bytes.toString());
        return [
          pkg.name,
          {
            directory: path.dirname(name),
            exports: pkg.exports,
          },
        ];
      }),
  );
  mkdirSync(path.join(out, 'scripts/gate-14c'), { recursive: true });
  const result = await esbuild.build({
    absWorkingDir: sourceOut,
    entryPoints: ['scripts/gate-14c/f3-publication-cli.ts'],
    outfile: path.join(out, 'scripts/gate-14c/f3-publication.mjs'),
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node24',
    metafile: true,
    nodePaths: [path.join(compilerRoot, 'node_modules')],
    external: ['../../packages/database/scripts/migration-preflight.mjs'],
    plugins: [
      {
        name: 'versioned-cli-source',
        setup(build) {
          build.onResolve({ filter: /^server-only$/ }, () => ({
            path: 'server-only',
            namespace: 'cli-context',
          }));
          build.onLoad({ filter: /.*/, namespace: 'cli-context' }, () => ({
            contents: '',
            loader: 'js',
          }));
          build.onResolve({ filter: /^@answer-mystery\// }, (args) => {
            const [scope, name, ...subpath] = args.path.split('/');
            const pkg = workspace.get(`${scope}/${name}`);
            const key = subpath.length ? `./${subpath.join('/')}` : '.';
            const entry =
              typeof pkg?.exports === 'string' && key === '.' ? pkg.exports : pkg?.exports?.[key];
            check(pkg && typeof entry === 'string', 'STOP_UNDECLARED_WORKSPACE_IMPORT');
            const filename = path.resolve(sourceOut, pkg.directory, entry);
            check(
              verified.files.has(path.relative(sourceOut, filename).replaceAll('\\', '/')),
              'STOP_UNDECLARED_RUNTIME_SOURCE',
            );
            return { path: filename };
          });
        },
      },
    ],
    banner: {
      js: "import { createRequire as cliRequire } from 'node:module'; const require = cliRequire(import.meta.url);",
    },
  });
  const sourceManifest = Object.keys(result.metafile.inputs)
    .filter((name) => !name.includes('node_modules') && !name.startsWith('cli-context:'))
    .map((name) => {
      const relative = path
        .relative(sourceOut, path.resolve(sourceOut, name))
        .replaceAll('\\', '/');
      check(
        verified.files.has(relative) &&
          !relative.startsWith('tests/') &&
          !relative.startsWith('.env'),
        'STOP_UNDECLARED_RUNTIME_SOURCE',
      );
      return { path: relative, sha256: sha(verified.files.get(relative).bytes) };
    });
  const contract = verifyF3FrozenInputs(verified.files, options.frozenFile);
  const copy = (name) => {
    const filename = path.join(out, name);
    mkdirSync(path.dirname(filename), { recursive: true });
    writeFileSync(filename, verified.files.get(name).bytes);
  };
  for (const name of [
    ...contract.inputs.map((file) => file.path),
    ...[...verified.files.keys()].filter((name) => name.startsWith('packages/database/drizzle/')),
    'packages/database/schema-version.json',
    'packages/database/historical-migration-provenance.json',
    'packages/database/scripts/migration-preflight.mjs',
    'packages/database/scripts/migration-support.mjs',
  ])
    copy(name);
  writeFileSync(
    path.join(out, 'F3_PLANNED_PUBLICATION_SNAPSHOT.json'),
    readFileSync(options.frozenFile),
  );
  const cliSha256 = sha(readFileSync(path.join(out, 'scripts/gate-14c/f3-publication.mjs')));
  const provenance = {
    sourceContractVersion: 2,
    sourceKind: options.sourceKind,
    sourceCommit: options.sourceCommit,
    baselineCommit: F3_BUILD_BASE,
    reviewedSourceSha256: options.sourceSha256,
    sourceFileCount: verified.manifest.files.length,
    frozenSha256: F3_FROZEN_SHA256,
    compilerVersion: esbuild.version,
    buildPlatform: process.platform,
    buildArchitecture: process.arch,
    nodeVersion: process.version,
    sourceManifest,
    cliSha256,
    productionSecretsIncluded: false,
    deployed: false,
    productionAdoption:
      options.sourceKind === 'COMMIT'
        ? 'EXPLICIT_COMMIT_CONTENT_VERIFIED_ONLY_NOT_DEPLOYED'
        : 'PENDING_FORMAL_COMMIT',
  };
  writeFileSync(
    path.join(out, 'CANDIDATE_SOURCE_MANIFEST.json'),
    JSON.stringify(provenance, null, 2) + '\n',
  );
  writeFileSync(
    path.join(out, 'REVIEWED_SOURCE_MANIFEST.json'),
    readFileSync(options.sourceManifest),
  );
  const manifest = {
    status: 'BUILT',
    sourceKind: options.sourceKind,
    sourceCommit: options.sourceCommit,
    sourceSha256: options.sourceSha256,
    cliSha256,
    files: allFiles(out),
    disposableInitializerIncluded: false,
    productionSecretsIncluded: false,
  };
  writeFileSync(path.join(out, 'RUNTIME_MANIFEST.json'), JSON.stringify(manifest, null, 2) + '\n');
  writeFileSync(
    path.join(out, 'RUNTIME_SHA256SUMS.txt'),
    [
      ...manifest.files,
      {
        path: 'RUNTIME_MANIFEST.json',
        sha256: sha(readFileSync(path.join(out, 'RUNTIME_MANIFEST.json'))),
      },
    ]
      .map((file) => `${file.sha256}  ${file.path}\n`)
      .join(''),
  );
  verifyF3Runtime(out);
  return {
    status: 'BUILT_AND_VERIFIED',
    sourceKind: options.sourceKind,
    sourceCommit: options.sourceCommit,
    sourceSha256: options.sourceSha256,
    cliSha256,
    runtimeFiles: manifest.files.length,
    sourceFiles: sourceManifest.length,
    output: out,
    sourceMaterialization: sourceOut,
  };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const action = process.argv[2];
    const args = {};
    const names = [
      'repository',
      'source-kind',
      'source-commit',
      'source-manifest',
      'source-sha256',
      'frozen',
      'output',
      'compiler-root',
    ];
    for (let i = 3; i < process.argv.length; i += 2) {
      const name = process.argv[i]?.slice(2);
      check(
        process.argv[i]?.startsWith('--') &&
          names.includes(name) &&
          process.argv[i + 1] &&
          !Object.hasOwn(args, name),
        'STOP_ARGUMENTS',
      );
      args[name] = process.argv[i + 1];
    }
    const options = {
      repository: args.repository,
      sourceKind: args['source-kind'],
      sourceCommit: args['source-commit'],
      sourceManifest: args['source-manifest'],
      sourceSha256: args['source-sha256'],
      frozenFile: args.frozen,
      output: args.output,
      compilerRoot: args['compiler-root'],
    };
    check(['freeze', 'build'].includes(action), 'STOP_ARGUMENTS');
    console.log(
      JSON.stringify(
        action === 'freeze' ? freezeF3Source(options) : await buildF3Candidate(options),
      ),
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        status: 'STOP',
        code: /^STOP_[A-Z0-9_]+$/.test(error.message) ? error.message : 'STOP_BUILD_FAILED',
      }),
    );
    process.exitCode = 2;
  }
}
