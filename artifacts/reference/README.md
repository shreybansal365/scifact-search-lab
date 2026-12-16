# Reference embeddings

The two gzip files contain little-endian float32 matrices. Documents have shape 5,183 × 384. Queries have shape 300 × 384. They were regenerated on Apple silicon with the frozen MiniLM model and Python ONNX Runtime 1.31.1, then checked against the [recorded evaluation](../benchmark.json). The vectors contain no relevance judgments or rankings.

[The manifest](manifest.json) records SHA-256 checksums of decompressed bytes and the claim order. Document rows follow the numeric corpus ID order in the pinned SciFact archive. [The data loader](../../scripts/reference.py) checks both the archive and the matrix alignment. The public distribution terms for SciFact and its derivatives are listed in [third-party notices](../../THIRD_PARTY_NOTICES.md).

## Why store both matrices?

The same quantized model can produce slightly different vectors across processor architectures and inference runtimes. A small score change can move a paper across a cutoff. Fixed embeddings let you reproduce the retrieval comparison separately from the inference environment.

Run `npm run verify` to check the published scores. The protected deployment workflow runs the complete ranking engine on the reference vectors. To verify the input files separately, use `uv run --locked python scripts/reference.py` with Python 3.12 and uv. This command downloads the source datasets and model, then checks the data hashes, vector norms and query order. The recorded latency numbers describe the original timed run. Replaying fixed vectors does not measure query encoding time.
