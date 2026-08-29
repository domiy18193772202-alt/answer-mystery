import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { basename } from 'node:path';
const review = new URL('../../review/gate-7-world-character-rebuild-mega/', import.meta.url);
const generated = JSON.parse(await readFile(new URL('art-generation.json', review), 'utf8'));
const official = JSON.parse(
  await readFile(new URL('honor-of-kings-source-registry.json', review), 'utf8'),
);
const assets = [
  ...generated.map(({ id, sourcePath, prompt, ...asset }) => ({
    id,
    ...asset,
    generatedImageId: basename(sourcePath.replaceAll('\\', '/')),
    prompt,
    mode: 'original-generated',
  })),
  ...official.map(({ id, ...asset }) => ({
    id: `hok-${id}`,
    ...asset,
    mode: 'official-fan-creation-guideline',
  })),
].sort((a, b) => a.id.localeCompare(b.id));
const directory = new URL('../../content-packs/gate-7/', import.meta.url);
await mkdir(directory, { recursive: true });
await writeFile(new URL('source-assets.json', directory), JSON.stringify(assets, null, 2) + '\n');
console.log(
  JSON.stringify({ assets: assets.length, originals: generated.length, official: official.length }),
);
