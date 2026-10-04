# Gate14B dual-schema packaging source contract

The versioned preparation entrypoint is `scripts/gate-14b/prepare-packaging-source.mjs`.
It reads exact Git objects and `scripts/gate-14b/packaging-source-contract.json`.
It never captures the current working tree, reads review evidence, or copies a pre-existing source tree.
New tooling and the contract are engineering candidates until Human Review and a separately authorized exact commit.

| Target   | Exact Git base                           | Purpose                                          |
| -------- | ---------------------------------------- | ------------------------------------------------ |
| schema17 | f70c364b2d85ae12f360a1b92488e3829a85cf27 | Gate14A recovery Web and compatible Studio entry |
| schema18 | b23f3814ff8f16b4baf5c1d686e290a8182183d5 | Gate14B Web and Studio production runtime        |

The JSON contract contains two complete, sorted base manifests with Git blob IDs, modes, sizes and SHA256 values.
It fixes every input path individually. Preparation requires Git and Node.js, and works with a relocated or bare Git repository.
There are no path wildcards or machine paths in the contract.

Fifteen shared overlay payloads are embedded as UTF-8 text with exact byte sizes and SHA256 values.
They provide the reviewed migration admission/tooling and declarations, historical migration provenance,
the Gate14B production wrapper/configuration contract and service template, Studio standalone output,
and production type paths in both apps' `next-env.d.ts`.
Embedding these small tooling payloads makes the recipe self-contained while the candidate is awaiting commit;
preparation does not read the corresponding dirty or untracked runtime files.
Changes to a payload require an explicit contract update, new identities, tests and review.
Historical migration SQL is always taken directly from the locked Git base and is never overlaid.

The overlay path set is identical for both targets. The schema17 base has its original schema17 catalog,
application and Studio identity behavior; schema18 has its schema18 catalog and formal Studio health/identity implementation.
The contract records each overlay's original base hash, or absence, in the generated provenance.
Recovery Studio requires `STUDIO_RECOVERY_MODE=READ_ONLY`; its locked identity capability remains explicitly not ready.
Schema18 production requires the formal signed gateway identity configuration.

```sh
node scripts/gate-14b/prepare-packaging-source.mjs \
  --repository /path/to/repository-or-bare.git \
  --schema schema17 --output /path/to/new-schema17-source
```

The output directory must not exist. All Git objects, base identities, overlay bytes and required runtime paths are checked before writing.
Preparation generates `source-manifest.json` and `source-provenance.json` automatically.
They bind the target, exact base, contract version/hash, overlay identity, source manifest identity,
file count, deterministic source digest, lockfile hash, and builder/preparer hashes.
Neither metadata file contains timestamps or local paths.
Identical Git objects and the same tooling/contract produce identical source bytes and metadata on Windows and Linux.

The Linux builder prepares a missing source directory automatically and verifies an existing prepared directory against the shipped contract:

```sh
GATE14B_RELEASE_SCHEMA=0018 \
GATE14B_RELEASE_SOURCE_DIR=/path/to/new-schema18-source \
GATE14B_RELEASE_OUTPUT_DIR=/path/to/new-artifacts \
GATE14B_RELEASE_EVIDENCE_DIR=/path/to/new-receipts \
node scripts/gate-14b/build-linux-runtime-release.mjs
```

The builder requires Linux x64, Node v24.21.0 and pnpm 11.19.0, checks the secret-free build environment,
installs the frozen dependency lock, builds Web and Studio, rechecks the source contract, and verifies archive contents after extraction.
Artifact assembly happens outside the prepared source.
`--verify-source` performs the same source admission without installing dependencies or building an artifact.
Schema18 also emits independent immutable TARGET0017 and TARGET0018 migration payloads.

Verification compares the full input file set and all file bytes with the fixed contract.
Missing files, unknown targets, base mismatch, overlay omissions/additions, manifest/provenance drift,
manual files, unsafe paths and source symlinks are rejected.
During a build only the declared dependency directories, app `.next` directories and TypeScript cache files are treated as generated outputs.
Unrelated review/evidence inputs cannot be admitted.
Runtime artifact SHA256 values may differ between rebuilds; the fixed source digest and provenance are deterministic.

Run direct tests with `pnpm exec vitest run tests/gate14b-packaging-source.test.ts`.
The Linux artifact and PostgreSQL rehearsals remain separate evidence requirements.
Passing these checks does not authorize production access, publication, deployment, staging or commit.
