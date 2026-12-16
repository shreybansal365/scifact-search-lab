"""Rebuild the cross-platform benchmark inputs without re-encoding on this CPU."""

import gzip
import hashlib
import json
import shutil

import numpy as np

from prepare import CACHE, DATA, DIM, ROOT, prepare_inputs, write_json, write_manifest

REF = ROOT / "artifacts/reference"


def checked(path, hashes):
    content = gzip.decompress(path.read_bytes())
    if hashlib.sha256(content).hexdigest() != hashes[path.name]:
        raise ValueError(f"Reference checksum mismatch in {path.name}")
    return content


def main():
    _, _, counts = prepare_inputs()
    recorded = json.loads((ROOT / "artifacts/benchmark.json").read_text())
    write_manifest(counts, recorded["encoderThreads"])
    info = json.loads((REF / "manifest.json").read_text())
    hashes = info["sha256"]
    docs = json.loads(checked(DATA / "corpus.json.gz", hashes))
    claims = json.loads(checked(DATA / "claims.json.gz", hashes))
    if len(docs) != 5183 or len(claims) != 300 or info["dimensions"] != DIM:
        raise ValueError("Corpus or embedding dimensions differ from reference")
    if info["queryOrder"] != [c["id"] for c in claims]:
        raise ValueError("Claim ordering differs from reference")
    for name, count in (("documents", len(docs)), ("queries", len(claims))):
        path = REF / (name + ".f32.gz")
        matrix = np.frombuffer(checked(path, hashes), dtype="<f4").reshape(count, DIM)
        if not np.allclose(np.linalg.norm(matrix, axis=1), 1, atol=1e-5):
            raise ValueError(f"Invalid {name} vectors")
        if name == "documents":
            shutil.copyfile(path, DATA / "vectors.f32.gz")
        else:
            rows = [{"id": c["id"], "vector": v.tolist(), "encodeMs": None}
                    for c, v in zip(claims, matrix, strict=True)]
            write_json(CACHE / "query-vectors.json", rows)
    (CACHE / "vectors.key").unlink(missing_ok=True)
    print("Verified 5,183 document vectors and 300 query vectors in corpus order.")


if __name__ == "__main__":
    main()
