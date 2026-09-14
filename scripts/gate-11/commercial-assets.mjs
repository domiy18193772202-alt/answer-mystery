import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectCommercialAssetWorkflow } from './commercial-asset-workflow.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const result = inspectCommercialAssetWorkflow(root);
const write = process.argv.includes('--write');

if (write) {
  for (const manifestPath of result.productionManifestPaths) {
    writeFileSync(manifestPath, result.expectedManifest, 'utf8');
  }
  const verified = inspectCommercialAssetWorkflow(root);
  console.log(JSON.stringify(verified.status, null, 2));
  if (!verified.status.ready) process.exitCode = 1;
} else {
  console.log(JSON.stringify(result.status, null, 2));
  if (!result.status.ready) process.exitCode = 1;
}
