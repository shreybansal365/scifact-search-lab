import { readGzip, readGzipJson } from './assets.js';
import { fuse, rankDense, rankSparse } from './ir.js';

let indexPromise;
let matrixPromise;
let encoderPromise;

function getIndex(root) {
  indexPromise ??= readGzipJson(new URL('data/sparse.json.gz', root).href).catch(error => {
    indexPromise = undefined;
    throw error;
  });
  return indexPromise;
}

async function semantic(root, text) {
  matrixPromise ??= readGzip(new URL('data/vectors.f32.gz', root).href).then(bytes => new Float32Array(bytes)).catch(error => {
    matrixPromise = undefined;
    throw error;
  });
  encoderPromise ??= import('./encoder.js').then(module => module.createEncoder(root)).catch(error => {
    encoderPromise = undefined;
    throw error;
  });
  const [matrix, encode] = await Promise.all([matrixPromise, encoderPromise]);
  return rankDense(matrix, await encode(text));
}

self.addEventListener('message', async ({ data: { id, root, text, method } }) => {
  const send = (type, payload) => self.postMessage({ id, type, ...payload });
  try {
    const needsDense = ['dense', 'rrf', 'compare'].includes(method);
    if (needsDense && !encoderPromise) send('status', { message: 'Loading the semantic model for this device…' });
    const [index, dense] = await Promise.all([
      method === 'dense' ? null : getIndex(root),
      needsDense ? semantic(root, text) : null,
    ]);
    const rankings = {};
    if (method === 'bm25' || method === 'rrf' || method === 'compare') rankings.bm25 = rankSparse(index, text, 'bm25');
    if (method === 'tfidf' || method === 'compare') rankings.tfidf = rankSparse(index, text, 'tfidf');
    if (dense) rankings.dense = dense;
    if (method === 'rrf' || method === 'compare') rankings.rrf = fuse(rankings.bm25, rankings.dense);
    const results = Object.fromEntries(Object.entries(rankings).map(([key, hits]) =>
      [key, { count: hits.length, hits: hits.slice(0, 48) }]));
    send('results', { results });
  } catch (error) {
    send('error', { message: String(error.message ?? error), semantic: ['dense', 'rrf', 'compare'].includes(method) });
  }
});
