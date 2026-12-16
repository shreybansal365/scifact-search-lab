import { chromium } from 'playwright';
import { renderPreview } from './readme-preview.mjs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../../',import.meta.url));
const base = process.env.SMOKE_URL || 'http://127.0.0.1:4173/';
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || undefined});

try {
  if (process.argv.includes('--preview')) {
    const page = await browser.newPage({viewport:{width:1200,height:630}, reducedMotion:'reduce'});
    await page.goto(base);
    await page.locator('#map-open').waitFor();
    await page.addStyleTag({content:`
      #search-view > :not(.hero), nav, .repo-link, footer { display:none!important }
      .topbar { background:transparent; border:none; }
      .topbar-inner { height:128px; width:1090px; grid-template-columns:1fr 1fr; }
      .brand { gap:15px; }
      .brand > span { font-size:2rem; }
      .brand img { width:58px; height:58px; }
      .brand-sub { display:inline; font:inherit; letter-spacing:inherit; text-transform:none; }
      .topbar-inner::after { content:"Shrey Bansal"; justify-self:end; color:var(--green); font-size:1.3rem; font-weight:650; }
      .shell { width:1090px; }
      .hero { padding:40px 0 0; gap:38px; grid-template-columns:1.19fr 1fr; }
      .hero h1 { font-size:5.5rem; }
      .hero-copy > p { font-size:1.21rem; }
      .hero-stats { margin-top:31px; }
      .hero-stats strong { font-size:1.4rem; }
      .hero-stats span { font-size:.95rem; }
      .eyebrow { font-size:.88rem; }
      body { border-bottom:12px solid var(--deep); }
    `});
    await page.evaluate(()=>document.fonts.ready);
    await page.screenshot({path:join(root,'public/preview.png')});
  } else {
    await renderPreview(browser, base, join(root, 'docs', 'walkthrough.gif'));
  }
} finally {
  await browser.close();
}
