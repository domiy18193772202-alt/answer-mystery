import { readFileSync } from 'node:fs';
import { copySourceSnapshot } from './release-support.mjs';

const [source, target, input] = process.argv.slice(2);
if (!source || !target || !input) throw new Error('Pass source, target, and provenance JSON');
const provenance = JSON.parse(readFileSync(input, 'utf8'));
copySourceSnapshot(source, target, provenance);
console.log(`SOURCE_SNAPSHOT_COPY=PASS files=${provenance.sourceFiles.length}`);
