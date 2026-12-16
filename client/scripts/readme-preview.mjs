import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, stat, writeFile, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const fps = 25;
const duration = 17;

// Shoot the running app at its actual breakpoints. Track controls from DOM bounds
// so the pointer and highlights share the same coordinate system as the clicks.
async function capture(page, base) {
  const shots = {};
  const resize = async (width, height) => {
    await page.setViewportSize({width, height});
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
  };
  const bounds = async selector => {
    const el = page.locator(selector).first();
    await el.waitFor();
    return el.boundingBox();
  };
  async function take(name, top, height, controls = {}) {
    await page.mouse.move(1, 1);
    const clip = {x:0, y:Math.round(top), width:page.viewportSize().width, height};
    const elements = {};
    for (const [key, selector] of Object.entries(controls)) {
      const box = await bounds(selector);
      elements[key] = {...box, y:box.y - clip.y};
    }
    const data = await page.screenshot({clip, animations:'disabled', caret:'hide'});
    shots[name] = {src:data.toString('base64'), clip, ...elements};
  }
  async function hit(name, key, xFraction) {
    const shot = shots[name], box = shot[key];
    const x = box.x + box.width * xFraction, y = box.y + box.height * 0.65;
    assert.ok(x > 0 && x < shot.clip.width && y > 0 && y < shot.clip.height, key);
    shot.tip = [x, y];
    await page.mouse.click(x, shot.clip.y + y);
  }

  await page.goto(base);
  await page.locator('[data-example="1088"]').waitFor();
  await resize(1200, 960);
  const panel = '.search-panel';
  const home = await bounds(panel);
  await take('home', home.y + home.height - 638, 660);
  await resize(628, 980);
  await take('claim', (await bounds(panel)).y - 15, 342, {example:'[data-example="1088"]'});
  await hit('claim', 'example', .91);
  await page.locator('.result-card').first().waitFor();
  assert.match(await page.locator('#query').inputValue(), /Silencing of Bcl2/);
  const controlsTop = Math.round((await bounds(panel)).y - 15);
  const end = Math.floor((await bounds('[data-share]')).y - 1);
  await take('keyword', controlsTop, end - controlsTop, {compare:'#compare-button'});
  await hit('keyword', 'compare', .62);
  await page.locator('.trace').waitFor({timeout:90000});
  const ranks = await page.locator('.trace button').allTextContents();
  assert.deepEqual(ranks.map(text => Number(text.match(/#(\d+)/)[1])), [57,35,1,6]);
  await resize(320, 1280);
  const trace = await bounds('.trace');
  await take('ranks', trace.y - 15, 174, {
    first:'.trace button:first-child', semantic:'.trace button:nth-child(3)',
  });
  await hit('ranks', 'semantic', .87);
  await page.locator('dialog[open] blockquote').waitFor();
  await resize(524, 930);
  assert.match(await page.locator('.paper-heading').innerText(), /37549932/);
  assert.equal(await page.locator('.rationale span').innerText(), 'Contradicts this claim');
  const top = (await bounds('dialog')).y - 9;
  const controls = {save:'dialog [data-save]', verdict:'.rationale span'};
  await take('paper', top, 476, controls);
  await hit('paper', 'save', .82);
  await page.locator('dialog [data-save][aria-pressed="true"]').waitFor();
  assert.match(await page.locator('#paper-status').innerText(), /Paper saved/);
  await take('saved', top, 476, {save:controls.save});
  return shots;
}

// This runs in an isolated rendering page. No overlays enter the application.
async function compose({shots, font, fps}) {
  const face = new FontFace('DM', 'url(data:font/woff2;base64,' + font + ')', {weight:'100 900'});
  document.fonts.add(await face.load());
  await Promise.all(Object.values(shots).map(async shot => {
    shot.image = new Image();
    shot.image.src = 'data:image/png;base64,' + shot.src;
    await shot.image.decode();
    delete shot.src;
  }));
  const width = 1120, stage = 608, height = 728;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', {alpha:false,willReadFrequently:true});
  ctx.imageSmoothingQuality = 'high';
  const green = '#09674f', lime = '#d9f18c', deep = '#123435', cream = '#faf9f2';
  const clamp = x => Math.min(1, Math.max(0,x));
  const ease = x => x*x*(3 - 2*x);
  const ramp = (t, a, b) => ease(clamp((t-a)/(b-a)));
  const mix = (a,b,p) => a + (b-a)*p;
  const target = (name, key, x=.5, y=.5) => {
    const shot = shots[name], scale = width / shot.clip.width, box = shot[key];
    return box ? [(box.x+x*box.width)*scale, (box.y+y*box.height)*scale] :
      shot.tip.map(v => v*scale);
  };
  const times = [3.08, 5.16, 9.84, 14.92];
  const [claim, compare, open, save] = times;
  const claimTip = target('claim'), compareTip = target('keyword');
  const shift = Math.round(shots.keyword.clip.height * width / shots.keyword.clip.width - stage);
  // Use the same scroll curve for the page and the pointer.
  const pan = t => ramp(t,3.42,4.05);
  const openTip = target('ranks'), saveTip = target('paper');
  // Each leg has its own dwell, ease and arc. Stop moving before mouse-down.
  const path = [
    [0, 751, 338], [.44,751,338], [1.44,650,474,-27], [2.87,...claimTip,-36],
    [3.48,...claimTip], [4.88,...compareTip,8], [5.48,...compareTip],
    [6.82,...target('ranks','first',.88,.69),-55], [7.57,...target('ranks','first',.88,.69)],
    [8.77,...openTip,24], [10.15,...openTip], [11.32,1002,249,-58], [12.02,1002,198,6],
    [13.12,1002,198], [14.7,...saveTip,75], [15.25,...saveTip], [16.21,498,414,-6],
    [17,751,338],
  ];
  function pointerAt(t) {
    const j = path.findIndex(([time]) => time >= t);
    if (j <= 0) return path[0].slice(1);
    const [a,x,y] = path[j-1], [b,u,v,bend=0] = path[j];
    const k = ramp(t,a,b), arc = 4*k*(1-k)*bend;
    const len = Math.hypot(u-x,v-y) || 1;
    return [mix(x,u,k)-(v-y)*arc/len, mix(y,v,k)+(u-x)*arc/len];
  }
  function box(x,y,w,h,r,fill,stroke,line=2) {
    ctx.beginPath();
    ctx.roundRect(x,y,w,h,r);
    if (fill) {ctx.fillStyle=fill; ctx.fill();}
    if (stroke) {ctx.strokeStyle=stroke; ctx.lineWidth=line; ctx.stroke();}
  }
  function circle(x,y,r,paint,border,line=2) {
    ctx.beginPath();
    ctx.arc(x,y,r,0,2*Math.PI);
    if (paint) {ctx.fillStyle=paint; ctx.fill();}
    if (border) {ctx.strokeStyle=border; ctx.lineWidth=line; ctx.stroke();}
  }
  function opacity(alpha,draw) {
    if (alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha *= alpha;
    draw();
    ctx.restore();
  }
  function picture(name, offset=0) {
    const {image,clip} = shots[name];
    ctx.drawImage(image, 0, -Math.round(offset), width, width*clip.height/clip.width);
  }
  function outline(name, key, level, dark=false, pad=4, offset=0) {
    const shot = shots[name], z = width / shot.clip.width;
    const {x,y,width:w,height:h} = shot[key];
    opacity(level, () => box(x*z-pad, y*z-pad-offset, w*z+2*pad, h*z+2*pad,
      z*6+pad,dark?'#dbff8921':'#88da9a26',dark?lime:green,4));
  }
  function cursor(t) {
    const [x,rawY] = pointerAt(t);
    const y = rawY - shift*pan(t)*(1-ramp(t,5.48,6.82));
    assertFits(x >= 0 && x <= width-50 && y >= 0 && y <= stage-62, 'Pointer clipped at ' + t);
    const dt = Math.min(...times.map(at => Math.abs(t-at)));
    for (const start of times) {
      const k = (t - start)/.32;
      if (k < 0 || k > 1) continue;
      const radius = 10+43*(1-(1-k)**2);
      opacity(1-k,()=>{
        circle(x,y,radius,'#c9f67445','#103939',8);
        circle(x,y,radius,null,lime,4);
      });
    }
    ctx.save();
    ctx.translate(x,y);
    const scale = 1.04-.24*(1-ramp(dt,0,.14));
    ctx.scale(scale,scale);
    ctx.rotate(-.17);
    const arrow = new Path2D('M0 0 L4 47 L16 36 L24 56 L34 52 L25 32 L42 32 Z');
    ctx.shadowColor='#09262788';
    ctx.shadowBlur=7;
    ctx.shadowOffsetY=4;
    ctx.fillStyle='#102d2e';
    ctx.fill(arrow);
    ctx.shadowColor='transparent';
    ctx.lineWidth=3.6;
    ctx.strokeStyle='white';
    ctx.lineJoin='round';
    ctx.stroke(arrow);
    ctx.restore();
  }
  const labels = [
    [0, 1, 'Start with ', 'a claim.'],
    [3.4, 2, 'Compare ', 'four rankings.'],
    [5.48, 3, 'BM25 ranks the paper ', '57th.'],
    [7.76, 3, 'MiniLM ranks it ', 'first.'],
    [10.16, 4, 'Check ', 'the evidence.'],
    [11.64, 4, 'It ', 'contradicts the claim.'],
    [13.72, 5, 'Save ', 'the paper.'],
    [15.24, 5, 'Saved ', 'to your reading list.'],
  ];
  function caption(t) {
    const [,step,lead,focus] = labels.findLast(([start]) => start <= t);
    box(0,stage,width,height-stage,0,deep);
    ctx.font='650 47px DM';
    ctx.letterSpacing='-1.25px';
    const w=ctx.measureText(lead).width;
    assertFits(w+ctx.measureText(focus).width < width-270, 'Caption exceeds available width');
    ctx.fillStyle=cream;
    ctx.fillText(lead,38,stage+76);
    ctx.fillStyle=lime;
    ctx.fillText(focus,38+w,stage+76);
    // Five discrete steps remain readable even when GitHub shrinks the preview.
    for (let i=0;i<5;i++) box(width-215+i*37,stage+56,28,8,4,
      i===step-1?lime:i<step-1?'#8ab9ab':'#41605e');
  }
  function assertFits(condition, message) {
    if (!condition) throw new Error(message);
  }
  function frame(t) {
    const scroll = ramp(t,10.81,11.49) * (shots.paper.clip.height*width/shots.paper.clip.width - stage)
      * (1-ramp(t,13.32,13.93));
    const during = (a,b) => ramp(t,a,a+.16)*(1-ramp(t,b-.12,b));
    box(0,0,width,height,0,'#f5f4ed');
    ctx.save();
    ctx.beginPath();ctx.rect(0,0,width,stage);ctx.clip();
    if (t<1.76) {
      const k = ramp(t,1.23,1.76);
      picture('home');
      // Bring the compact search controls up from the bottom of the original view.
      if(k>0) {
        ctx.save();
        const edge = stage - Math.round((stage+31)*k);
        ctx.beginPath();ctx.rect(0,edge,width,stage+31);ctx.clip();
        box(0,0,width,stage,0,'#f5f4ed');
        picture('claim');
        box(0,edge,width,5,0,lime);
        box(0,edge+5,width,26,0,deep);
        ctx.restore();
      }
    } else if (t<claim+.32) {
      picture('claim');
      outline('claim','example',during(2.49,3.32));
    } else if (t<compare+.32) {
      picture('keyword',shift*pan(t));
      outline('keyword','compare',during(4.32,5.44),false,4,shift);
    } else if (t<open+.32) {
      picture('ranks');
      outline('ranks','first',during(5.88,7.8),true,5);
      outline('ranks','semantic',during(7.91,10.12),true,5);
    } else {
      picture(t<save+.20?'paper':'saved',scroll);
      if(t>=11.49 && t<13.4) {
        const shot=shots.paper, z=width/shot.clip.width, v=shot.verdict;
        const k=ramp(t,11.53,11.98);
        opacity(1-ramp(t,13.16,13.37),()=>{
          ctx.globalCompositeOperation='multiply';
          box(z*v.x-6,z*v.y-scroll-4,(z*v.width+12)*k,z*v.height+8,4,'#d9f18c');
        });
      }
      if(t>=14)outline(t<save+.20?'paper':'saved','save',during(14.12,16.44),false,8);
    }
    opacity(ramp(t,.18,.47)*(1-ramp(t,15.8,16.26)),()=>cursor(t));
    ctx.restore();
    caption(t);
    // A quick sweep back to the opening state. The loop has no black frame.
    if(t>=16.34) {
      const edge = Math.round((width+86)*ramp(t,16.34,16.94));
      ctx.save();
      ctx.beginPath();ctx.rect(0,0,edge-43,height);ctx.clip();
      picture('home');
      caption(0);
      ctx.restore();
      box(edge-43,0,39,height,0,deep);
      box(edge-4,0,4,height,0,lime);
    }
  }
  window.render = index => {
    const t = index/fps;
    frame(t);
    return canvas.toDataURL('image/png').split(',')[1];
  };
}

export async function renderPreview(browser, base, destination) {
  const page = await browser.newPage({deviceScaleFactor:3.5, reducedMotion:'reduce'});
  const shots = await capture(page,base);
  await page.close();
  const stage = await browser.newPage();
  const file = '../node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2';
  const font = (await readFile(new URL(file,import.meta.url))).toString('base64');
  await stage.evaluate(compose, {shots,font,fps});
  const temp = await mkdtemp(join(tmpdir(),'scifact-preview-'));
  try {
    for(let i=0;i<duration*fps;i++) {
      const png = await stage.evaluate(n => window.render(n),i);
      await writeFile(join(temp,i+'.png'), Buffer.from(png,'base64'));
    }
    const args = ['-hide_banner','-loglevel','error','-y','-framerate',String(fps),'-i','%d.png'];
    const filter = 'split[a][b];[a]palettegen=max_colors=112:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle';
    execFileSync('ffmpeg', [...args,'-filter_complex',filter,'-loop','0','preview.gif'],{cwd:temp});
    const path = join(temp,'preview.gif');
    const {size} = await stat(path);
    console.log('Preview', duration+'s', fps+' fps', Math.round(size/1024)+' KiB');
    assert.ok(size < 4*1024*1024, 'Preview exceeds the 4 MiB target');
    await copyFile(path,destination);
  } finally {
    await rm(temp,{recursive:true,force:true});
  }
}
