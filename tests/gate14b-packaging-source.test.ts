import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  LOCKED_GIT_BASES,
  loadSourceContract,
  preparePackagingSource,
  verifyPreparedSource,
  type PackagingSchema,
} from '../scripts/gate-14b/prepare-packaging-source.mjs';

const repository = resolve('.');
const contractFile = join(repository, 'scripts/gate-14b/packaging-source-contract.json');
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const scratch = mkdtempSync(join(tmpdir(), 'gate14b-source-contract-'));
const prepared = (schema: string) => join(scratch, schema);
beforeAll(() => {
  for (const schema of ['schema17', 'schema18']) {
    preparePackagingSource({ repository, schema, output: prepared(schema) });
  }
}, 60000);
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

function changedContract(change: (contract: ReturnType<typeof JSON.parse>) => void) {
  const value = JSON.parse(readFileSync(contractFile, 'utf8'));
  change(value);
  const filename = join(scratch, 'changed-contract.json');
  writeFileSync(filename, JSON.stringify(value));
  return () => loadSourceContract(filename);
}
function mutateSource(schema: string, filename: string, action: (filename: string) => void) {
  const absolute = join(prepared(schema), filename);
  const prior = readFileSync(absolute);
  try {
    action(absolute);
    verifyPreparedSource({ root: prepared(schema), schema });
  } finally {
    writeFileSync(absolute, prior);
  }
}

describe('Gate14B fixed Git source preparation', () => {
  it.each(['schema17', 'schema18'] as PackagingSchema[])(
    '%s exports the exact locked Git source and generates both metadata files',
    (schema) => {
      const provenance = verifyPreparedSource({ root: prepared(schema), schema });
      expect(provenance.baselineCommit).toBe(LOCKED_GIT_BASES[schema]);
      expect(provenance.sourceFileCount).toBe(schema === 'schema17' ? 603 : 626);
      expect(existsSync(join(prepared(schema), 'source-provenance.json'))).toBe(true);
      const manifest = JSON.parse(
        readFileSync(join(prepared(schema), 'source-manifest.json'), 'utf8'),
      );
      expect(manifest.sourceManifestIdentity).toBe(provenance.sourceManifestIdentity);
      expect(manifest.files).toEqual(provenance.sourceFiles);
      expect(provenance.sourceFiles.some((file) => /^(review|evidence)\//.test(file.path))).toBe(
        false,
      );
    },
  );
  it('reconstructs identical bytes and identities from a bare Git repository without a working tree', () => {
    const bare = join(scratch, 'bare.git');
    expect(
      spawnSync('git', ['clone', '--quiet', '--bare', '--shared', repository, bare]).status,
    ).toBe(0);
    for (const schema of ['schema17', 'schema18']) {
      const repeated = preparePackagingSource({
        repository: bare,
        schema,
        output: prepared(schema + '-repeat'),
      });
      expect(readFileSync(join(prepared(schema), 'source-provenance.json'))).toEqual(
        readFileSync(join(prepared(schema + '-repeat'), 'source-provenance.json')),
      );
      expect(readFileSync(join(prepared(schema), 'source-manifest.json'))).toEqual(
        readFileSync(join(prepared(schema + '-repeat'), 'source-manifest.json')),
      );
      expect(repeated.sourceSnapshotSha256).toBe(
        verifyPreparedSource({ root: prepared(schema), schema }).sourceSnapshotSha256,
      );
    }
  }, 60000);
  it.each(['schema17', 'schema18'])(
    '%s includes Web, Studio, shared config, Gate14B and migration tooling',
    (schema) => {
      for (const filename of [
        'apps/client/app/_server/config.ts',
        'apps/studio/app/_server/config.ts',
        'apps/client/app/api/health/ready/route.ts',
        'apps/studio/app/api/studio/session/route.ts',
        'packages/application/src/index.ts',
        'packages/schemas/src/runtime-schema.ts',
        'packages/database/scripts/target-migration.mjs',
        'packages/database/historical-migration-provenance.json',
        'scripts/gate-14b/start-production-runtime.mjs',
        'scripts/gate-14b/production-runtime-contract.mjs',
      ])
        expect(existsSync(join(prepared(schema), filename))).toBe(true);
      if (schema === 'schema18')
        expect(
          existsSync(join(prepared(schema), 'apps/studio/app/api/studio/health/route.ts')),
        ).toBe(true);
      expect(readFileSync(join(prepared(schema), 'apps/studio/next.config.ts'), 'utf8')).toContain(
        "output: 'standalone'",
      );
    },
  );
  it('lets the formal builder prepare and directly verify its input', () => {
    const source = prepared('builder-source');
    const result = spawnSync(
      process.execPath,
      ['scripts/gate-14b/build-linux-runtime-release.mjs', '--verify-source'],
      {
        cwd: repository,
        encoding: 'utf8',
        env: {
          PATH: process.env.PATH,
          SystemRoot: process.env.SystemRoot,
          GATE14B_RELEASE_SCHEMA: '0018',
          GATE14B_RELEASE_SOURCE_DIR: source,
          GATE14B_RELEASE_OUTPUT_DIR: join(scratch, 'artifacts'),
          GATE14B_RELEASE_EVIDENCE_DIR: join(scratch, 'evidence'),
        },
      },
    );
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      status: 'PASS',
      schema: '0018',
      sourceIdentity: verifyPreparedSource({ root: prepared('schema18'), schema: 'schema18' })
        .sourceSnapshotSha256,
    });
  }, 30000);
  it('preserves accepted Git bases and database inputs with only the authorized Studio identity overlays', () => {
    const prior = spawnSync(
      'git',
      [
        'show',
        '658bcbd7e1d2a486c1b522378019890d04ccd445:scripts/gate-14b/packaging-source-contract.json',
      ],
      { cwd: repository, encoding: 'utf8' },
    );
    expect(prior.status, prior.stderr).toBe(0);
    const accepted = JSON.parse(prior.stdout);
    const current = loadSourceContract();
    for (const schema of ['schema17', 'schema18'] as PackagingSchema[]) {
      const target = current.targets[schema];
      expect(target.gitBase).toBe(accepted.targets[schema].gitBase);
      expect(target.baseFiles).toEqual(accepted.targets[schema].baseFiles);
      expect(target.baseManifestIdentity).toBe(accepted.targets[schema].baseManifestIdentity);
      expect(target.builderSchema).toBe(accepted.targets[schema].builderSchema);
      expect(target.sourceFileCount).toBe(
        accepted.targets[schema].sourceFileCount + (schema === 'schema17' ? 6 : 5),
      );
    }
    const hotfixPaths = [
      'apps/studio/app/_server/config.ts',
      'apps/studio/app/_server/http.ts',
      'apps/studio/app/api/studio/identity/route.ts',
      'apps/studio/app/api/studio/session/route.ts',
      'scripts/gate-14b/production-runtime-contract.mjs',
      'scripts/gate-14b/studio-operator-access.d.mts',
      'scripts/gate-14b/studio-operator-access.mjs',
      'scripts/gate-14b/studio-operator-gateway.d.mts',
      'scripts/gate-14b/studio-operator-gateway.mjs',
      'scripts/gate-14b/answer-mystery-studio-gateway.service.template',
    ];
    expect(current.overlays.filter((file) => !hotfixPaths.includes(file.path))).toEqual(
      accepted.overlays.filter((file: { path: string }) => !hotfixPaths.includes(file.path)),
    );
    for (const hotfixPath of hotfixPaths)
      expect(current.overlays.find((file) => file.path === hotfixPath)?.content).toBe(
        readFileSync(join(repository, hotfixPath), 'utf8'),
      );
    const source = verifyPreparedSource({ root: prepared('schema17'), schema: 'schema17' });
    expect(source.sourceSnapshotSha256).toBe(current.targets.schema17.sourceSnapshotSha256);
    expect(source.sourceSnapshotSha256).not.toBe(accepted.targets.schema17.sourceSnapshotSha256);
  });
  it('preserves accepted R2 inputs except the explicitly declared Studio identity overlays', () => {
    const paths = [
      'apps/client/app/[...slug]/page.tsx',
      'apps/client/app/_lib/use-published-guest-attempt.ts',
      'apps/client/app/_server/public-entry.ts',
      'apps/client/app/api/attempt/current/route.ts',
      'apps/client/app/api/public/catalog/route.ts',
      'apps/client/app/api/public/tests/[slug]/route.ts',
      'apps/client/app/closed-launch.tsx',
      'apps/client/app/page.tsx',
      'apps/studio/app/_server/config.ts',
      'apps/studio/app/_server/runtime.ts',
      'apps/studio/app/api/studio/identity/route.ts',
      'packages/application/src/index.ts',
      'packages/application/src/published-content-service.ts',
      'packages/application/src/studio-auth-service.ts',
      'packages/application/src/studio-identity.ts',
      'packages/database/src/postgres/studio-repositories.ts',
      'packages/domain/src/studio-authoring/contracts.ts',
      'packages/domain/src/studio-authoring/repositories.ts',
    ];
    const source = verifyPreparedSource({ root: prepared('schema18'), schema: 'schema18' });
    expect(source.baselineCommit).toBe('6c2447bd1c70134dd101e8009c896a7e4810f598');
    for (const filename of paths) {
      const committed = spawnSync('git', ['show', source.baselineCommit + ':' + filename], {
        cwd: repository,
      });
      expect(committed.status).toBe(0);
      const studioOverlay = [
        'apps/studio/app/_server/config.ts',
        'apps/studio/app/api/studio/identity/route.ts',
      ].includes(filename)
        ? loadSourceContract().overlays.find((file) => file.path === filename)
        : undefined;
      const expected = studioOverlay ? Buffer.from(studioOverlay.content) : committed.stdout;
      expect(readFileSync(join(prepared('schema18'), filename))).toEqual(expected);
      expect(source.sourceFiles.find((file) => file.path === filename)?.sha256).toBe(
        hash(expected),
      );
    }
  });
});

describe('Gate14B source admission fails closed', () => {
  it('rejects unknown schema without creating an output', () => {
    const output = prepared('unknown');
    expect(() => preparePackagingSource({ repository, schema: 'schema19', output })).toThrow(
      'UNKNOWN_PACKAGING_SCHEMA',
    );
    expect(existsSync(output)).toBe(false);
  });
  it('rejects a wrong exact Git base and branch aliases', () => {
    for (const gitBase of [LOCKED_GIT_BASES.schema18, 'HEAD', 'main']) {
      expect(() =>
        preparePackagingSource({
          repository,
          schema: 'schema17',
          output: prepared('wrong-base'),
          gitBase,
        }),
      ).toThrow('WRONG_GIT_BASE');
    }
    expect(
      changedContract((c) => {
        c.targets.schema17.gitBase = LOCKED_GIT_BASES.schema18;
      }),
    ).toThrow('WRONG_GIT_BASE');
    for (const gitBase of [
      'b23f3814ff8f16b4baf5c1d686e290a8182183d5',
      'HEAD',
      'codex/v1-gate14b-studio-production-productization',
    ]) {
      const output = prepared('old-schema18');
      expect(() =>
        preparePackagingSource({ repository, schema: 'schema18', output, gitBase }),
      ).toThrow('WRONG_GIT_BASE');
      expect(existsSync(output)).toBe(false);
    }
  });
  it('rejects missing Git objects instead of falling back to local source', () => {
    const empty = prepared('empty.git');
    expect(spawnSync('git', ['init', '--quiet', '--bare', empty]).status).toBe(0);
    expect(() =>
      preparePackagingSource({
        repository: empty,
        schema: 'schema17',
        output: prepared('missing-git'),
      }),
    ).toThrow('LOCKED_GIT_OBJECT_UNAVAILABLE');
  });
  it('rejects missing overlay payloads', () => {
    expect(
      changedContract((c) => {
        c.overlays.pop();
      }),
    ).toThrow('MISSING_OR_UNDECLARED_OVERLAY');
    expect(
      changedContract((c) => {
        delete c.overlays[0].content;
      }),
    ).toThrow('OVERLAY_PAYLOAD_HASH_MISMATCH');
  });
  it('rejects undeclared overlay input, wildcards and duplicate paths', () => {
    expect(
      changedContract((c) => {
        c.overlays.push({ ...c.overlays[0], path: 'unversioned.ts' });
      }),
    ).toThrow('MISSING_OR_UNDECLARED_OVERLAY');
    for (const path of ['../source.ts', 'C:/source.ts', 'review/helper.ts', '*', 'apps/*']) {
      expect(
        changedContract((c) => {
          c.overlays[0].path = path;
        }),
      ).toThrow();
    }
    expect(
      changedContract((c) => {
        c.overlays.push(c.overlays[0]);
      }),
    ).toThrow('INVALID_SOURCE_MANIFEST');
  });
  it('rejects overlay byte/hash divergence and fixed manifest drift', () => {
    expect(
      changedContract((c) => {
        c.overlays[0].content += '\n';
      }),
    ).toThrow('OVERLAY_PAYLOAD_HASH_MISMATCH');
    expect(
      changedContract((c) => {
        c.targets.schema18.sourceManifestIdentity = '0'.repeat(64);
      }),
    ).toThrow('FIXED_SOURCE_MANIFEST_MISMATCH');
    expect(
      changedContract((c) => {
        c.targets.schema18.baseFiles[0].gitBlob = '0'.repeat(40);
      }),
    ).toThrow('BASE_MANIFEST_IDENTITY_MISMATCH');
  });
  it.each(['schema17', 'schema18'])('%s rejects missing required runtime sources', (schema) => {
    expect(() =>
      mutateSource(schema, 'apps/studio/app/_server/runtime.ts', (filename) =>
        unlinkSync(filename),
      ),
    ).toThrow('MISSING_REQUIRED_RUNTIME_SOURCE');
  });
  it.each([
    'apps/client/app/_server/public-entry.ts',
    'apps/client/app/closed-launch.tsx',
    'apps/studio/app/_server/runtime.ts',
    'packages/application/src/studio-auth-service.ts',
    'packages/database/src/postgres/studio-repositories.ts',
    'packages/domain/src/studio-authoring/rbac.ts',
  ])('rejects a self-consistent schema18 manifest that omits %s', (filename) => {
    expect(
      changedContract((contract) => {
        const target = contract.targets.schema18;
        target.baseFiles = target.baseFiles.filter(
          (file: { path: string }) => file.path !== filename,
        );
        target.baseManifestIdentity = hash(Buffer.from(JSON.stringify(target.baseFiles)));
        const files = new Map<string, { path: string; bytes: number; sha256: string }>();
        for (const file of [...target.baseFiles, ...contract.overlays])
          files.set(file.path, { path: file.path, bytes: file.bytes, sha256: file.sha256 });
        const records = [...files.values()].sort((a, b) =>
          a.path < b.path ? -1 : a.path > b.path ? 1 : 0,
        );
        target.sourceFileCount = records.length;
        target.sourceManifestIdentity = hash(Buffer.from(JSON.stringify(records)));
        target.sourceSnapshotSha256 = hash(
          Buffer.from(records.map((file) => file.sha256 + '  ' + file.path + '\n').join('')),
        );
      }),
    ).toThrow('MISSING_REQUIRED_RUNTIME_SOURCE:' + filename);
  });
  it('rejects missing, wrong-schema or forged provenance', () => {
    expect(() =>
      mutateSource('schema18', 'source-provenance.json', (filename) => unlinkSync(filename)),
    ).toThrow('SOURCE_PROVENANCE_REQUIRED');
    for (const key of [
      'baselineCommit',
      'sourceSnapshotSha256',
      'schemaTarget',
      'packagingContractSha256',
    ]) {
      expect(() =>
        mutateSource('schema18', 'source-provenance.json', (filename) => {
          const value = JSON.parse(readFileSync(filename, 'utf8'));
          value[key] = 'forged';
          writeFileSync(filename, JSON.stringify(value));
        }),
      ).toThrow('SOURCE_PROVENANCE_MISMATCH');
    }
  });
  it('rejects source-byte drift even when the provenance was left intact', () => {
    expect(() =>
      mutateSource('schema18', 'apps/studio/app/_server/runtime.ts', (filename) =>
        writeFileSync(filename, 'export {}'),
      ),
    ).toThrow('SOURCE_FILE_HASH_MISMATCH');
  });
  it('rejects manually injected files including undeclared review helper inputs', () => {
    for (const relative of ['apps/studio/app/injected.ts', 'review/helper.py', 'manual-copy.txt']) {
      const filename = join(prepared('schema18'), relative);
      mkdirSync(resolve(filename, '..'), { recursive: true });
      writeFileSync(filename, 'unversioned');
      try {
        expect(() =>
          verifyPreparedSource({ root: prepared('schema18'), schema: 'schema18' }),
        ).toThrow('UNDECLARED_SOURCE_INPUT');
      } finally {
        rmSync(filename);
      }
    }
  });
  it('rejects a modified manifest, output reuse and cross-schema consumption', () => {
    expect(() =>
      mutateSource('schema18', 'source-manifest.json', (filename) => writeFileSync(filename, '{}')),
    ).toThrow('SOURCE_MANIFEST_MISMATCH');
    expect(() =>
      preparePackagingSource({ repository, schema: 'schema18', output: prepared('schema18') }),
    ).toThrow('SOURCE_OUTPUT_ALREADY_EXISTS');
    expect(() => verifyPreparedSource({ root: prepared('schema17'), schema: 'schema18' })).toThrow(
      'SOURCE_PROVENANCE_MISMATCH',
    );
  });
  it('has no dependency on the review preparation helper or the worktree snapshot collector', () => {
    for (const filename of ['prepare-packaging-source.mjs', 'build-linux-runtime-release.mjs']) {
      const source = readFileSync(join(repository, 'scripts/gate-14b', filename), 'utf8');
      expect(source).not.toMatch(
        /prepare-linux-sources\.py|captureSourceProvenance|WORKTREE_SNAPSHOT/,
      );
      expect(source).not.toMatch(/(?:import|readFileSync)\s*[^;\n]*review[\\/]/);
    }
    const contract = loadSourceContract();
    expect(contract.overlays.every((file) => hash(Buffer.from(file.content)) === file.sha256)).toBe(
      true,
    );
  });
});
