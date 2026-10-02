import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { captureSourceProvenance, writeJson } from './release-support.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const output = process.argv[2];
if (!output) throw new Error('Pass an output JSON path');
const provenance = captureSourceProvenance(root);
writeJson(path.resolve(output), provenance);
console.log(
  JSON.stringify(
    {
      baselineCommit: provenance.baselineCommit,
      branch: provenance.branch,
      trackedDiffSha256: provenance.trackedDiffSha256,
      sourceSnapshotSha256: provenance.sourceSnapshotSha256,
      sourceFileCount: provenance.sourceFiles.length,
      untrackedProductionSourceCount: provenance.untrackedProductionSourceManifest.length,
    },
    null,
    2,
  ),
);
