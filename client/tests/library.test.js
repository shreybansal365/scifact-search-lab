import test from 'node:test';
import assert from 'node:assert/strict';
import { exportNotes, library, maxNote } from '../src/library.js';

const example = { id: '32', title: 'A paper', query: 'IL-6 & TNF', origin: 'BM25 #1', note: '' };
function store() {
  const data = new Map();
  return () => ({ getItem: k => data.get(k), setItem: (k,v) => data.set(k,v), removeItem: k => data.delete(k) });
}
test('saved papers are unique, persist on reload and can be removed and restored', () => {
  const db = store();
  const list = library(db);
  assert.ok(list.save({...example}));
  assert.equal(list.save({...example}), false);
  list.note('32', 'x'.repeat(3000));
  const other = library(db);
  assert.equal(other.find('32').note.length, maxNote);
  const removed = other.remove('32');
  assert.equal(library(db).entries.length, 0);
  assert.ok(other.save(removed));
  assert.ok(library(db).find('32'));
});
test('unavailable storage, blocked writes and broken JSON keep a memory-only list', () => {
  for (const db of [() => {throw Error();}, () => ({getItem:()=>null, setItem(){throw Error();}}), () => ({getItem:()=>'{broken'})]) {
    const list = library(db);
    assert.ok(list.save({...example}));
    assert.equal(list.persisted, false);
    assert.equal(list.find('32').query, example.query);
    assert.equal(list.save({...example, id:'<invalid>'}),false);
  }
});
test('export preserves the paper and search in a fragment and escapes notes', () => {
  const md = exportNotes([{...example,note:'[bad](example)\n<script>ignore</script>'}],'https://example.org/lab/?view=saved');
  assert.match(md, /#paper=32&q=IL-6\+%26\+TNF/);
  assert.ok(!md.includes('<script>') && !md.includes('[bad]') && !md.includes('?view=saved'));
});
