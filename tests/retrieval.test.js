import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIndex, fuse, rankDense, rankSparse, terms } from '../src/ir.js';
import { evaluateRanking } from '../src/metrics.js';

test('sparse preprocessing preserves negation and scientific identifiers', () => {
  assert.deepEqual(terms('The inhibitors do NOT affect IL-6 or β cells.'),
    ['inhibitor', 'not', 'affect', 'il', '6', 'β', 'cell']);
});

test('lexical rankers match stem variants, ignore unknown terms and break ties by ordinal', () => {
  const index = buildIndex([
    { title: 'Adaptive cells', text: 'immune signals' },
    { title: 'Adaptive cells', text: 'immune signals' },
    { title: 'Coastal data', text: 'wave samples' },
  ]);
  for (const method of ['bm25', 'tfidf']) {
    assert.deepEqual(rankSparse(index, 'cellular', method), []);
    assert.deepEqual(rankSparse(index, 'cell', method).map(hit => hit.doc), [0, 1]);
    assert.deepEqual(rankSparse(index, 'unknown the', method), []);
  }
});

test('dense ranking uses negative cosine scores and RRF rewards agreement by rank', () => {
  const dense = rankDense(new Float32Array([-1, 0, 0, 1, 1, 0]), new Float32Array([1, 0]));
  assert.deepEqual(dense.map(hit => hit.doc), [2, 1, 0]);
  const fused = fuse([{ doc: 0, score: 1000 }, { doc: 1, score: 1 }], dense, 2);
  assert.deepEqual(fused.map(hit => hit.doc), [1, 0, 2]);
  assert.equal(fused[0].score, 2 / 62);
});

test('evaluation counts unreturned relevant documents in the denominator', () => {
  const relevant = new Set([1, 4, 10]);
  const scores = evaluateRanking([0, 1, 2, 4].map(doc => ({ doc })), relevant);
  assert.equal(scores.p10, 0.2);
  assert.equal(scores.recall100, 2 / 3);
  assert.equal(scores.ap, 1 / 3);
  assert.equal(scores.firstRelevant, 2);
  assert.equal(scores.precisionAtRecall[5], 0.5);
  assert.equal(scores.precisionAtRecall[7], 0);
  assert.equal(evaluateRanking([], relevant).ndcg10, 0);
});
