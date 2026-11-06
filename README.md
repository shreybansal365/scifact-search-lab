<p align="center"><img src="public/mark.svg" alt="" width="54" /></p>
<h1 align="center">SciFact Search Lab</h1>
<p align="center">Find the paper behind the claim. A scientific abstract search engine and a reproducible retrieval benchmark.</p>

<p align="center">
  <a href="https://shreybansal365.github.io/scifact-search-lab/"><strong>Open the live search app</strong></a>
  · <a href="https://shreybansal365.github.io/scifact-search-lab/?view=benchmark">Benchmark</a>
  · <a href="docs/demo-guide.md">Demo guide</a>
</p>

[![Test and deploy](https://github.com/shreybansal365/scifact-search-lab/actions/workflows/pages.yml/badge.svg)](https://github.com/shreybansal365/scifact-search-lab/actions/workflows/pages.yml)
![Abstracts](https://img.shields.io/badge/abstracts-5%2C183-173b3b)
![License](https://img.shields.io/badge/code-MIT-09674f)

![SciFact Search Lab home with the search controls, four rankers, and a PCA map of corpus embeddings](docs/screenshots/search.png)

Enter a claim or question to rank **5,183 scientific abstracts** with TF-IDF, BM25, MiniLM, or Hybrid RRF. Open an abstract to read the paper summary and, for an exact annotated claim, the original SciFact support or contradiction rationale. **Compare all** puts the top results from the four methods side by side.

Try the **Breast cancer prognosis** example and open the first result. The abstract is relevant because it addresses the claim, and the original annotation shows that its findings contradict it. The ranking score measures retrieval relevance.

## What the benchmark found

All four methods searched the same corpus for **300 BEIR SciFact test claims** with **339 positive query–document judgments**. This is BEIR's retrieval test split, derived from the original SciFact development split.

| Ranker | P@10 | Recall@100 | MAP | nDCG@10 | Warm p50 / p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| TF-IDF | 0.0910 | 0.9299 | 0.6118 | 0.6636 | 0.57 / 0.89 ms |
| BM25 | 0.0910 | 0.9309 | 0.6446 | 0.6877 | 0.58 / 0.87 ms |
| MiniLM | 0.0893 | 0.9267 | 0.6101 | 0.6521 | 4.54 / 5.63 ms |
| **Hybrid RRF** | **0.0950** | **0.9683** | **0.6700** | **0.7140** | 5.36 / 6.62 ms |

Hybrid RRF improved nDCG@10 by **0.0263** and Recall@100 by **3.74 percentage points** over BM25. Its nDCG@10 was higher on 71 claims, lower on 31, and equal on 198. The paired bootstrap interval for the MAP difference includes zero. Sparse labels also matter: 277 of 300 claims have one known relevant abstract, so the maximum possible macro P@10 is 0.113 on these judgments.

Latency is from the local Apple M1 CPU benchmark with indexes already loaded. It includes query encoding for MiniLM and fusion, and excludes network and browser rendering. The benchmark implementation matched ir-measures on all 16 aggregate metric values at six decimal places.

| Evidence inspection | Measured comparison |
| --- | --- |
| ![Full abstract and original SciFact contradiction rationale in the result dialog](docs/screenshots/evidence.png) | ![Benchmark page with the four-method metrics table and precision–recall curves](docs/screenshots/benchmark.png) |

<details>
<summary>See the four-way search comparison and mobile layout</summary>

![Four search rankings for the Bcl2 example](docs/screenshots/compare.png)

<img src="docs/screenshots/mobile.png" alt="Search results and method controls at a 390-pixel mobile viewport" width="300" />

</details>

## How it works

![Data flow from claim to sparse, dense, and hybrid rankings](artifacts/pipeline.svg)

1. **Prepare the corpus.** Download and verify the pinned BEIR and SciFact releases. Index title plus abstract. The original rationale annotations are kept separately from ranking inputs.
2. **Build a sparse inverted index.** Normalize Unicode, tokenize letters and numbers, remove English stop words, and apply Porter stemming to English words. Keep negation and biomedical identifiers. TF-IDF uses smoothed IDF, log-scaled term frequency, and cosine. BM25 uses k₁ = 1.2 and b = 0.75.
3. **Encode the corpus.** Use the frozen, quantized **all-MiniLM-L6-v2** ONNX model. Truncate at 256 tokens, mean-pool over unmasked tokens, and L2-normalize each 384-dimensional vector. Dense search scores every abstract by cosine similarity.
4. **Fuse ranks.** RRF adds 1 / (60 + rank) for each appearance in the first 1,000 results of BM25 and MiniLM. The shared rankers break ties by document order.
5. **Serve the browser app.** Python prepares the assets, and the same JavaScript ranking code runs in Node for evaluation and in a web worker for the demo. ONNX Runtime Web encodes semantic queries locally. Keyword search skips the model and dense vector downloads.

The corpus, inverted index, vectors, and model are static assets. The deployed app uses **no API key, database, or inference server**. MiniLM and Hybrid RRF fetch about 44 MB of model, vectors, and WebAssembly runtime on first use, with browser caching thereafter. Keyword search remains available if semantic initialization fails.

## Run locally

Use Node.js 22.12 or later, Python 3.12, and [uv](https://docs.astral.sh/uv/getting-started/installation/). The first run downloads the pinned public data and model files and encodes the corpus on CPU.

```bash
git clone https://github.com/shreybansal365/scifact-search-lab.git
cd scifact-search-lab
npm ci
uv sync --locked
npm run data
npm run dev
```

Open the local URL printed by Vite. The published benchmark is committed in `artifacts/benchmark.json`. To regenerate it and the figures, run:

```bash
npm run benchmark
npm test
npm run build
npm run preview
```

For an independent metric cross-check, export the full ranks in TREC format and run the reference evaluator:

```bash
node scripts/benchmark.mjs --trec
uv run --with ir-measures python scripts/verify_metrics.py
```

The automated browser smoke check can run against a local preview or the public site. It exercises arbitrary and labeled queries, the abstract dialog, the semantic model, fusion, the chart, and a mobile viewport:

```bash
npx playwright install chromium
SMOKE_URL=http://127.0.0.1:4173/ node scripts/smoke.mjs
```

## Reproducibility and deployment

| Path | Purpose |
| --- | --- |
| [scripts/prepare.py](scripts/prepare.py) | Dataset checks, provenance, tokenizer and ONNX encoding |
| [src/ir.js](src/ir.js) | Shared preprocessing, inverted index, and four rankers |
| [src/search-worker.js](src/search-worker.js) | Browser search worker and lazy semantic loading |
| [scripts/benchmark.mjs](scripts/benchmark.mjs) | Full-corpus evaluation, timings, and optional TREC exports |
| [artifacts/benchmark.json](artifacts/benchmark.json) | Aggregate scores, configuration, and precision–recall points |
| [artifacts/per-query.csv](artifacts/per-query.csv) | Per-query scores, first relevant ranks, and timings |
| [artifacts/analysis.json](artifacts/analysis.json) | Paired bootstrap intervals and win/loss counts |
| [.github/workflows/pages.yml](.github/workflows/pages.yml) | Locked dependency setup, corpus rebuild, tests, and GitHub Pages deployment |

The evaluation uses binary relevance. P@10 divides by 10, Recall@100 divides by all known relevant abstracts, MAP averages AP over returned rankings, and nDCG@10 discounts hits by their position. The [precision–recall figure](artifacts/precision-recall.svg) macro-averages each claim's interpolated precision at 11 recall thresholds. The model and retrieval parameters were fixed for this experiment. The BEIR training judgments are not used for fitting or evaluation.

The Pages workflow rebuilds the app from the public sources and publishes `dist/`. A built copy can also be served by any static host over HTTPS. The generated corpus and model assets are excluded from Git history.

The [versioned release](https://github.com/shreybansal365/scifact-search-lab/releases/tag/v1.0.0) includes a ready-to-serve copy of the deployed app with its corpus and model assets. Unzip it and run `python -m http.server 8000` in the extracted directory to use that snapshot locally.

## Scope

SciFact is a small, mainly biomedical benchmark of abstracts with incomplete judgments. The reported ranking differences apply to this split and configuration. The app retrieves potentially relevant papers for a query. Its support and contradiction badges are dataset annotations for the matching claim and abstract pair. Novel queries receive ranked abstracts without verdicts.

## Credits

- Wadden et al. [Fact or Fiction: Verifying Scientific Claims](https://aclanthology.org/2020.emnlp-main.609/) (EMNLP 2020).
- Thakur et al. [BEIR: A Heterogeneous Benchmark for Zero-shot Evaluation of Information Retrieval Models](https://arxiv.org/abs/2104.08663) (NeurIPS Datasets and Benchmarks 2021).
- Robertson and Zaragoza. [The Probabilistic Relevance Framework: BM25 and Beyond](https://doi.org/10.1561/1500000019) (2009).
- Reimers and Gurevych. [Sentence-BERT](https://aclanthology.org/D19-1410/) (EMNLP-IJCNLP 2019). Encoder [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2), [Xenova ONNX conversion](https://huggingface.co/Xenova/all-MiniLM-L6-v2).
- Cormack, Clarke, and Büttcher. [Reciprocal Rank Fusion](https://doi.org/10.1145/1571941.1572114) (SIGIR 2009).

Project code is [MIT-licensed](LICENSE). Dataset, model, runtime, and font terms are listed in [Third-party notices](THIRD_PARTY_NOTICES.md).
