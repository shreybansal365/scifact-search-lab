import { readFile, readdir, lstat } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
const dist = new URL('../dist/',import.meta.url);
const root = new URL('../../', import.meta.url);
const files = await readdir(dist, {recursive:true});
const home = await readFile(new URL('index.html', dist),'utf8');
const claimVectors = await readFile(new URL('data/queries.f32.gz', dist));
assert.ok(claimVectors.equals(await readFile(new URL('artifacts/reference/queries.f32.gz', root))),
  'Claim vectors differ from the verified reference');
assert.ok(claimVectors.length < 512 * 1024, 'Claim vectors exceed the 512 KiB budget');
const demo = await readFile(new URL('walkthrough.mp4', dist));
assert.ok(demo.equals(await readFile(new URL('docs/walkthrough.mp4', root))), 'Stale walkthrough in build');
// The MP4 metadata must precede the media payload so playback can begin during download.
const start = demo.indexOf('moov');
const end = demo.indexOf('mdat');
assert.ok(start > 0 && start < end, 'Export the walkthrough with MP4 fast start');
const metadata = demo.subarray(start, end);
assert.ok(metadata.includes('vide') && metadata.includes('avc1'), 'Missing H.264 picture');
assert.ok(metadata.includes('soun') && metadata.includes('mp4a'), 'Missing AAC narration');
for (const item of ['preview.png','mark.svg','data/sparse.json.gz','data/corpus.json.gz','data/vectors.f32.gz','model/model_quantized.onnx']) {
  assert.ok(files.includes(item), 'Missing file in build: '+item);
}
const terms = 'licenses/SciFact-Search-Lab.txt';
assert.ok(home.includes('href="./' + terms + '"'), 'Missing link to project terms');
assert.deepEqual(await readFile(new URL(terms, dist)), await readFile(new URL('LICENSE', root)),
  'Published project terms differ from LICENSE');
assert.ok(!files.includes('licenses/SciFact-MIT.txt'), 'Obsolete project license in build');
for (const notice of ['Apache-2.0.txt', 'DM-Sans-OFL.txt', 'Newsreader-OFL.txt',
  'ONNX-Runtime-MIT.txt', 'ONNX-ThirdPartyNotices.txt', 'Stemmer-MIT.txt']) {
  assert.deepEqual(await readFile(new URL('licenses/' + notice, dist)),
    await readFile(new URL('public/licenses/' + notice, root)), 'Changed notice: ' + notice);
}
for (const file of files) {
  const path = new URL(file, dist);
  const stat = await lstat(path);
  assert.ok(!stat.isSymbolicLink() && !/(^|\/)(\.|src\/|tests\/)|\.(map|pem|key|ts|docx|pptx|pdf)$/.test(file),file);
  if (!stat.isFile()) continue;
  assert.ok(/^(assets|licenses|model|data)\/|^(mark\.svg|index\.html|preview\.png|walkthrough\.mp4)$/.test(file),file);
  if (/\.(js|css|html|mjs)$/.test(file)) {
    const body = await readFile(path,'utf8');
    assert.ok(!body.includes(resolve('..')) && !/sourceMappingURL=(?:data:|\S+\.map)|\b\d{2}FE\d{2}[A-Z]{3}\d{5}\b/i.test(body),file);
  }
}
assert.match(home, /Content-Security-Policy/);
assert.match(home, /no-referrer/);
console.log('Deployment manifest and public asset checks passed.');
