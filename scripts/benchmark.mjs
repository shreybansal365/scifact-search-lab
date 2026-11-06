import { readFile, writeFile } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { once } from 'node:events';
import { finished } from 'node:stream/promises';
import { cpus, platform, arch, totalmem } from 'node:os';
import { gunzipSync } from 'node:zlib';
import { BM25_B, BM25_K1, METHODS, RRF_DEPTH, RRF_K, fuse, rankDense, rankSparse } from '../src/ir.js';
import { evaluateRanking, RECALL_GRID } from '../src/metrics.js';

const root = new URL('../', import.meta.url);
const read = path => readFile(new URL(path, root));
const readJson = async path => JSON.parse(await read(path));
const readGzip = async path => gunzipSync(await read(path));
const writeJson = (path, value) => writeFile(new URL(path, root), JSON.stringify(value, null, 2) + '\n');
const [manifest, docs, claims, index, bytes, queryVectors] = await Promise.all([
  readJson('public/data/manifest.json'),
  readGzip('public/data/corpus.json.gz').then(JSON.parse),
  readGzip('public/data/claims.json.gz').then(JSON.parse),
  readGzip('public/data/sparse.json.gz').then(JSON.parse),
  readGzip('public/data/vectors.f32.gz'),
  readJson('.cache/query-vectors.json'),
]);
const vectorBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
const matrix = new Float32Array(vectorBuffer);
if (matrix.length !== docs.length * manifest.dimensions || index.count !== docs.length ||
    claims.length !== manifest.testQueries || queryVectors.length !== claims.length) {
  throw new Error('Inconsistent artifacts. Run npm run data.');
}
const ordinals = new Map(docs.map((doc, index) => [doc.id, index]));
const samples = Object.fromEntries(METHODS.map(({ id }) => [id, []]));
const timed = fn => {
  const start = performance.now();
  const result = fn();
  return [result, performance.now() - start];
};
const mean = values => values.reduce((total, value) => total + value, 0) / values.length;
const percentile = (values, pct) => [...values].sort((a, b) => a - b)[Math.ceil(values.length * pct) - 1];
const round = value => Number(value.toFixed(6));
const cases = [];
const trec = process.argv.includes('--trec')
  ? Object.fromEntries(METHODS.map(({ id }) => [id, createWriteStream(new URL('.cache/' + id + '.trec', root))]))
  : null;

// A few unmeasured passes allow V8 to optimize the scoring loops.
for (const [i, claim] of claims.slice(0, 12).entries()) {
  const bm25 = rankSparse(index, claim.text, 'bm25');
  rankSparse(index, claim.text, 'tfidf');
  fuse(bm25, rankDense(matrix, Float32Array.from(queryVectors[i].vector)));
}

for (const [i, claim] of claims.entries()) {
  const vector = queryVectors[i];
  if (vector.id !== claim.id || vector.vector.length !== manifest.dimensions) {
    throw new Error('Query vectors are out of order or have the wrong dimensions');
  }
  const relevant = new Set(claim.relevant.map(docId => ordinals.get(docId)));
  if (relevant.has(undefined)) throw new Error('Relevance judgment references unknown document');
  const [bm25, bmMs] = timed(() => rankSparse(index, claim.text, 'bm25'));
  const [tfidf, tfMs] = timed(() => rankSparse(index, claim.text, 'tfidf'));
  const [dense, dotMs] = timed(() => rankDense(matrix, Float32Array.from(vector.vector)));
  const [rrf, fusionMs] = timed(() => fuse(bm25, dense));
  const rankings = { bm25, tfidf, dense, rrf };
  const latency = { bm25: bmMs, tfidf: tfMs, dense: vector.encodeMs + dotMs, rrf: bmMs + vector.encodeMs + dotMs + fusionMs };
  const firstRelevant = {};
  const top = {};
  for (const { id } of METHODS) {
    const result = evaluateRanking(rankings[id], relevant);
    firstRelevant[id] = result.firstRelevant;
    top[id] = rankings[id].slice(0, 5).map(hit => docs[hit.doc].id);
    samples[id].push({ ...result, queryId: claim.id, latency: latency[id] });
    if (trec) {
      // A strictly decreasing score preserves the actual displayed order in trec_eval.
      const lines = rankings[id].map(({ doc }, rank) => claim.id + ' Q0 ' + docs[doc].id +
        ' ' + (rank + 1) + ' ' + (docs.length - rank) + ' ' + id + '\n').join('');
      if (!trec[id].write(lines)) await once(trec[id], 'drain');
    }
  }
  cases.push({ id: claim.id, text: claim.text, relevant: claim.relevant, firstRelevant, top });
}
if (trec) await Promise.all(Object.values(trec).map(stream => finished(stream.end())));

const results = Object.fromEntries(METHODS.map(({ id }) => {
  const rows = samples[id];
  return [id, {
    p10: round(mean(rows.map(row => row.p10))),
    recall100: round(mean(rows.map(row => row.recall100))),
    map: round(mean(rows.map(row => row.ap))),
    ndcg10: round(mean(rows.map(row => row.ndcg10))),
    p50Ms: round(percentile(rows.map(row => row.latency), 0.5)),
    p95Ms: round(percentile(rows.map(row => row.latency), 0.95)),
    precision: RECALL_GRID.map((_, i) => round(mean(rows.map(row => row.precisionAtRecall[i])))),
  }];
}));
const lengths = docs.map(doc => doc.text.trim().split(/\s+/).length);
const benchmark = {
  schemaVersion: 1,
  ...manifest,
  vocabulary: Object.keys(index.terms).length,
  meanIndexLength: round(index.meanLength),
  abstractWords: { p10: percentile(lengths, 0.1), p50: percentile(lengths, 0.5), p90: percentile(lengths, 0.9) },
  relevantCounts: Object.fromEntries([...new Set(claims.map(claim => claim.relevant.length))].sort((a, b) => a - b)
    .map(n => [n, claims.filter(claim => claim.relevant.length === n).length])),
  configs: { bm25K1: BM25_K1, bm25B: BM25_B, rrfK: RRF_K, rrfDepth: RRF_DEPTH },
  timing: { processor: cpus()[0].model.trim(), platform: platform() + ' ' + arch(), ramGiB: totalmem() / 2 ** 30,
    node: process.version, includes: 'Warm query preparation, encoding (dense and hybrid), scoring, sorting, and fusion. Excludes downloads, rendering, and index construction.' },
  measuredOn: new Date().toISOString().slice(0, 10),
  recall: RECALL_GRID, results,
};
await Promise.all([
  writeJson('artifacts/benchmark.json', benchmark),
  writeJson('public/data/benchmark.json', benchmark),
  writeJson('.cache/cases.json', cases),
  writeFile(new URL('artifacts/per-query.csv', root),
    'method,query_id,precision_at_10,recall_at_100,average_precision,ndcg_at_10,first_relevant_rank,latency_ms\n' +
    METHODS.flatMap(({ id }) => samples[id].map(row => [id, row.queryId, row.p10, row.recall100, row.ap,
      row.ndcg10, row.firstRelevant ?? '', round(row.latency)].join(','))).join('\n') + '\n'),
]);
console.table(results);
