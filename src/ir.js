import { stemmer } from 'stemmer';

export const METHODS = [
  { id: 'bm25', name: 'BM25', short: 'Keyword', description: 'Exact terms, weighted by rarity and abstract length.' },
  { id: 'tfidf', name: 'TF-IDF', short: 'Term vectors', description: 'Cosine similarity between weighted bags of words.' },
  { id: 'dense', name: 'MiniLM', short: 'Semantic', description: 'Cosine similarity between 384-dimensional text embeddings.' },
  { id: 'rrf', name: 'Hybrid RRF', short: 'Combined', description: 'Reciprocal rank fusion of BM25 and MiniLM.' },
];

export const RRF_K = 60;
export const RRF_DEPTH = 1000;
export const BM25_K1 = 1.2;
export const BM25_B = 0.75;

// Keep negation, quantities, and biomedical abbreviations in the sparse index.
const STOP_WORDS = new Set((
  'a an and are as at be been being but by can could did do does doing for from had has have having ' +
  'he her here hers him his how i if in into is it its me more most my of on once only or other our ' +
  'ours out over same she so some such than that the their theirs them then there these they this ' +
  'those through to too under up us very was we were what when where which while who whom why will ' +
  'with would you your yours'
).split(' '));

export function terms(text) {
  const words = text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return words.filter(word => !STOP_WORDS.has(word))
    .map(word => /^[a-z]+$/.test(word) ? stemmer(word) : word);
}

function frequencies(words) {
  const counts = new Map();
  for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);
  return counts;
}

const logTf = tf => 1 + Math.log(tf);
const byScore = (a, b) => b.score - a.score || a.doc - b.doc;

export function buildIndex(documents) {
  const postings = Object.create(null);
  const lengths = [];
  const norms = Array(documents.length).fill(0);
  documents.forEach((document, doc) => {
    const words = terms(document.title + ' ' + document.text);
    lengths.push(words.length);
    for (const [term, tf] of frequencies(words)) {
      (postings[term] ??= []).push(doc, tf);
    }
  });
  const count = documents.length;
  const entries = Object.create(null);
  for (const [term, pairs] of Object.entries(postings)) {
    const df = pairs.length / 2;
    const idf = 1 + Math.log((count + 1) / (df + 1));
    const bm25Idf = Math.log1p((count - df + 0.5) / (df + 0.5));
    for (let i = 0; i < pairs.length; i += 2) {
      norms[pairs[i]] += (logTf(pairs[i + 1]) * idf) ** 2;
    }
    entries[term] = [idf, bm25Idf, pairs];
  }
  return {
    count, lengths, norms: norms.map(Math.sqrt), terms: entries,
    meanLength: lengths.reduce((sum, length) => sum + length, 0) / count,
  };
}

export function rankSparse(index, query, method) {
  if (method !== 'tfidf' && method !== 'bm25') throw new Error('Unknown sparse method');
  const cosine = method === 'tfidf';
  const scores = new Float64Array(index.count);
  let queryNorm = 0;
  for (const [term, queryTf] of frequencies(terms(query))) {
    if (!Object.hasOwn(index.terms, term)) continue;
    const [idf, bm25Idf, pairs] = index.terms[term];
    const queryWeight = logTf(queryTf) * idf;
    queryNorm += queryWeight ** 2;
    for (let i = 0; i < pairs.length; i += 2) {
      const doc = pairs[i];
      const tf = pairs[i + 1];
      if (cosine) {
        scores[doc] += queryWeight * logTf(tf) * idf;
      } else {
        const lengthFactor = 1 - BM25_B + BM25_B * index.lengths[doc] / index.meanLength;
        scores[doc] += bm25Idf * tf * (BM25_K1 + 1) / (tf + BM25_K1 * lengthFactor);
      }
    }
  }
  const hits = [];
  for (let doc = 0; doc < scores.length; doc++) {
    if (scores[doc] > 0) {
      const score = cosine ? scores[doc] / (index.norms[doc] * Math.sqrt(queryNorm)) : scores[doc];
      hits.push({ doc, score });
    }
  }
  return hits.sort(byScore);
}

export function rankDense(matrix, query) {
  if (!query.length || matrix.length % query.length) throw new Error('Embedding dimensions do not match');
  const dimensions = query.length;
  const hits = [];
  // Vectors are normalized during encoding, so dot product is cosine similarity.
  for (let offset = 0, doc = 0; offset < matrix.length; offset += dimensions, doc++) {
    let score = 0;
    for (let i = 0; i < dimensions; i++) score += matrix[offset + i] * query[i];
    hits.push({ doc, score });
  }
  return hits.sort(byScore);
}

export function fuse(bm25, dense, depth = RRF_DEPTH) {
  const scores = new Map();
  for (const ranking of [bm25, dense]) {
    ranking.slice(0, depth).forEach(({ doc }, index) => {
      scores.set(doc, (scores.get(doc) ?? 0) + 1 / (RRF_K + index + 1));
    });
  }
  return [...scores].map(([doc, score]) => ({ doc, score })).sort(byScore);
}
