import { access, copyFile, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';

const root = new URL('../../', import.meta.url);
const required = [
  'public/data/manifest.json', 'public/data/corpus.json.gz', 'public/data/sparse.json.gz',
  'public/data/vectors.f32.gz', 'public/data/claims.json.gz', 'public/model/model_quantized.onnx',
  'public/model/tokenizer.json', 'public/model/tokenizer_config.json', 'artifacts/benchmark.json',
];
try {
  await Promise.all(required.map(path => access(new URL(path, root))));
} catch (error) {
  console.error('Missing ' + error.path + '. Run npm run data.');
  process.exit(1);
}
// Ship embeddings only. Rankings are recomputed in the worker for every search.
const manifest = JSON.parse(await readFile(new URL('artifacts/reference/manifest.json', root)));
const queries = new URL('artifacts/reference/queries.f32.gz', root);
const vectors = gunzipSync(await readFile(queries));
const claims = gunzipSync(await readFile(new URL('public/data/claims.json.gz', root)));
for (const [name, bytes] of [['claims.json.gz', claims], ['queries.f32.gz', vectors]]) {
  assert.equal(createHash('sha256').update(bytes).digest('hex'), manifest.sha256[name],
    'Stale or corrupt reference input: ' + name);
}
assert.deepEqual(JSON.parse(claims).map(row => row.id), manifest.queryOrder);
assert.equal(vectors.length, manifest.queryOrder.length * manifest.dimensions * Float32Array.BYTES_PER_ELEMENT);
await copyFile(queries, new URL('public/data/queries.f32.gz', root));
await copyFile(new URL('LICENSE', root), new URL('public/licenses/SciFact-Search-Lab.txt', root));
await copyFile(new URL('artifacts/benchmark.json', root), new URL('public/data/benchmark.json', root));
