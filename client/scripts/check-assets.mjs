import { access, copyFile } from 'node:fs/promises';

const root = new URL('../../', import.meta.url);
const required = [
  'public/data/manifest.json', 'public/data/corpus.json.gz', 'public/data/sparse.json.gz',
  'public/data/vectors.f32.gz', 'public/data/claims.json.gz', 'public/model/model_quantized.onnx',
  'public/model/tokenizer.json', 'public/model/tokenizer_config.json', 'artifacts/benchmark.json',
];
try {
  await Promise.all(required.map(path => access(new URL(path, root))));
} catch (error) {
  console.error('Missing ' + error.path + '. Run npm run data.');
  process.exit(1);
}
await copyFile(new URL('LICENSE', root), new URL('public/licenses/SciFact-Search-Lab.txt', root));
await copyFile(new URL('artifacts/benchmark.json', root), new URL('public/data/benchmark.json', root));
