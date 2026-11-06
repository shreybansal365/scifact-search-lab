# SciFact Search Lab demo and viva guide

**One sentence:** The project finds scientific abstracts related to a claim and measures how well four search algorithms rank the known relevant papers.

Open the [live app](https://shreybansal365.github.io/scifact-search-lab/) and the [benchmark view](https://shreybansal365.github.io/scifact-search-lab/?view=benchmark) before presenting. Start with BM25. If you plan to demo Compare all, use it once beforehand to load the semantic model on the presenting device.

## A three-minute walkthrough

| Time | Show | Explain |
| --- | --- | --- |
| 0:00–0:35 | Click **Breast cancer prognosis**, then open the first abstract. | The query asserts a better outcome. The returned abstract reports a poor outcome and SciFact annotates it as a contradiction. It is useful evidence because it addresses the claim. |
| 0:35–1:15 | Click **Tumor progression**, then **Compare all**. | In the recorded benchmark, MiniLM puts the judged abstract first. BM25 puts it at 57, TF-IDF at 35, and Hybrid RRF at 6. Semantic and exact-term matching can prioritize different papers. |
| 1:15–1:40 | Click **CTCF mutations** and compare. | The keyword methods put the relevant abstract first. MiniLM puts it at 39 and fusion at 6. Fusion improves the average while some individual queries favor a single ranker. |
| 1:40–2:30 | Open **Benchmark**. Point to the table and toggle a curve. | All methods searched 5,183 abstracts for the same 300 claims. Hybrid reached 0.714 nDCG@10 and 96.8% Recall@100. BM25 reached 0.688 and 93.1%. Precision@10 is constrained by sparse labels. |
| 2:30–3:00 | Open **Method** or the code. | Python prepares the corpus and encodes its abstracts. A shared ranker module runs in the browser and in the benchmark. Search works without a server or API key. |

Try a free query such as “How does sleep affect memory?” to demonstrate a search outside the test claims. The results are related abstracts from this fixed collection. Evidence badges appear for labeled claims.

## Explain each method in plain language

- **TF-IDF** rewards words that occur in the document and are uncommon in the collection. Cosine compares the direction of the weighted word vectors.
- **BM25** also rewards rare matching words. It caps the benefit of repeats and accounts for document length.
- **MiniLM** turns text into a vector. Vectors that point in similar directions receive higher similarity scores, even if the words differ.
- **Hybrid RRF** adds points for the positions in two ranked lists. A paper appearing high on both lists can move up. It combines ranks, whose scales are compatible.

## Likely viva questions

**What did you train?** The encoder is a pretrained sentence transformer. The project uses it as a fixed feature extractor. Building document vectors and corpus term statistics is indexing. The experiment uses no task-specific training or test-set tuning.

**What is an inverted index?** It maps a token to the abstracts that contain it and their term frequencies. Keyword scoring visits the matching abstracts instead of scanning every word in every document for each query.

**Why stem the lexical branch and leave the dense branch alone?** Stemming maps variants such as “cells” and “cell” to a shared term. MiniLM expects its own tokenizer and benefits from the surrounding natural text.

**Why is P@10 only 0.095?** With 339 positive pairs over 300 claims, the ideal ranked lists could average at most 0.113 at ten. For most claims the benchmark has one positive judgment. P@10 still divides by ten.

**What is nDCG?** It rewards an early relevant hit more than a late one and divides by the score of a perfect ordering. An nDCG@10 of 0.714 is the average of the normalized scores for the first ten positions.

**How does Recall@100 differ from MAP?** Recall@100 asks how many known relevant abstracts we found within 100 positions. AP weights each relevant hit by precision at its position and divides by the number of known relevant abstracts. MAP averages AP over claims.

**Does the highest score prove a claim?** The score describes relevance. A relevant paper may support or contradict a claim. The evidence labels are supplied by SciFact for specific claim–abstract pairs.

**Why is there no vector database?** The fixed corpus fits in memory. Exhaustive cosine gives a simple exact search baseline. An approximate index could reduce cost for a much larger or frequently changing collection.

**What are the main limitations?** The corpus contains abstracts from a small, mostly biomedical collection. Judgments are incomplete, the encoder truncates long inputs, and browser cold starts depend on network and device speed. One benchmark cannot establish the same ranking gains on other corpora.

**How was the evaluation checked?** Each method was run on the same official 300 test claims and full corpus. The 16 aggregate metrics match ir-measures at six decimal places. The underlying [per-query results](../artifacts/per-query.csv) and [benchmark JSON](../artifacts/benchmark.json) are in the repo.

## Portfolio description

Built and deployed a browser-based search engine for 5,183 scientific abstracts. Implemented TF-IDF, BM25, MiniLM cosine retrieval, and rank fusion. Benchmarked all four on 300 SciFact claims and increased Recall@100 from 93.1% with BM25 to 96.8% with hybrid retrieval.
