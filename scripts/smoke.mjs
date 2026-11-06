import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';

const base = process.env.SMOKE_URL ?? 'http://127.0.0.1:4173/scifact-search-lab/';
const screenshots = process.argv.includes('--screenshots') ? 'docs/screenshots' : null;
if (screenshots) await mkdir(screenshots, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  headless: true,
});
const problems = [];
const outgoing = new Set();
const errors = page => {
  page.on('pageerror', error => problems.push(error.message));
  page.on('response', response => {
    if (response.status() >= 400 && response.url().startsWith(base)) problems.push(response.status() + ' ' + response.url());
  });
};
const picture = async (page, name, options = {}) => {
  if (!screenshots) return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(screenshots, name + '.png'), animations: 'disabled', ...options });
};
const noOverflow = async page => assert.equal(await page.evaluate(() =>
  document.documentElement.scrollWidth <= innerWidth), true, 'The page overflows its viewport');

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1050 } });
  errors(page);
  page.on('request', request => outgoing.add(request.url()));
  assert.equal((await page.goto(base)).status(), 200);
  await page.getByRole('heading', { name: 'Find the paper behind the claim.' }).waitFor();
  await noOverflow(page);
  await picture(page, 'search');

  await page.getByRole('button', { name: /Breast cancer prognosis/ }).click();
  await page.locator('.result-card').first().waitFor();
  assert.match(await page.locator('.result-card').first().innerText(), /ALDH1.*Contradicts claim|Contradicts claim.*ALDH1/s);
  assert.equal([...outgoing].some(url => url.endsWith('.onnx')), false, 'Keyword search loaded the semantic model');
  await page.locator('.result-card h3 button').first().click();
  await page.getByRole('heading', { name: 'SciFact rationale' }).waitFor();
  assert.match(await page.locator('dialog blockquote').innerText(), /poor clinical outcome|poor prognosis/i);
  await picture(page, 'evidence');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('dialog').isVisible(), false);
  assert.equal(await page.locator('.result-card h3 button').first().evaluate(el => el === document.activeElement), true);

  await page.locator('#query').fill('How does sleep affect memory?');
  await page.locator('#query').press('Enter');
  await page.locator('.result-card').first().waitFor();
  assert.match(await page.locator('.results-heading').innerText(), /How does sleep affect memory/);
  assert.equal(await page.locator('.result-card .evidence-badge').count(), 0);
  await page.getByRole('button', { name: /Show more results/ }).click();
  assert.equal(await page.locator('.result-card').count(), 12);
  await page.locator('#query').fill('xyzzyqqqnonexistent');
  await page.locator('#query').press('Enter');
  await page.getByRole('heading', { name: 'No matching terms' }).waitFor();
  console.log('Keyword queries, empty results, and annotated evidence passed.');

  await page.getByRole('button', { name: /Tumor progression/ }).click();
  await page.getByRole('button', { name: 'Compare all' }).click();
  await page.locator('.compare-grid').waitFor({ timeout: 90000 });
  assert.equal(await page.locator('.compare-column').count(), 4);
  assert.match(await page.locator('.compare-column').nth(2).locator('.compare-hit').first().innerText(), /Antiapoptotic BCL-2/);
  assert.equal([...outgoing].some(url => url.endsWith('.onnx')), true);
  assert.equal([...outgoing].every(url => url.startsWith(base) || url.startsWith('blob:')), true, 'Unexpected external request');
  await page.locator('.results-heading').scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0, document.querySelector('.search-panel').offsetTop - 18));
  await picture(page, 'compare');
  await page.getByRole('button', { name: /Hybrid RRF Combined/ }).click();
  await page.getByRole('heading', { name: 'Hybrid RRF ranking' }).waitFor();
  await page.reload();
  await page.getByRole('heading', { name: 'Hybrid RRF ranking' }).waitFor({ timeout: 90000 });
  assert.equal(await page.locator('#query').inputValue(), 'Silencing of Bcl2 is important for the maintenance and progression of tumors.');
  console.log('On-device MiniLM, fusion, four-way comparison, and shareable URL passed.');

  await page.getByRole('link', { name: 'Benchmark', exact: true }).click();
  await page.getByRole('heading', { name: 'How the rankers performed.' }).waitFor();
  assert.equal(await page.locator('tbody tr').count(), 4);
  assert.equal(await page.locator('#pr-chart polyline').count(), 4);
  await page.getByRole('button', { name: 'BM25', exact: true }).click();
  assert.equal(await page.locator('#pr-chart polyline').count(), 3);
  await page.getByRole('button', { name: 'BM25', exact: true }).click();
  await picture(page, 'benchmark', { fullPage: true });
  await page.getByRole('link', { name: 'Method', exact: true }).click();
  await page.getByRole('heading', { name: 'From claim to ranked abstracts.' }).waitFor();

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  errors(mobile);
  await mobile.goto(base);
  await mobile.getByRole('heading', { name: 'Find the paper behind the claim.' }).waitFor();
  await noOverflow(mobile);
  await mobile.getByRole('button', { name: /Breast cancer prognosis/ }).click();
  await mobile.locator('.result-card').first().waitFor();
  await noOverflow(mobile);
  await mobile.evaluate(() => window.scrollTo(0, document.querySelector('.search-panel').offsetTop - 12));
  await picture(mobile, 'mobile');
  await mobile.getByRole('link', { name: 'Benchmark', exact: true }).click();
  await mobile.getByRole('heading', { name: 'How the rankers performed.' }).waitFor();
  await noOverflow(mobile);
  const metricResponse = await page.request.get(new URL('data/benchmark.json', base).href);
  assert.equal(metricResponse.status(), 200);
  assert.equal((await metricResponse.json()).results.rrf.ndcg10, 0.714);
  const fallback = await browser.newPage();
  await fallback.route('**/model/model_quantized.onnx', route => route.abort());
  const failingUrl = new URL(base);
  failingUrl.searchParams.set('q', 'How does sleep affect memory?');
  failingUrl.searchParams.set('method', 'dense');
  await fallback.goto(failingUrl.href);
  await fallback.getByRole('heading', { name: 'Search could not finish' }).waitFor({ timeout: 90000 });
  await fallback.getByRole('button', { name: 'Use keyword search' }).click();
  await fallback.locator('.result-card').first().waitFor();
  console.log('Semantic download failure recovered through keyword search.');
  assert.deepEqual(problems, [], 'Browser or asset errors');
  console.log('Benchmark and 390 px mobile layout passed.');
} finally {
  await browser.close();
}
