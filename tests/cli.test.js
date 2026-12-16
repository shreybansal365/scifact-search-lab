import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const run = (...args) => spawnSync(process.execPath, ['scripts/search.mjs', ...args], {encoding:'utf8'});
test('CLI help and usage work before downloading any assets', () => {
  const help = run('--help');
  assert.equal(help.status,0);
  assert.match(help.stdout,/--claim/);
  for (const args of [['--limit','0','a'],['--method','missing','a'],['--claim','51','a'],[],['x'.repeat(501)]]) {
    assert.equal(run(...args).status,1);
  }
});
test('CLI exports inspectable results with labels restricted to known claims', {
  skip: !existsSync('public/data/sparse.json.gz'),
}, () => {
  const exact = run('--json','--claim','51','-n','1');
  assert.equal(exact.status,0);
  const {hits} = JSON.parse(exact.stdout).results.bm25;
  assert.equal(hits[0].id,'45638119');
  assert.equal(hits[0].annotations[0].label,'CONTRADICT');
  const arbitrary = run('--json','sleep and memory','--limit','2');
  const data = JSON.parse(arbitrary.stdout);
  assert.equal(data.claim,null);
  assert.equal(data.results.bm25.hits.length,2);
  assert.equal(data.results.bm25.hits[0].judgedRelevant,null);
  assert.equal(run('--claim','999999').status,1);
});
