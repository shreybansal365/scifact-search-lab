import { chromium } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';

const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || undefined});
const context = await browser.newContext({viewport:{width:1280,height:900}});
const page = await context.newPage();
const base = process.env.SMOKE_URL || 'http://127.0.0.1:4173/';
let errors = 0;
async function scan(name) {
  await page.evaluate(() => document.fonts.ready);
  const {violations} = await new AxeBuilder({page})
    .withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();
  console.log(name + ' · ' + violations.length + ' automated accessibility violations');
  for (const v of violations) {
    errors += v.nodes.length;
    console.log(v.id, v.nodes[0].target, v.nodes[0].failureSummary, v.nodes.length);
  }
}
try {
  await page.goto(base);
  await scan('Home');
  await page.locator('[data-example="51"]').click();
  await page.locator('.result-card').first().waitFor();
  await scan('Results');
  await page.locator('.result-card h3 button').first().click();
  await scan('Evidence');
  await page.locator('dialog [data-save]').click();
  await page.locator('[data-close]').click();
  await page.locator('#compare-button').click();
  await page.locator('.compare-grid').waitFor({timeout:90000});
  await scan('Compare');
  for (const view of ['claims','benchmark','method','saved']) {
    await page.locator('nav [data-view="'+view+'"]').click();
    if (view === 'claims') await page.locator('.case').first().waitFor();
    await scan(view);
  }
  if (errors) process.exitCode = 1;
} finally {
  await browser.close();
}
