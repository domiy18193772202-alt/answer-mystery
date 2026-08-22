/* global structuredClone */

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const f2Root = join(here, '..');
const f1Root = join(f2Root, '..', 'gate-1a-f1');
const f1Source = JSON.parse(
  readFileSync(join(f1Root, 'answer-mystery-gate-1a-f1.pen'), 'utf8'),
);

const sourceResult = f1Source.children.find((node) => node.id === 'screen-04-result');
const sourceShare = f1Source.children.find((node) => node.id === 'screen-07-share-result');

if (!sourceResult || !sourceShare) {
  throw new Error('Gate 1A-F1 Result Reveal or Share Result source board is missing.');
}

let nodeSequence = 0;

function cloneWithFreshIds(source, prefix) {
  const cloned = structuredClone(source);
  const visit = (value) => {
    if (!value || typeof value !== 'object') return;
    if ('id' in value) {
      nodeSequence += 1;
      value.id = `${prefix}-${String(nodeSequence).padStart(5, '0')}`;
    }
    if (Array.isArray(value.children)) value.children.forEach(visit);
  };
  visit(cloned);
  return cloned;
}

function findByName(node, name) {
  if (node.name === name) return node;
  for (const child of node.children ?? []) {
    const found = findByName(child, name);
    if (found) return found;
  }
  return null;
}

function characterResult({ key, label, x }) {
  const board = cloneWithFreshIds(sourceResult, `f2-${key}-result`);
  board.name = `${label} / Result`;
  board.x = x;
  board.y = 0;
  const asset = findByName(board, 'Asset / Identity / Zhuge Liang / Result');
  if (!asset) throw new Error(`Missing Result asset slot for ${label}.`);
  asset.name = `Asset / ${label} / Result`;
  return board;
}

function characterShare({ key, label, x }) {
  const board = cloneWithFreshIds(sourceShare, `f2-${key}-share`);
  board.name = `${label} / Share`;
  board.x = x;
  board.y = 900;
  const asset = findByName(board, 'Asset / Identity / Zhuge Liang / Share');
  if (!asset) throw new Error(`Missing Share asset slot for ${label}.`);
  asset.name = `Asset / ${label} / Share`;
  return board;
}

const styles = [
  { key: 'style-a', label: '01 — Character Style A', xResult: 0, xShare: 0 },
  { key: 'style-b', label: '02 — Character Style B', xResult: 430, xShare: 1120 },
  { key: 'style-c', label: '03 — Character Style C', xResult: 860, xShare: 2240 },
];

const document = {
  version: '2.0',
  themes: structuredClone(f1Source.themes),
  variables: structuredClone(f1Source.variables),
  children: [
    ...styles.map(({ key, label, xResult }) =>
      characterResult({ key, label, x: xResult }),
    ),
    ...styles.map(({ key, label, xShare }) =>
      characterShare({ key, label: label.replace(/^0[1-3]/, (value) => String(Number(value) + 3).padStart(2, '0')), x: xShare }),
    ),
  ],
};

writeFileSync(
  join(f2Root, 'answer-mystery-gate-1a-f2.pen'),
  `${JSON.stringify(document, null, 2)}\n`,
  'utf8',
);
