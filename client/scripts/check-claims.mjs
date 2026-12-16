import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { chromium } from 'playwright';
import { readScores } from '../../src/claims.js';

// Check the actual browser results against the independent per-claim table.
// Never pass expected ranks to the application or to its search worker.
const base = process.env.SMOKE_URL ?? 'http://127.0.0.1:4173/';
const expected = readScores(await readFile(new URL('../../artifacts/per-query.csv', import.meta.url), 'utf8'));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const requests = new Set();
  page.on('request', request => requests.add(request.url()));
  await page.goto(base);
  await page.locator('#compare-button').click();
  const source = await readFile(new URL('../../public/data/claims.json.gz', import.meta.url));
  const texts = new Map(JSON.parse(gunzipSync(source)).map(({ id, text }) => [id, text]));
  assert.equal(texts.size, 300);
  assert.equal(expected.length, texts.size);
  for (const { id, ranks } of expected) {
    assert.ok(texts.has(id), 'Unknown claim ' + id);
    await page.evaluate(text => {
      document.querySelector('#query').value = text;
      document.querySelector('#query-form').requestSubmit();
    }, texts.get(id));
    await page.locator('.trace h3').waitFor({ timeout: 90000 });
    assert.match(await page.locator('.trace h3').innerText(), new RegExp('#' + id + '$'));
    const actual = await page.locator('.trace-rows > *').evaluateAll(items => items.map(item => {
      const value = item.querySelector('strong');
      return value ? Number(value.textContent.slice(1)) : null;
    }));
    assert.deepEqual(actual, [ranks.bm25, ranks.tfidf, ranks.dense, ranks.rrf], 'Rank mismatch for claim ' + id);
  }
  assert.ok([...requests].some(url => url.endsWith('/data/queries.f32.gz')));
  assert.ok(![...requests].some(url => /\.(onnx|wasm)$|\/model\//.test(url)), 'Unexpected encoder download');
  console.log('All 1,200 browser first-hit ranks match the benchmark without downloading the encoder.');
} finally {
  await browser.close();
}
