import assert from 'node:assert/strict';
import { chromium, firefox, webkit } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const base = process.env.SMOKE_URL || 'http://127.0.0.1:4173/';
const engine = { chromium, firefox, webkit }[process.env.BROWSER ?? 'chromium'];
const browser = await engine.launch({executablePath: engine === chromium ? process.env.CHROME_PATH : undefined});
const dest = fileURLToPath(new URL('../../.cache/responsive/',import.meta.url));
const capture = process.argv.includes('--screenshots');
const dimensions = [[320,568],[360,800],[390,844],[412,915],[568,320],[640,360],[680,860],[681,860],
  [720,920],[759,950],[760,950],[761,950],[768,1024],[820,1180],[844,390],[900,650],[980,800],[981,800],[1024,768],[1180,820],[1280,720],[1440,900],[1920,1080],[2560,1440]];
const failures = [];
let checked = 0;
try {
  if (capture) await mkdir(dest,{recursive:true});
  const page = await browser.newPage({viewport:{width:390,height:844},isMobile:engine !== firefox,hasTouch:true,deviceScaleFactor:1});
  page.setDefaultTimeout(12000);
  page.on('pageerror',e=>failures.push(e.message));
  await page.goto(base);
  const check = async name => {
    for(const [width,height] of dimensions) {
      await page.setViewportSize({width,height});
      await page.evaluate(()=>document.fonts.ready);
      const issues = await page.evaluate(()=>{
        const problems = [];
        if (document.documentElement.scrollWidth > innerWidth+1) problems.push('body');
        for (const el of document.querySelectorAll('header,nav,.button,.ranker-tabs, article, .compare-column, .paper-query, .query-box, .case, .metric-strip, .result-card, .rank-rail, .saved-item, .method-card, .trace, .view-heading, .hero-copy, dialog[open], #filters, .ranker-tabs button, #filters button, .topbar a, .hero-stats')) {
          if (el.offsetWidth && el.scrollWidth > el.clientWidth+2) problems.push((el.className || el.id || el.tagName) + ' +' + (el.scrollWidth-el.clientWidth));
        }
        return problems;
      });
      if (issues.length) failures.push([name,width,height,issues]);
      if (capture && [320,390,768,844,1440].includes(width)) {
        await page.screenshot({path:dest + engine.name() +'-'+name+'-'+width+'.png',animations:'disabled'});
      }
      checked++;
    }
    await page.setViewportSize({width:390,height:844});
  };
  await page.locator('#map-open').waitFor();
  await check('home');
  await page.locator('[data-example="51"]').tap();
  await page.locator('.result-card').first().waitFor();
  await check('results');
  await page.locator('.result-card h3 button').first().tap();
  await page.locator('dialog [data-save]').tap();
  await check('dialog');
  await page.locator('[data-close]').tap();
  await page.locator('#compare-button').tap();
  await page.locator('.trace').waitFor({timeout:90000});
  await check('compare');
  for(const view of ['claims','saved','benchmark','method']) {
    await page.locator('nav [data-view="'+view+'"]').tap();
    if (view === 'claims') await page.locator('.case').first().waitFor();
    if (view === 'saved') await page.locator('textarea').fill('Read the rationale and compare the terms.');
    await check(view);
  }
  console.log(engine.name(),checked,'layouts,',dimensions.length,'sizes and touch flow');
  assert.deepEqual(failures,[]);
} finally { await browser.close(); }
