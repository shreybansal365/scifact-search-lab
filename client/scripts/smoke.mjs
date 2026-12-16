import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, webkit } from 'playwright';

const base = process.env.SMOKE_URL ?? 'http://127.0.0.1:4173/';
const screenshots = process.argv.includes('--screenshots') ? '../docs/screenshots' : null;
if (screenshots) await mkdir(screenshots, { recursive: true });
const engine = process.env.BROWSER === 'webkit' ? webkit : chromium;
const browser = await engine.launch({
  executablePath: engine === chromium ? process.env.CHROME_PATH || undefined : undefined,
  headless: true,
});
const problems = [];
const outgoing = new Set();
const errors = page => {
  page.on('pageerror', error => problems.push(error.message));
  page.on('console', item => {
    if (item.type() === 'error' && /violates.*security policy|refused to (?:connect|load|apply|execute)/i.test(item.text())) problems.push(item.text());
  });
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
  page.setDefaultTimeout(12000);
  page.on('request', request => outgoing.add(request.url()));
  assert.equal((await page.goto(base)).status(), 200);
  await page.getByRole('heading', { name: 'Find the paper behind the claim.' }).waitFor();
  await noOverflow(page);
  await picture(page, 'search');
  const terms = page.getByRole('link', { name: 'Terms of use' });
  const termsURL = new URL(await terms.getAttribute('href'), base);
  assert.equal(termsURL.href, new URL('licenses/SciFact-Search-Lab.txt', base).href);
  const notice = await page.request.get(termsURL.href);
  assert.equal(notice.status(), 200);
  assert.match(await notice.text(), /Shrey Bansal\. All rights reserved\./);
  const abstractTitle = await page.locator('#map-open').innerText();
  await page.locator('#map-next').click();
  assert.notEqual(await page.locator('#map-open').innerText(), abstractTitle);
  await page.locator('#map-open').click();
  await page.locator('dialog[open]').waitFor();
  assert.equal(await page.locator('#paper-title').innerText(), await page.locator('#map-open').innerText());
  await page.locator('[data-close]').click();

  await page.getByRole('button', { name: /Breast cancer prognosis/ }).click();
  await page.locator('.result-card').first().waitFor();
  assert.match(await page.locator('.result-card').first().innerText(), /ALDH1.*Contradicts claim|Contradicts claim.*ALDH1/s);
  assert.equal([...outgoing].some(url => url.endsWith('.onnx')), false, 'Keyword search loaded the semantic model');
  await page.locator('.result-card h3 button').first().click();
  await page.getByRole('heading', { name: 'SciFact rationale' }).waitFor();
  assert.match(await page.locator('dialog blockquote').innerText(), /poor clinical outcome|poor prognosis/i);
  await picture(page, 'evidence');
  await page.locator('dialog [data-save]').click();
  assert.equal(await page.locator('#saved-count').innerText(), '1');
  await page.keyboard.press('Escape');
  await page.locator('dialog').waitFor({state:'hidden'});
  await page.locator('.result-card h3 button:focus').waitFor({timeout:3000});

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

  assert.ok(page.url().includes('#q='));
  // Exercise repeated copies without changing the user's system clipboard.
  await page.evaluate(() => {
    window.copiedLinks = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true, value: { writeText: async text => window.copiedLinks.push(text) },
    });
  });
  const share = page.locator('[data-share]');
  const originalLabel = await share.innerHTML();
  await share.dblclick();
  assert.equal(await share.textContent(), 'Link copied');
  assert.deepEqual(await page.evaluate(() => window.copiedLinks), [page.url(), page.url()]);
  await page.getByRole('button', {name:'Copy search link', exact:true}).waitFor();
  assert.equal(await share.innerHTML(), originalLabel);
  await page.evaluate(() => { delete navigator.clipboard; delete window.copiedLinks; });
  console.log('Repeated copy restored the search link label and icon.');

  await page.locator('[data-view="claims"]').first().click();
  await page.locator('.case').first().waitFor();
  await page.locator('[data-group="loss"]').click();
  assert.match(await page.locator('#matches').innerText(), /31 claims/);
  await page.locator('[data-page="1"]').click();
  assert.match(await page.locator('#page-count').innerText(), /Page 2/);
  await page.reload();
  await page.locator('.case').first().waitFor();
  assert.match(await page.locator('#page-count').innerText(), /Page 2/);
  await page.locator('#filter').fill('#1024');
  assert.equal(await page.locator('.case').count(), 1);
  await page.locator('[data-group="gain"]').click();
  assert.equal(await page.locator('.case').count(), 0);
  await page.locator('[data-reset]').click();
  await page.locator('#filter').blur();
  await picture(page, 'claims');
  await page.locator('[data-evidence="1088"]').click();
  await page.locator('dialog[open]').waitFor();
  assert.match(await page.locator('dialog').innerText(),/Antiapoptotic BCL-2/);
  await page.locator('dialog [data-save]').click();
  await page.locator('[data-close]').click();
  await page.locator('[data-run="1088"]').click();
  await page.locator('.trace').waitFor({timeout:90000});
  assert.match(await page.locator('.trace').innerText(), /#57/);
  await page.locator('.trace button').first().click();
  assert.match(await page.locator('dialog').innerText(),/Antiapoptotic BCL-2/);
  await page.locator('[data-close]').click();
  await page.locator('nav [data-view="saved"]').click();
  const note = page.locator('[data-note="37549932"]');
  const value = 'BM25 ranked this abstract 57th. MiniLM found it first. Read the annotated contradiction before interpreting the ranking.';
  await note.fill(value);
  await page.reload();
  assert.equal(await note.inputValue(), value);
  await picture(page, 'saved');
  const downloading = page.waitForEvent('download');
  await page.locator('[data-export]').click();
  const output = await downloading;
  const markdown = await (await import('node:fs/promises')).readFile(await output.path(), 'utf8');
  assert.ok(markdown.includes('BM25 ranked this abstract'));
  const deepLink = markdown.match(/\]\((https?:[^)]+#paper=37549932[^)]*)\)/)?.[1];
  assert.ok(deepLink, 'Saved paper URL was not exported');
  await page.goto(deepLink);
  await page.locator('dialog[open]').waitFor();
  assert.match(await page.locator('dialog').innerText(), /Claim #1088/);
  await page.locator('[data-close]').click();
  await page.locator('nav [data-view="saved"]').click();
  page.once('dialog', dialog => dialog.accept());
  await page.locator('[data-remove="37549932"]').click();
  assert.equal(await page.locator('.saved-item').count(), 1);
  await page.locator('#toast button').click();
  assert.equal(await note.inputValue(),value);
  await page.locator('nav [data-view="search"]').click();
  await page.locator('#query').fill('How do cells signal?');
  await page.locator('#query').press('Enter');
  await page.locator('.result-card').first().waitFor();
  await page.locator('#clear-search').click();
  assert.equal(await page.locator('#query').inputValue(), '');
  console.log('Map, claims, multi-ranker evidence, notes, export, deep links and undo passed.');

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
  await picture(mobile, 'mobile-home');
  await mobile.getByRole('button', { name: /Breast cancer prognosis/ }).click();
  await mobile.locator('.result-card').first().waitFor();
  await noOverflow(mobile);
  await mobile.evaluate(() => window.scrollTo(0, document.querySelector('.search-panel').offsetTop - 12));
  await picture(mobile, 'mobile');
  await mobile.getByRole('link', { name: 'Benchmark', exact: true }).click();
  await mobile.getByRole('heading', { name: 'How the rankers performed.' }).waitFor();
  await picture(mobile, 'mobile-benchmark');
  await noOverflow(mobile);
  for (const width of [320,390,720,768,1024]) {
    await mobile.setViewportSize({ width, height: 820 });
    for (const view of ['search','claims','method','saved','benchmark']) {
      await mobile.locator('nav [data-view="' + view + '"]').click();
      if (view === 'claims') await mobile.locator('.case').first().waitFor();
      await noOverflow(mobile);
    }
  }
  const lostStorage = await browser.newPage();
  errors(lostStorage);
  await lostStorage.addInitScript(() => Object.defineProperty(window, 'localStorage',{get() {throw new Error('Disabled');}}));
  await lostStorage.goto(base + '?view=claims#find=1024');
  await lostStorage.locator('[data-evidence="1024"]').click();
  await lostStorage.locator('dialog [data-save]').click();
  await lostStorage.locator('[data-close]').click();
  await lostStorage.locator('nav [data-view="saved"]').click();
  assert.match(await lostStorage.locator('#persistence').innerText(), /Storage unavailable/);
  assert.equal(await lostStorage.locator('.saved-item').count(), 1);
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
  console.log('Benchmark, blocked storage and responsive layouts passed in ' + engine.name() + '.');
} finally {
  await browser.close();
}
