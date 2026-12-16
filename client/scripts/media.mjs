import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../../',import.meta.url));
const cache = join(root,'.cache','walkthrough');
const docs = join(root,'docs');
const base = process.env.SMOKE_URL || 'http://127.0.0.1:4173/';
await mkdir(cache,{recursive:true});
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || undefined});
const page = await browser.newPage({viewport:{width:1280,height:834}, reducedMotion:'reduce'});
const encoder = args => execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y',...args],{cwd:cache});
try {
  await page.goto(base);
  await page.locator('#map-open').waitFor();
  await page.evaluate(() => document.fonts.ready);
  if (process.argv.includes('--preview')) {
    await page.setViewportSize({width:1200,height:630});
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
    const stage = await browser.newPage({viewport:{width:1280,height:924}});
    await stage.setContent(`<!doctype html><html lang="en"><style>
      body { margin:0; background:#123334; color:white; font:22px -apple-system,Arial,sans-serif; }
      img { display:block; } section { display:flex; gap:24px; align-items:center; padding:0 48px; height:86px; }
      b { font:600 16px Menlo,monospace; letter-spacing:1px; color:#d9f18c; }
      #line { height:4px; background:#d9f18c; }
      i { margin-left:auto; font-size:18px; font-style:normal; color:#c1d5cd; }
      #ring { position:absolute; width:30px; height:30px; border:3px solid #0b7459; box-shadow:0 0 0 3px white; border-radius:50%; }
    </style><img width="1280" height="834"><div id="line"></div><section><b></b><span></span><i>SciFact Search Lab</i></section><div id="ring" hidden></div></html>`);
    const frames = [];
    const snap = async (n,caption,duration,button) => {
      await page.evaluate(()=>document.fonts.ready);
      const data = await page.screenshot({animations:'disabled'});
      const rect = button ? await button.boundingBox() : null;
      await stage.evaluate(async ({n,caption,data,rect})=>{
        const img=document.querySelector('img');
        img.src='data:image/png;base64,'+data;
        await img.decode();
        document.querySelector('b').textContent='0'+n+' / 06';
        document.querySelector('span').textContent=caption;
        document.querySelector('#line').style.width=(n/6*100)+'%';
        const ring=document.querySelector('#ring');
        ring.hidden=!rect;
        if(rect) {
          ring.style.top=(rect.y+rect.height/2-18)+'px';
          ring.style.left=(rect.x+rect.width*.87-18)+'px';
        }
      },{n,caption,data:data.toString('base64'),rect});
      const file='step-'+String(frames.length).padStart(3,'0')+'.png';
      await stage.screenshot({path:join(cache,file)});
      frames.push({file,duration});
    };
    const click = async (n,caption,selector,delay=2) => {
      const target=page.locator(selector).first();
      await target.scrollIntoViewIfNeeded();
      await target.hover();
      await snap(n,caption,delay);
      await snap(n,caption,.3,target);
      await target.click();
    };
    await click(1,'Start with a scientific claim.','[data-example="51"]',2.4);
    await page.locator('.result-card').first().waitFor();
    await page.evaluate(()=>window.scrollTo(0,document.querySelector('.results-heading').offsetTop-25));
    await click(2,'Open the first result and check its evidence label.','.result-card h3 button',2.7);
    await click(3,'This relevant paper contradicts the claim. Save it for later.','dialog [data-save]',3.6);
    await page.keyboard.press('Escape');
    await page.locator('#toast').waitFor({state:'hidden'});
    await page.evaluate(()=>window.scrollTo(0,0));
    await page.locator('nav [data-view="claims"]').click();
    await page.locator('.case').first().waitFor();
    await click(4,'Find a claim where keyword and semantic search disagree.','[data-run="1088"]',3.2);
    await page.locator('.trace').waitFor({timeout:90000});
    await page.evaluate(()=>window.scrollTo(0,document.querySelector('.results-heading').offsetTop-25));
    await snap(5,'The same paper ranks 57th with BM25, first with MiniLM and sixth with fusion.',4.5);
    await page.locator('nav [data-view="saved"]').click();
    const note=page.locator('textarea').first();
    const words='The annotated abstract contradicts the claim. Check the study population.'.split(' ');
    const caption='Add a reading note and export the list with links to each abstract.';
    await snap(6,caption,1.2);
    for(let i=1;i<=words.length;i++) {
      await note.fill(words.slice(0,i).join(' '));
      await snap(6,caption,.15);
    }
    await page.locator('[data-export]').hover();
    await snap(6,caption,2.5);
    const timeline=frames.map(f=>"file '"+f.file+"'\nduration "+f.duration+"\n").join('')+"file '"+frames.at(-1).file+"'\n";
    await writeFile(join(cache,'frames.txt'),timeline);
    const input=['-f','concat','-safe','0','-i','frames.txt'];
    encoder([...input,'-vf','fps=24,format=yuv420p','-c:v','libx264','-crf','17','-movflags','+faststart',join(docs,'walkthrough.mp4')]);
    encoder([...input,'-filter_complex','fps=6,scale=880:-2:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle','-loop','0',join(docs,'walkthrough.gif')]);
    console.log('Walkthrough generated from ' +frames.length+' live UI captures.');
  }
} finally {await browser.close();}
