/* global process, console */

import { readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const OPENPENCIL_NODE_MODULES =
  "C:\\Users\\未卜\\AppData\\Roaming\\npm\\node_modules\\@open-pencil\\cli\\node_modules";
const CORE_ROOT = path.join(OPENPENCIL_NODE_MODULES, "@open-pencil", "core");

const sourceFile = path.resolve(process.argv[2] ?? "answer-mystery-gate-1a-f1.fig");
const outputDir = path.resolve(process.argv[3] ?? ".");

const boardExports = [
  ["0:4", "01-home.png"],
  ["0:37", "02-world-entry.png"],
  ["0:58", "03-question.png"],
  ["0:97", "04-result-reveal.png"],
  ["0:129", "05-my-mystery.png"],
  ["0:179", "06-multi-world.png"],
  ["0:213", "07-share-result.png"],
  ["0:232", "08-design-system.png"],
];

const importLocal = (relativePath) =>
  import(pathToFileURL(path.join(CORE_ROOT, "dist", relativePath)).href);

const { BUILTIN_IO_FORMATS, IORegistry, renderNodesToImage } = await importLocal(
  path.join("io", "index.js"),
);
const { computeAllLayouts } = await importLocal("layout.js");
const { SkiaRenderer } = await importLocal(path.join("canvas", "renderer.js"));

const canvasKitModule = path.join(
  OPENPENCIL_NODE_MODULES,
  "canvaskit-wasm",
  "bin",
  "full",
  "canvaskit.js",
);
const canvasKitWasm = path.join(
  OPENPENCIL_NODE_MODULES,
  "canvaskit-wasm",
  "bin",
  "full",
  "canvaskit.wasm",
);
const CanvasKitInit = (await import(pathToFileURL(canvasKitModule).href)).default;
const canvasKit = await CanvasKitInit({ locateFile: () => canvasKitWasm });

const registry = new IORegistry(BUILTIN_IO_FORMATS);
const bytes = new Uint8Array(await readFile(sourceFile));
const { graph } = await registry.readDocument({ name: sourceFile, data: bytes });
computeAllLayouts(graph);

const page = graph.getPages()[0];
if (!page) throw new Error("The design source contains no page.");

const surface = canvasKit.MakeSurface(1, 1);
if (!surface) throw new Error("CanvasKit could not create a render surface.");

const renderer = new SkiaRenderer(canvasKit, surface);
renderer.viewportWidth = 1;
renderer.viewportHeight = 1;
renderer.dpr = 1;
await renderer.loadFonts();

await mkdir(outputDir, { recursive: true });

for (const [nodeId, fileName] of boardExports) {
  if (!graph.getNode(nodeId)) throw new Error(`Missing board ${nodeId}.`);

  renderer.invalidateAllPictures();
  const restoreTextMeasurer = await renderer.prepareForExport(graph, page.id, [nodeId]);
  try {
    const rendered = renderNodesToImage(
      canvasKit,
      renderer,
      graph,
      page.id,
      [nodeId],
      { scale: 1, format: "PNG", quality: 100 },
    );
    if (!rendered) throw new Error(`OpenPencil returned no pixels for ${nodeId}.`);
    const outputFile = path.join(outputDir, fileName);
    await writeFile(outputFile, rendered);
    console.log(`${nodeId}\t${fileName}\t${rendered.byteLength} bytes`);
  } finally {
    restoreTextMeasurer();
  }
}

renderer.destroy();
