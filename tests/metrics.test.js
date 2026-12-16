import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateRanking } from '../src/metrics.js';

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
