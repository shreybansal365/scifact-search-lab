import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readScores, verifyScores } from '../src/claims.js';

const read = name => readFileSync(new URL('../artifacts/' + name, import.meta.url), 'utf8');
const csv = read('per-query.csv');
const metrics = JSON.parse(read('benchmark.json'));
const pairs = JSON.parse(read('analysis.json'));

test('all recorded scores and claim outcomes agree with the aggregate files', () => {
  const cases = verifyScores(csv, metrics, pairs);
  assert.equal(cases.length, 300);
  assert.deepEqual(cases.find(c => c.id === '1088').ranks, {bm25:57,tfidf:35,dense:1,rrf:6});
  assert.equal(cases.find(c => c.id === '1024').outcome, 'loss');
  assert.equal(cases.find(c => c.id === '51').outcome, 'tie');
  assert.equal(cases.find(c => c.id === '1').ranks.bm25, null);
});
test('invalid, duplicate and missing results fail the check', () => {
  const lines = csv.trim().split('\n');
  assert.throws(() => readScores(csv + lines[1]), /Duplicate/);
  assert.throws(() => readScores(lines.slice(0,-1).join('\n')), /Missing/);
  assert.throws(() => readScores(csv.replace('bm25,1,0', 'bm25,1,NaN')), /Invalid/);
  assert.throws(() => verifyScores(csv, {...metrics, testQueries:299}, pairs), /count/);
  const incomplete = structuredClone(metrics);
  delete incomplete.results.bm25.map;
  assert.throws(() => verifyScores(csv, incomplete, pairs), /Metric mismatch/);
  delete incomplete.results.bm25;
  assert.throws(() => verifyScores(csv, incomplete, pairs), /Unexpected benchmark methods/);
  const missingDelta = structuredClone(pairs);
  delete missingDelta.paired.ndcg_at_10.delta;
  assert.throws(() => verifyScores(csv, metrics, missingDelta), /Paired comparison mismatch/);
  const wrong = structuredClone(metrics);
  wrong.results.rrf.map += 0.01;
  assert.throws(() => verifyScores(csv, wrong, pairs), /mismatch/);
});
