/* global process, console */

import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const openPencilNodeModules =
  'C:\\Users\\未卜\\AppData\\Roaming\\npm\\node_modules\\@open-pencil\\cli\\node_modules';
const coreRoot = path.join(openPencilNodeModules, '@open-pencil', 'core');

const sourceFile = path.resolve(process.argv[2] ?? 'answer-mystery-gate-1a-f2.fig');
const outputDir = path.resolve(process.argv[3] ?? '.');
const hideText = process.env.OPENPENCIL_HIDE_TEXT === '1';

const boardExports = [
  ['01 — Character Style A / Result', '01-character-style-a-result.png'],
  ['02 — Character Style B / Result', '02-character-style-b-result.png'],
  ['03 — Character Style C / Result', '03-character-style-c-result.png'],
  ['04 — Character Style A / Share', '04-character-style-a-share.png'],
  ['05 — Character Style B / Share', '05-character-style-b-share.png'],
  ['06 — Character Style C / Share', '06-character-style-c-share.png'],
  ['07 — Character System / Six Roles', '07-character-system-six-roles.png'],
  ['08 — Character System / Cross World', '08-character-system-cross-world.png'],
  ['09 — Result Reveal / Silhouette Candidate', '09-result-reveal-silhouette-candidate.png'],
  ['10 — Share Result / Silhouette Candidate', '10-share-result-silhouette-candidate.png'],
  ['12 — Logo Direction A', '12-logo-direction-a.png'],
  ['13 — Logo Direction B', '13-logo-direction-b.png'],
  ['14 — Logo Direction C', '14-logo-direction-c.png'],
  ['15 — Character System Spec', '15-character-system-spec.png'],
];

const importLocal = (relativePath) =>
  import(pathToFileURL(path.join(coreRoot, 'dist', relativePath)).href);

const { BUILTIN_IO_FORMATS, IORegistry, renderNodesToImage } = await importLocal(
  path.join('io', 'index.js'),
);
const { computeAllLayouts } = await importLocal('layout.js');
const { SkiaRenderer } = await importLocal(path.join('canvas', 'renderer.js'));
const { fontManager } = await importLocal(path.join('text', 'fonts.js'));

const canvasKitModule = path.join(
  openPencilNodeModules,
  'canvaskit-wasm',
  'bin',
  'full',
  'canvaskit.js',
);
const canvasKitWasm = path.join(
  openPencilNodeModules,
  'canvaskit-wasm',
  'bin',
  'full',
  'canvaskit.wasm',
);
const CanvasKitInit = (await import(pathToFileURL(canvasKitModule).href)).default;
const canvasKit = await CanvasKitInit({ locateFile: () => canvasKitWasm });

const registry = new IORegistry(BUILTIN_IO_FORMATS);
const bytes = new Uint8Array(await readFile(sourceFile));
const { graph } = await registry.readDocument({ name: sourceFile, data: bytes });
computeAllLayouts(graph);

const page = graph.getPages()[0];
if (!page) throw new Error('The design source contains no page.');

const findBoard = (name) =>
  graph
    .getChildren(page.id)
    .find((node) => node?.name === name);

const surface = canvasKit.MakeSurface(1, 1);
if (!surface) throw new Error('CanvasKit could not create a render surface.');

const renderer = new SkiaRenderer(canvasKit, surface);
renderer.viewportWidth = 1;
renderer.viewportHeight = 1;
renderer.dpr = 1;
if (!hideText) {
  await renderer.loadFonts();

  const asArrayBuffer = (buffer) =>
    buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);

  const fontAliases = [
    ['Inter', 'Regular', path.join(coreRoot, 'assets', 'Inter-Regular.ttf')],
    ['Inter', 'Medium', path.join(coreRoot, 'assets', 'Inter-Medium.ttf')],
    ['Inter', 'SemiBold', path.join(coreRoot, 'assets', 'Inter-SemiBold.ttf')],
    ['Inter', 'Bold', path.join(coreRoot, 'assets', 'Inter-Bold.ttf')],
  ];

  for (const [family, style, fontPath] of fontAliases) {
    const fontBytes = await readFile(fontPath);
    fontManager.markLoaded(family, style, asArrayBuffer(fontBytes));
  }
}
await mkdir(outputDir, { recursive: true });

for (const [boardName, fileName] of boardExports) {
  const board = findBoard(boardName);
  if (!board) throw new Error(`Missing board: ${boardName}`);

  const hiddenTextNodes = [];
  if (hideText) {
    const hideTextBelow = (node) => {
      if (node.type === 'TEXT') {
        hiddenTextNodes.push([node, node.visible]);
        node.visible = false;
      }
      for (const childId of node.childIds ?? []) {
        const child = graph.getNode(childId);
        if (child) hideTextBelow(child);
      }
    };
    hideTextBelow(board);
  }

  renderer.invalidateAllPictures();
  const restoreTextMeasurer = hideText
    ? () => {}
    : await renderer.prepareForExport(graph, page.id, [board.id]);
  try {
    const rendered = renderNodesToImage(canvasKit, renderer, graph, page.id, [board.id], {
      scale: 1,
      format: 'PNG',
      quality: 100,
    });
    if (!rendered) throw new Error(`OpenPencil returned no pixels for ${boardName}.`);
    const outputFile = path.join(outputDir, fileName);
    await writeFile(outputFile, rendered);
    console.log(`${board.id}\t${fileName}\t${rendered.byteLength} bytes`);
  } finally {
    restoreTextMeasurer();
    for (const [node, visible] of hiddenTextNodes) node.visible = visible;
  }
}

renderer.destroy();
