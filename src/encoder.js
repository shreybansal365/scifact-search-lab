import { Tokenizer } from '@huggingface/tokenizers';
import * as ort from 'onnxruntime-web/wasm';
import loaderUrl from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { readJson } from './assets.js';

export async function createEncoder(root) {
  const path = name => new URL('model/' + name, root).href;
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = {
    mjs: new URL(loaderUrl, self.location.href).href,
    wasm: new URL(wasmUrl, self.location.href).href,
  };
  const [spec, config, session] = await Promise.all([
    readJson(path('tokenizer.json')),
    readJson(path('tokenizer_config.json')),
    ort.InferenceSession.create(path('model_quantized.onnx'), {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all',
    }),
  ]);
  const tokenizer = new Tokenizer(spec, config);
  return async text => {
    let { ids } = tokenizer.encode(text, { add_special_tokens: true });
    if (ids.length > 256) ids = [...ids.slice(0, 255), ids.at(-1)];
    const shape = [1, ids.length];
    const result = await session.run({
      input_ids: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), shape),
      attention_mask: new ort.Tensor('int64', new BigInt64Array(ids.length).fill(1n), shape),
      token_type_ids: new ort.Tensor('int64', new BigInt64Array(ids.length), shape),
    });
    const hidden = result.last_hidden_state;
    try {
      const [, tokens, dimensions] = hidden.dims;
      // A single unpadded query has an all-ones attention mask.
      const embedding = new Float32Array(dimensions);
      for (let i = 0; i < dimensions; i++) {
        let sum = 0;
        for (let token = 0; token < tokens; token++) sum += hidden.data[token * dimensions + i];
        embedding[i] = sum / tokens;
      }
      const norm = Math.hypot(...embedding);
      if (!Number.isFinite(norm) || norm === 0) throw new Error('The encoder returned an invalid vector');
      return embedding.map(value => value / norm);
    } finally {
      hidden.dispose();
    }
  };
}
