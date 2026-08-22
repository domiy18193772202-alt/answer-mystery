/* global Bun, figma, console */

const bindings = [
  {
    path: 'assets/character-styles/zhuge-liang-style-a-editorial-shadowcut.png',
    boards: ['01 — Character Style A / Result', '04 — Character Style A / Share'],
    assetPrefix: 'Asset / Character Style A',
    scaleMode: 'FILL',
  },
  {
    path: 'assets/character-styles/zhuge-liang-style-b-luminous-relief.png',
    boards: ['02 — Character Style B / Result', '05 — Character Style B / Share'],
    assetPrefix: 'Asset / Character Style B',
    scaleMode: 'FILL',
  },
  {
    path: 'assets/character-styles/zhuge-liang-style-c-mineral-ink.png',
    boards: ['03 — Character Style C / Result', '06 — Character Style C / Share'],
    assetPrefix: 'Asset / Character Style C',
    scaleMode: 'FILL',
  },
  {
    path: 'assets/character-styles/zhuge-liang-style-b-luminous-relief.png',
    boards: ['09 — Result Reveal / Silhouette Candidate', '10 — Share Result / Silhouette Candidate'],
    assetPrefix: 'Asset / Character Recommended',
    scaleMode: 'FILL',
  },
  {
    path: 'assets/character-system/six-roles-luminous-relief.png',
    boards: ['07 — Character System / Six Roles'],
    assetPrefix: 'Asset / Character System / Six Roles',
    scaleMode: 'FILL',
  },
  {
    path: 'assets/character-styles/zhuge-liang-style-b-luminous-relief.png',
    boards: ['08 — Character System / Cross World'],
    assetPrefix: 'Asset / Character Cross World / Zhuge Liang',
    scaleMode: 'FILL',
  },
  {
    path: 'assets/character-system/athena-luminous-relief.png',
    boards: ['08 — Character System / Cross World'],
    assetPrefix: 'Asset / Character Cross World / Athena',
    scaleMode: 'FILL',
  },
  {
    path: 'assets/character-system/tactical-mage-luminous-relief.png',
    boards: ['08 — Character System / Cross World'],
    assetPrefix: 'Asset / Character Cross World / Tactical Mage',
    scaleMode: 'FILL',
  },
  {
    path: 'assets/logo/logo-direction-a-mark.png',
    boards: ['12 — Logo Direction A'],
    assetPrefix: 'Asset / Logo / A',
    scaleMode: 'FIT',
  },
  {
    path: 'assets/logo/logo-direction-b-mark.png',
    boards: ['13 — Logo Direction B'],
    assetPrefix: 'Asset / Logo / B',
    scaleMode: 'FIT',
  },
  {
    path: 'assets/logo/logo-direction-c-mark.png',
    boards: ['14 — Logo Direction C'],
    assetPrefix: 'Asset / Logo / C',
    scaleMode: 'FIT',
  },
];

const report = [];

for (const binding of bindings) {
  const bytes = new Uint8Array(await Bun.file(binding.path).arrayBuffer());
  const image = figma.createImage(bytes);
  let matched = 0;

  for (const boardName of binding.boards) {
    const board = figma.currentPage.findOne((node) => node.name === boardName);
    if (!board || !('findAll' in board)) continue;
    const assets = board.findAll(
      (node) => node.name.startsWith(binding.assetPrefix) && 'fills' in node,
    );
    for (const asset of assets) {
      asset.fills = [{ type: 'IMAGE', scaleMode: binding.scaleMode, imageHash: image.hash }];
      matched += 1;
    }
  }

  report.push({ path: binding.path, boards: binding.boards.length, matched });
}

console.log(JSON.stringify(report));
