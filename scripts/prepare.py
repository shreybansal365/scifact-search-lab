"""Fetch the pinned SciFact sources and encode title + abstract with MiniLM."""

import argparse
import csv
import gzip
import hashlib
import io
import json
import os
import shutil
import tarfile
import time
import urllib.request
import zipfile
from pathlib import Path

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".cache"
DATA = ROOT / "public/data"
MODEL = ROOT / "public/model"
BEIR_URL = "https://public.ukp.informatik.tu-darmstadt.de/thakur/BEIR/datasets/scifact.zip"
BEIR_SHA = "536e14446a0ba56ed1398ab1055f39fe852686ecad24a6306c80c490fa8e0165"
SCIFACT_URL = "https://scifact.s3-us-west-2.amazonaws.com/release/latest/data.tar.gz"
SCIFACT_SHA = "11c621288d41ac144d29b13b0f8503b3820b7d6e8b1f6ff24dff335c196d76be"
MODEL_ID = "Xenova/all-MiniLM-L6-v2"
REVISION = "751bff37182d3f1213fa05d7196b954e230abad9"
MODEL_SHA = "afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1"
MAX_LENGTH = 256
DIM = 384
BATCH = 16


def fetch(url, path, sha256):
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists() and hashlib.sha256(path.read_bytes()).hexdigest() == sha256:
        return
    partial = path.with_suffix(path.suffix + ".part")
    for attempt in range(3):
        try:
            with urllib.request.urlopen(url, timeout=60) as response, partial.open("wb") as output:
                shutil.copyfileobj(response, output)
            if hashlib.sha256(partial.read_bytes()).hexdigest() != sha256:
                raise ValueError(f"Checksum mismatch for {url}")
            partial.replace(path)
            return
        except (OSError, ValueError):
            partial.unlink(missing_ok=True)
            if attempt == 2:
                raise
            time.sleep(attempt + 1)


def rows(content):
    return [json.loads(line) for line in content.splitlines() if line.strip()]


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


def write_gzip(path, data):
    path.write_bytes(gzip.compress(data, compresslevel=6, mtime=0))


def load_dataset():
    with zipfile.ZipFile(CACHE / "scifact.zip") as archive:
        docs = [
            {"id": row["_id"], "title": row["title"], "text": row["text"]}
            for row in rows(archive.read("scifact/corpus.jsonl"))
        ]
        docs.sort(key=lambda doc: int(doc["id"]))
        queries = {row["_id"]: row["text"] for row in rows(archive.read("scifact/queries.jsonl"))}
        splits = {}
        for split in ("train", "test"):
            qrels = {}
            reader = csv.DictReader(io.StringIO(archive.read(f"scifact/qrels/{split}.tsv").decode()), delimiter="\t")
            for row in reader:
                if row["score"] != "1":
                    raise ValueError("Expected binary positive BEIR SciFact judgments")
                qrels.setdefault(row["query-id"], []).append(row["corpus-id"])
            splits[split] = qrels
    doc_ids = {doc["id"] for doc in docs}
    if len(docs) != len(doc_ids) or any(not (doc["title"] and doc["text"]) for doc in docs):
        raise ValueError("Corpus has duplicate IDs or empty title/abstract fields")
    counts = {
        "documents": len(docs),
        "trainQueries": len(splits["train"]),
        "trainJudgments": sum(map(len, splits["train"].values())),
        "testQueries": len(splits["test"]),
        "testJudgments": sum(map(len, splits["test"].values())),
    }
    if list(counts.values()) != [5183, 809, 919, 300, 339]:
        raise ValueError(f"Unexpected SciFact split sizes: {counts}")
    if splits["train"].keys() & splits["test"].keys() or set(queries) != splits["train"].keys() | splits["test"].keys():
        raise ValueError("Invalid query split")
    for qrels in splits.values():
        for relevant in qrels.values():
            if len(set(relevant)) != len(relevant) or not set(relevant) <= doc_ids:
                raise ValueError("Judgment references a missing or duplicate document")

    with tarfile.open(CACHE / "scifact-original.tar.gz", "r:gz") as archive:
        sentences = {str(doc["doc_id"]): doc["abstract"] for doc in rows(archive.extractfile("data/corpus.jsonl").read())}
        annotated = {str(query["id"]): query for query in rows(archive.extractfile("data/claims_dev.jsonl").read())}

    test = []
    for query_id, relevant in sorted(splits["test"].items(), key=lambda row: int(row[0])):
        claim = annotated[query_id]
        if claim["claim"] != queries[query_id]:
            raise ValueError(f"SciFact text differs for test query {query_id}")
        evidence = {
            doc_id: [
                {"label": span["label"], "sentences": [sentences[doc_id][i] for i in span["sentences"]]}
                for span in claim["evidence"][doc_id]
            ]
            for doc_id in relevant if doc_id in claim["evidence"]
        }
        test.append({"id": query_id, "text": queries[query_id], "relevant": relevant, "evidence": evidence})
    return docs, test, counts


class Encoder:
    def __init__(self, threads):
        self.tokenizer = Tokenizer.from_file(str(MODEL / "tokenizer.json"))
        self.tokenizer.enable_truncation(max_length=MAX_LENGTH)
        self.tokenizer.enable_padding(pad_id=0, pad_token="[PAD]")
        options = ort.SessionOptions()
        options.intra_op_num_threads = threads
        options.inter_op_num_threads = 1
        self.session = ort.InferenceSession(
            str(MODEL / "model_quantized.onnx"), sess_options=options, providers=["CPUExecutionProvider"]
        )

    def encode(self, texts):
        batch = self.tokenizer.encode_batch(texts)
        mask = np.array([row.attention_mask for row in batch], dtype=np.int64)
        inputs = {
            "input_ids": np.array([row.ids for row in batch], dtype=np.int64),
            "attention_mask": mask,
            "token_type_ids": np.array([row.type_ids for row in batch], dtype=np.int64),
        }
        hidden = self.session.run(["last_hidden_state"], inputs)[0]
        weights = mask[..., None].astype(np.float32)
        mean = (hidden * weights).sum(axis=1) / weights.sum(axis=1)
        return mean / np.linalg.norm(mean, axis=1, keepdims=True)


def encode_documents(encoder, docs):
    matrix = np.empty((len(docs), DIM), dtype="<f4")
    texts = [f'{doc["title"]} {doc["text"]}' for doc in docs]
    order = sorted(range(len(docs)), key=lambda i: len(texts[i]))
    for offset in range(0, len(order), BATCH):
        indices = order[offset:offset + BATCH]
        matrix[indices] = encoder.encode([texts[i] for i in indices])
        if offset % (BATCH * 32) == 0 or offset + BATCH >= len(order):
            print(f"Embedded {min(offset + BATCH, len(order)):,}/{len(order):,} abstracts", flush=True)
    if not np.isfinite(matrix).all() or not np.allclose(np.linalg.norm(matrix, axis=1), 1, atol=1e-5):
        raise ValueError("Invalid document vectors")
    write_gzip(DATA / "vectors.f32.gz", matrix.tobytes())


def prepare_inputs():
    """Fetch and verify the source datasets and pinned encoder for either build."""
    DATA.mkdir(parents=True, exist_ok=True)
    MODEL.mkdir(parents=True, exist_ok=True)
    fetch(BEIR_URL, CACHE / "scifact.zip", BEIR_SHA)
    fetch(SCIFACT_URL, CACHE / "scifact-original.tar.gz", SCIFACT_SHA)
    docs, test, counts = load_dataset()
    print(counts, flush=True)
    write_gzip(DATA / "corpus.json.gz", json.dumps(docs, ensure_ascii=False, separators=(",", ":")).encode())
    write_gzip(DATA / "claims.json.gz", json.dumps(test, ensure_ascii=False, separators=(",", ":")).encode())
    for name, source, sha in (
        ("tokenizer.json", "tokenizer.json", "da0e79933b9ed51798a3ae27893d3c5fa4a201126cef75586296df9b4d2c62a0"),
        ("tokenizer_config.json", "tokenizer_config.json", "9261e7d79b44c8195c1cada2b453e55b00aeb81e907a6664974b4d7776172ab3"),
        ("model_quantized.onnx", "onnx/model_quantized.onnx", MODEL_SHA),
    ):
        path = CACHE / "model" / name
        fetch(f"https://huggingface.co/{MODEL_ID}/resolve/{REVISION}/{source}", path, sha)
        shutil.copyfile(path, MODEL / name)
    return docs, test, counts


def write_manifest(counts, threads):
    write_json(DATA / "manifest.json", {
        **counts,
        "dataset": "BEIR SciFact",
        "split": "BEIR test (original SciFact development split)",
        "model": MODEL_ID,
        "modelRevision": REVISION,
        "dimensions": DIM,
        "maxTokens": MAX_LENGTH,
        "encodeBatchSize": BATCH,
        "encoderThreads": threads,
        "onnxruntime": ort.__version__,
        "corpusSha256": BEIR_SHA,
        "scifactSha256": SCIFACT_SHA,
        "modelSha256": MODEL_SHA,
    })


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--threads", type=int, default=min(4, os.cpu_count() or 1))
    parser.add_argument("--skip-evaluation", action="store_true", help="Only prepare assets used by the website")
    args = parser.parse_args()
    docs, test, counts = prepare_inputs()
    # Tie reuse to the actual source and model files, preprocessing and batch parameters.
    signature = hashlib.sha256(Path(__file__).read_bytes()).hexdigest()
    vector_key = CACHE / "vectors.key"
    encoder = None
    if not (vector_key.exists() and vector_key.read_text() == signature and (DATA / "vectors.f32.gz").exists()):
        encoder = Encoder(args.threads)
        encode_documents(encoder, docs)
        vector_key.write_text(signature)
    if not args.skip_evaluation:
        encoder = encoder or Encoder(args.threads)
        encoder.encode(["warm up the sentence encoder"])
        vectors = []
        for query in test:
            start = time.perf_counter()
            vector = encoder.encode([query["text"]])[0]
            vectors.append({"id": query["id"], "vector": vector.tolist(), "encodeMs": (time.perf_counter() - start) * 1000})
        write_json(CACHE / "query-vectors.json", vectors)
    write_manifest(counts, args.threads)
    print("Corpus, claims, and model assets are ready.", flush=True)


if __name__ == "__main__":
    main()
