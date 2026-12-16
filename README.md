# SciFact Search Lab

**Search 5,183 scientific abstracts, compare four rankers and read the evidence behind a claim.** Search runs in your browser, with no account or API key.

A project by [**Shrey Bansal**](https://github.com/shreybansal365)<br>
Built with JavaScript, Python, ONNX Runtime Web and WebAssembly.

[**Open&nbsp;app&nbsp;↗**](https://shreybansal365.github.io/scifact-search-lab/)　[Watch&nbsp;demo&nbsp;(50s)](https://shreybansal365.github.io/scifact-search-lab/walkthrough.mp4)　[Explore&nbsp;300&nbsp;claims](https://shreybansal365.github.io/scifact-search-lab/?view=claims)　[Benchmark](https://shreybansal365.github.io/scifact-search-lab/?view=benchmark)

[![Test and deploy](https://github.com/shreybansal365/scifact-search-lab/actions/workflows/pages.yml/badge.svg)](https://github.com/shreybansal365/scifact-search-lab/actions/workflows/pages.yml)
[![Version](https://img.shields.io/github/v/release/shreybansal365/scifact-search-lab?color=176651&label=release)](https://github.com/shreybansal365/scifact-search-lab/releases)
[![Project terms](https://img.shields.io/badge/terms-All%20rights%20reserved-173b3b)](LICENSE)

[![For claim 1088, BM25 ranks the relevant paper 57th and MiniLM ranks it first. The reader sees how the paper contradicts the claim and saves it to a reading list.](docs/walkthrough.gif)](https://shreybansal365.github.io/scifact-search-lab/)

## Why compare rankings?

For [claim 1088](https://shreybansal365.github.io/scifact-search-lab/?view=claims#find=1088), BM25 puts the relevant paper at **57**. MiniLM puts it at **1**. Combining their rankings moves the paper to **6**. On [claim 1024](https://shreybansal365.github.io/scifact-search-lab/?view=claims#find=1024), the same fusion rule moves the relevant paper *down* from first to sixth.

Open either claim and choose **Compare live**. Select a rank in the dark strip to read the paper, even if it falls below the four visible results. All 300 built-in claims work without downloading the MiniLM model.

![Live rankings for claim 1088 with shortcuts to the first relevant hit for each method](docs/screenshots/compare.png)

| Try it | What to look for |
| --- | --- |
| [Read a contradiction](https://shreybansal365.github.io/scifact-search-lab/?view=claims#find=51) | A paper can directly address a claim and contradict it. Badges and rationale sentences come from the SciFact annotations for the matching claim and paper. |
| [Find cases where BM25 wins](https://shreybansal365.github.io/scifact-search-lab/?view=claims#group=loss) | Filter by the difference in nDCG@10, then inspect the rank of the first judged hit. The two measures answer different questions. |
| [Search your own question](https://shreybansal365.github.io/scifact-search-lab/#q=How+does+sleep+affect+memory%3F) | Compare exact terms and semantic similarity. An original query gets a ranking without a generated verdict. |
| [Collect papers](https://shreybansal365.github.io/scifact-search-lab/?view=saved) | Save papers with their search context, add reading notes and export Markdown with links back to the abstracts. |

<details>
<summary><strong>See the claim explorer, evidence view, reading list and mobile layout</strong></summary>

![Claims filtered and compared by rank](docs/screenshots/claims.png)

![The highlighted sentence contradicts claim 51 about ALDH1 and breast cancer outcomes](docs/screenshots/evidence.png)

![Reading list with a note and an export action](docs/screenshots/saved.png)

<a href="docs/screenshots/mobile-home.png"><img src="docs/screenshots/mobile-home.png" width="30%" alt="Enlarge the mobile home screen with search above the map"></a>
<a href="docs/screenshots/mobile.png"><img src="docs/screenshots/mobile.png" width="30%" alt="Enlarge the mobile keyword results for claim 51"></a>
<a href="docs/screenshots/mobile-benchmark.png"><img src="docs/screenshots/mobile-benchmark.png" width="30%" alt="Enlarge the benchmark metrics on a phone"></a>

[Step-by-step walkthrough](docs/demo-guide.md) · [Demo transcript](docs/demo-guide.md#transcript) · [Home page](docs/screenshots/search.png) · [Benchmark page](docs/screenshots/benchmark.png)

</details>

## Benchmark results

Each method ranked the same collection against **300 BEIR SciFact test claims** with **339 positive judgments**. These claims come from the original SciFact development set. The 809 BEIR training claims were excluded. All methods used fixed parameters.

| Ranker | P@10 | Recall@100 | MAP | nDCG@10 | Warm p50 |
| --- | ---: | ---: | ---: | ---: | ---: |
| TF-IDF | 0.0910 | 0.9299 | 0.6118 | 0.6636 | **0.57 ms** |
| BM25 | 0.0910 | 0.9309 | 0.6446 | 0.6877 | 0.58 ms |
| MiniLM | 0.0893 | 0.9267 | 0.6101 | 0.6521 | 4.54 ms |
| **Hybrid RRF** | **0.0950** | **0.9683** | **0.6700** | **0.7140** | 5.36 ms |

Fusion improved mean nDCG@10 by **0.0263** over BM25 and Recall@100 by **3.74 percentage points**. On nDCG@10 it won 71 claims, lost 31 and tied 198. The 95% paired bootstrap interval for the nDCG@10 difference was **[0.0035, 0.0485]**. The MAP interval included zero.

The labels are sparse. For 277 claims there is only one judged relevant document. Even an ideal ranking could score at most **0.113** on mean P@10 with these judgments. Unjudged papers count as nonrelevant in the evaluation. The results apply to this collection of mostly biomedical abstracts.

The recorded Apple M1 medians include query encoding when required. They exclude network transfer, index construction and page rendering. Independent evaluation with `ir_measures` matched all 16 quality metrics to six decimal places.

[Measured results](artifacts/benchmark.json) · [1,200 individual rankings summarized as CSV](artifacts/per-query.csv) · [Paired bootstrap intervals](artifacts/analysis.json) · [Precision–recall curves](artifacts/precision-recall.png)

## How search works

![An inverted index supplies keyword rankings, MiniLM supplies dense rankings, and RRF combines BM25 and MiniLM](artifacts/pipeline.png)

1. **Prepare the collection.** [Python](scripts/prepare.py) checks the data, tokenizer and model hashes, verifies the splits and encodes titles and abstracts. Labels stay out of the ranking inputs.
2. **Search by term.** The inverted index contains 26,360 distinct terms. TF-IDF uses cosine similarity. BM25 uses `k₁ = 1.2` and `b = 0.75`.
3. **Search by meaning.** A frozen, quantized MiniLM encoder reads up to 256 tokens per input. Mean pooling and normalization produce a 384-dimensional vector. Exact cosine search scores every abstract.
4. **Combine positions.** Reciprocal rank fusion adds `1 / (60 + rank)` for each appearance in the first 1,000 positions of the BM25 and MiniLM lists. This avoids comparing raw scores across unrelated scales.

**Built-in claims.** The browser fetches [verified MiniLM vectors](artifacts/reference/) for the claims and abstracts on the first semantic comparison, about **7.8 MB** in addition to the keyword search data. A web worker computes the rankings on your device. A [browser test](client/scripts/check-claims.mjs) compares all 1,200 first-relevant ranks with the recorded benchmark before deployment.

**Your own questions.** BM25 and TF-IDF use only the keyword index. When you ask a new question with MiniLM, Hybrid RRF or Compare all, the browser loads the model and WebAssembly runtime on demand. You can switch to keyword search while they load. The interactive map shows a two-dimensional projection of 314 papers. Semantic search uses the full 384 dimensions for all 5,183 abstracts.

## Check the results yourself

The [per-claim scores](artifacts/per-query.csv) contain 1,200 rows, one per claim and ranker. To check a specific example, filter the CSV by query ID `1088` and compare the four first-hit ranks with the [live comparison](https://shreybansal365.github.io/scifact-search-lab/?view=claims#find=1088).

With Node.js 24, you can check the full table without installing dependencies or downloading a model.

```bash
git clone https://github.com/shreybansal365/scifact-search-lab.git
cd scifact-search-lab
npm test
npm run verify
```

The [score verifier](src/claims.js) checks for missing and duplicate scores, recalculates the 16 aggregate metrics and checks the paired differences and win counts. The [metric definitions](src/metrics.js) and [tests](tests/metrics.test.js) show how the evaluation handles cutoffs and relevant papers missing from a ranking.

To inspect how the data is prepared, see the [dataset checks and encoder](scripts/prepare.py), [reference vectors](artifacts/reference/) and [bootstrap analysis](scripts/figures.py). The [deployment workflow](.github/workflows/pages.yml) reruns all four rankers on the 300 claims, compares the results with the recorded metrics and tests the hosted interface before publishing.

## Project scope and privacy

The [live app](https://shreybansal365.github.io/scifact-search-lab/) runs all four search methods. This repository includes the evaluation code, data preparation, results, tests and deployment workflow. The editable ranking engine, command-line search and web interface are stored in an [encrypted source archive](client/). The browser downloads the compiled application to run searches locally.

The application needs no account, database or inference service. Reading notes stay in the browser unless exported. New search links contain the query, so share them deliberately. [Privacy and security details](SECURITY.md)

## Sources and credits

- [SciFact](https://github.com/allenai/scifact) by Wadden et al. supplies the claims, abstracts and evidence annotations. [Paper](https://aclanthology.org/2020.emnlp-main.609/) · [Original data](https://scifact.s3-us-west-2.amazonaws.com/release/latest/data.tar.gz)
- [BEIR](https://github.com/beir-cellar/beir) by Thakur et al. supplies the retrieval split and judgments. [Download SciFact for BEIR](https://public.ukp.informatik.tu-darmstadt.de/thakur/BEIR/datasets/scifact.zip)
- [MiniLM](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) uses a [pinned ONNX conversion](https://huggingface.co/Xenova/all-MiniLM-L6-v2/tree/751bff37182d3f1213fa05d7196b954e230abad9) and [ONNX Runtime Web](https://github.com/microsoft/onnxruntime).

## Terms of use

© 2026 [Shrey Bansal](https://github.com/shreybansal365) · All rights reserved.

You can use the hosted app, share links and check the published scores locally. Reusing the original code or media, redistributing them or hosting a copy requires prior written permission.

[Project terms](LICENSE) · [Third-party licenses and data credits](THIRD_PARTY_NOTICES.md)
