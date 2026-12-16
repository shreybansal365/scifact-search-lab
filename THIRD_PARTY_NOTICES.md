# Third-party notices

The [project terms](LICENSE) apply to Shrey Bansal’s original work. The software, data, models and fonts below retain their own licenses.

| Material | Source and terms |
| --- | --- |
| Scientific claims and evidence rationales | SciFact, Wadden et al. (2020), [upstream license and attribution](https://github.com/allenai/scifact/blob/master/LICENSE.md). [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Claims and rationale sentences are displayed with their original labels. The app changes the packaging and uses short query-dependent excerpts in result cards. |
| Corpus abstracts | SciFact's subset of the Semantic Scholar [S2ORC](https://github.com/allenai/s2orc) corpus, [ODC-By 1.0](https://opendatacommons.org/licenses/by/1-0/) per the [SciFact license](https://github.com/allenai/scifact/blob/master/LICENSE.md). Titles and abstracts are indexed and repackaged for retrieval. Underlying articles may carry their own terms. |
| BEIR corpus and retrieval judgments | Thakur et al., [BEIR SciFact dataset and split](https://github.com/beir-cellar/beir/wiki/Datasets-available), derived from the above data. |
| Quantized MiniLM model and tokenizer | [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2), distributed as [Xenova's ONNX conversion](https://huggingface.co/Xenova/all-MiniLM-L6-v2/tree/751bff37182d3f1213fa05d7196b954e230abad9) under [Apache 2.0](public/licenses/Apache-2.0.txt). |
| ONNX Runtime Web | [Microsoft ONNX Runtime](https://github.com/microsoft/onnxruntime), [MIT](public/licenses/ONNX-Runtime-MIT.txt) and [third-party notices](public/licenses/ONNX-ThirdPartyNotices.txt). |
| Tokenizers.js | [Hugging Face Tokenizers.js](https://github.com/huggingface/tokenizers.js), Apache 2.0. |
| Porter stemming implementation | [stemmer](https://github.com/words/stemmer), [MIT](public/licenses/Stemmer-MIT.txt). |
| DM Sans and Newsreader | [DM Sans](public/licenses/DM-Sans-OFL.txt) and [Newsreader](public/licenses/Newsreader-OFL.txt), SIL Open Font License 1.1, packaged by Fontsource. |
| Demo narration | The walkthrough uses speech synthesized locally with [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) and [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx). The video contains the rendered voice track only. |

The model and data checksums are recorded in [the preparation script](scripts/prepare.py) and [the benchmark manifest](artifacts/benchmark.json).
