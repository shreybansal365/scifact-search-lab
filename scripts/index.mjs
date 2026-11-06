import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';
import { buildIndex } from '../src/ir.js';

const data = new URL('../public/data/', import.meta.url);
const documents = JSON.parse(gunzipSync(await readFile(new URL('corpus.json.gz', data))));
const start = performance.now();
const index = buildIndex(documents);
await writeFile(new URL('sparse.json.gz', data), gzipSync(JSON.stringify(index), { level: 6 }));
console.log('Indexed ' + index.count + ' abstracts and ' + Object.keys(index.terms).length +
  ' unique terms in ' + ((performance.now() - start) / 1000).toFixed(1) + ' s.');
