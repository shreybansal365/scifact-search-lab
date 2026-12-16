"""Check the exported rankings against ir_measures/trec_eval."""

import csv
import gzip
import io
import json
import zipfile
from pathlib import Path

import ir_measures
from ir_measures import AP, P, Recall, nDCG

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".cache"
expected = json.loads((ROOT / "artifacts/benchmark.json").read_text())["results"]
if (CACHE / "scifact.zip").is_file():
    with zipfile.ZipFile(CACHE / "scifact.zip") as archive:
        test = csv.DictReader(io.StringIO(archive.read("scifact/qrels/test.tsv").decode()), delimiter="\t")
        judgments = [ir_measures.Qrel(row["query-id"], row["corpus-id"], int(row["score"])) for row in test]
else:
    with gzip.open(ROOT / "public/data/claims.json.gz", "rt", encoding="utf-8") as stream:
        judgments = [ir_measures.Qrel(row["id"], doc, 1) for row in json.load(stream) for doc in row["relevant"]]
if len(judgments) != 339:
    raise ValueError("Expected 339 positive BEIR judgments")

measures = {P @ 10: "p10", Recall @ 100: "recall100", AP: "map", nDCG @ 10: "ndcg10"}
for method, values in expected.items():
    actual = ir_measures.calc_aggregate(measures, judgments, ir_measures.read_trec_run(str(CACHE / f"{method}.trec")))
    for measure, value in actual.items():
        if abs(value - values[measures[measure]]) > 0.00000051:
            raise ValueError(f"{method} {measure}: expected {values[measures[measure]]}, got {value}")
    print(f"{method}: {', '.join(f'{measure}={value:.6f}' for measure, value in actual.items())}")
print("All 16 aggregate values match ir_measures at six decimal places.")
