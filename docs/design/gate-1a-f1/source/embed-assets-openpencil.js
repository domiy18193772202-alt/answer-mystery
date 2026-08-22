/* global Bun, figma, console */

const assetBindings = [
  {
    path: 'assets/world-three-kingdoms-threshold.png',
    nodes: [
      'Asset / Three Kingdoms / Home Hero',
      'Asset / Three Kingdoms / World Entry',
      'Asset / Three Kingdoms / Question Atmosphere',
      'Asset / Three Kingdoms / Multi World',
    ],
  },
  {
    path: 'assets/world-greek-threshold.png',
    nodes: [
      'Asset / Greek / Home Recommendation',
      'Asset / Greek / Multi World',
    ],
  },
  {
    path: 'assets/world-rpg-threshold.png',
    nodes: ['Asset / RPG / Multi World'],
  },
  {
    path: 'assets/identity-zhuge-liang.png',
    nodes: [
      'Asset / Identity / Zhuge Liang / Result',
      'Asset / Identity / Zhuge Liang / Share',
    ],
  },
];

const report = [];

for (const binding of assetBindings) {
  const bytes = new Uint8Array(await Bun.file(binding.path).arrayBuffer());
  const image = figma.createImage(bytes);
  const matched = figma.currentPage.findAll((node) => binding.nodes.includes(node.name));

  for (const node of matched) {
    if ('fills' in node) {
      node.fills = [{ type: 'IMAGE', scaleMode: 'FILL', imageHash: image.hash }];
    }
  }

  report.push({ path: binding.path, expected: binding.nodes.length, matched: matched.length });
}

console.log(JSON.stringify(report));
