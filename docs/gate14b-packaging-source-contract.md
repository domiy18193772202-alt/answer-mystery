# Gate14B dual-schema packaging source contract

The versioned preparation entrypoint is `scripts/gate-14b/prepare-packaging-source.mjs`.
It reads exact Git objects and `scripts/gate-14b/packaging-source-contract.json`.
It never captures the current working tree, reads review evidence, or copies a pre-existing source tree.
New tooling and the contract are engineering candidates until Human Review and a separately authorized exact commit.

| Target   | Exact Git base                           | Purpose                                          |
| -------- | ---------------------------------------- | ------------------------------------------------ |
| schema17 | f70c364b2d85ae12f360a1b92488e3829a85cf27 | Gate14A recovery Web and compatible Studio entry |
| schema18 | 6c2447bd1c70134dd101e8009c896a7e4810f598 | Gate14B R2 Web and Studio production runtime     |

The JSON contract contains two complete, sorted base manifests with Git blob IDs, modes, sizes and SHA256 values.
It fixes every input path individually. Preparation requires Git and Node.js, and works with a relocated or bare Git repository.
There are no path wildcards or machine paths in the contract.

Eighteen shared overlay payloads are embedded as UTF-8 text with exact byte sizes and SHA256 values.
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
Recovery Web requires `ANSWER_MYSTERY_RECOVERY_MODE=SCHEMA17` and
`ANSWER_MYSTERY_RECOVERY_DATABASE_PORT=5433` to connect to the temporary recovery instance.
This exception applies only to the schema0017 client wrapper using `SELF_HOSTED_SAME_HOST`,
the app database role and the exact loopback host `127.0.0.1`. The actual URL must use
the declared port 5433 or canonical port 5432 after the controlled rollback switch.
The declaration cannot authorize another host or port, schema0018, Studio or migration tooling.
All remaining production configuration and database checks still apply. Normal production
runtime and the formal migration URL contract retain their canonical 5432 restriction.

Recovery Studio requires `STUDIO_RECOVERY_MODE=READ_ONLY`; its locked identity capability remains explicitly not ready.
Schema18 production requires the formal signed gateway identity configuration.

Phase2B-R3 refreshes schema18's complete Git base manifest to the accepted R2 commit.
Its 619 source files include the exact committed bytes of all eighteen R2 runtime changes,
including public-entry admission, closed launch, bootstrap, its permanent seal and current-role session authorization.
Schema18 admission also requires those production entrypoints and their governance/RBAC dependencies,
even if a forged reduced manifest has internally consistent hashes.
The three existing Next production overlays remain intentional; the other twelve overlays match the accepted Git bytes.
At the R3 checkpoint, the schema17 target, all fifteen overlay payloads and its 595-file source identity remained unchanged:
`9419ea229a15c9666eb044cca09ee7631d070addcba4c6345d1bd08e3312b4e0`.
The shared contract file and preparer hashes in generated provenance change to record this reviewed tooling revision;
that provenance change does not change schema17's source bytes or its recovery capability.

The authorized schema17 recovery port hotfix changes only the runtime contract overlay.
Both fixed Git bases, every base file and all migration/schema inputs remain unchanged;
the shared overlay and source identities are regenerated to record the new contract bytes.
That first port hotfix retained 595 schema17 source files. Its artifact carries its new source identity
and full archive manifest rather than claiming byte identity with the earlier recovery artifact.

The recovery startup compatibility fix uses one shared port contract in the wrapper and
client configuration. The client binds its schema argument to the compiled database
`schema-version.json`; environment variables cannot assert a different catalog. The
instrumentation hook, readiness and reconnect paths all reuse that client configuration.
The shared migration validator receives only a canonical validation URL copy and keeps
its original 5432 restriction; the actual recovery connection URL remains 5433.
The client config overlay and shared contract/declaration are explicit versioned inputs.
The two new helper files bring the source counts to 597 (schema17) and 621 (schema18),
while all fixed Git base files and database semantics remain unchanged.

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

The directly authorized Studio identity enablement adds explicit Studio config/HTTP/cookie
overlays plus the SSH operator gateway, access helper/declaration and service template.
The resulting source counts are603 (schema17) and626 (schema18); the fixed Git bases and
all database migration/schema inputs remain unchanged. The builder includes the gateway
and shared access helper without any signing key. Deployment selects only the new Studio
and gateway entry points; the accepted running Web artifact stays in place.
