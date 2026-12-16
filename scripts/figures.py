"""Render benchmark figures and derive paired comparisons from the recorded runs."""

import csv
import gzip
import json
from collections import defaultdict
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from matplotlib.patches import FancyArrowPatch, FancyBboxPatch

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "artifacts"
DATA = ROOT / "public/data"
NAMES = {"bm25": "BM25", "tfidf": "TF-IDF", "dense": "MiniLM", "rrf": "Hybrid RRF"}
COLORS = {"bm25": "#234e70", "tfidf": "#a15518", "dense": "#704584", "rrf": "#087863"}
STYLES = {"bm25": "--", "tfidf": ":", "dense": "-.", "rrf": "-"}
INK = "#163338"
SUBTLE = "#53676a"

plt.rcParams.update({
    "font.family": "DejaVu Sans", "font.size": 10, "axes.labelcolor": INK,
    "text.color": INK, "axes.spines.top": False, "axes.spines.right": False,
    "axes.edgecolor": "#b8c5c5", "xtick.color": SUBTLE, "ytick.color": SUBTLE,
    "grid.color": "#e2ebeb", "savefig.facecolor": "white",
})


def save(fig, name):
    fig.savefig(OUT / (name + ".png"), dpi=240, bbox_inches="tight", pad_inches=0.15)
    svg = OUT / (name + ".svg")
    fig.savefig(svg, bbox_inches="tight", pad_inches=0.15, metadata={"Date": None})
    svg.write_text("\n".join(line.rstrip() for line in svg.read_text().splitlines()) + "\n")
    plt.close(fig)


def precision_recall(benchmark):
    fig, ax = plt.subplots(figsize=(7.0, 3.7), layout="constrained")
    for method, result in benchmark["results"].items():
        ax.plot(benchmark["recall"], result["precision"], label=NAMES[method], color=COLORS[method],
                linestyle=STYLES[method], linewidth=2, marker="o", markersize=2.6)
    ax.set(xlim=(0, 1), ylim=(0, 1), xlabel="Recall", ylabel="Interpolated precision")
    ax.set_title("Precision and recall on 300 SciFact test claims", loc="left", pad=11, weight="bold")
    ax.set_xticks(benchmark["recall"])
    ax.grid(axis="y")
    ax.legend(frameon=False, loc="upper right", ncol=2)
    save(fig, "precision-recall")


def dataset_figure(benchmark):
    lengths = [len(doc["text"].split()) for doc in json.loads(gzip.decompress((DATA / "corpus.json.gz").read_bytes()))]
    fig, (left, right) = plt.subplots(1, 2, figsize=(7.0, 2.95), layout="constrained")
    bins = np.arange(0, 641, 40)
    left.hist(np.minimum(lengths, 620), bins=bins, color="#087863", edgecolor="white")
    median = benchmark["abstractWords"]["p50"]
    left.axvline(median, color=INK, linestyle="--", linewidth=1.2, label=f"Median {median} words")
    left.set(xlabel="Words per abstract", ylabel="Abstracts")
    left.set_title("Corpus length", loc="left", weight="bold")
    left.legend(frameon=False, fontsize=8)
    left.set_xticks([0, 120, 240, 360, 480, 620], ["0", "120", "240", "360", "480", "600+"])
    counts = benchmark["relevantCounts"]
    bars = right.bar(counts.keys(), counts.values(), color="#234e70", width=0.58)
    right.bar_label(bars, padding=3, fontsize=9)
    right.set(xlabel="Judged relevant abstracts", ylabel="Test claims", ylim=(0, max(counts.values()) * 1.14))
    right.set_title("Relevance per claim", loc="left", weight="bold")
    save(fig, "dataset-profile")


def pipeline_figure():
    fig, ax = plt.subplots(figsize=(7.3, 3.2))
    ax.set(xlim=(0, 12), ylim=(0, 5))
    ax.axis("off")
    boxes = [
        (0.15, 2.02, 2.05, 0.9, "Claim or\nquestion", "#f0f5f5"),
        (3.00, 3.41, 2.44, 0.92, "Sparse tokens\nInverted index", "#e7f0f5"),
        (3.00, 0.64, 2.44, 0.92, "MiniLM encoder\n384-D vectors", "#f0eaf3"),
        (6.17, 3.41, 2.04, 0.92, "TF-IDF & BM25", "#e7f0f5"),
        (6.17, 0.64, 2.04, 0.92, "Dense cosine", "#f0eaf3"),
        (9.34, 2.02, 2.45, 0.9, "Hybrid RRF\nBM25 + dense", "#e5f2ec"),
    ]
    for x, y, width, height, label, color in boxes:
        ax.add_patch(FancyBboxPatch((x, y), width, height, boxstyle="round,pad=0.04,rounding_size=0.12",
                                   facecolor=color, edgecolor="#acc1c2", linewidth=1))
        ax.text(x + width / 2, y + height / 2, label, ha="center", va="center", fontsize=9)
    for start, end in [((2.22, 2.59), (2.97, 3.73)), ((2.22, 2.31), (2.97, 1.23)),
                       ((5.46, 3.87), (6.14, 3.87)), ((5.46, 1.1), (6.14, 1.1)),
                       ((8.23, 3.7), (9.31, 2.69)), ((8.23, 1.29), (9.31, 2.25))]:
        ax.add_patch(FancyArrowPatch(start, end, arrowstyle="-|>", mutation_scale=10, color="#58797c"))
    ax.text(8.67, 3.52, "BM25", fontsize=8, color=SUBTLE, ha="left")
    ax.text(8.67, 1.2, "MiniLM", fontsize=8, color=SUBTLE, ha="left")
    save(fig, "pipeline")


def analysis(benchmark):
    runs = defaultdict(dict)
    with (OUT / "per-query.csv").open() as source:
        for row in csv.DictReader(source):
            runs[row["method"]][row["query_id"]] = row
    ids = sorted(runs["rrf"])
    sample = np.random.default_rng(71).integers(0, len(ids), size=(10000, len(ids)))
    paired = {}
    for metric in ("precision_at_10", "recall_at_100", "average_precision", "ndcg_at_10"):
        delta = np.array([float(runs["rrf"][id][metric]) - float(runs["bm25"][id][metric]) for id in ids])
        paired[metric] = {
            "delta": float(delta.mean()),
            "percentile95": np.quantile(delta[sample].mean(axis=1), [0.025, 0.975]).tolist(),
            "higher": int((delta > 1e-10).sum()), "lower": int((delta < -1e-10).sum()),
            "equal": int((abs(delta) <= 1e-10).sum()),
        }
    result = {"samples": len(sample), "seed": 71, "comparison": "Hybrid RRF minus BM25", "paired": paired}
    (OUT / "analysis.json").write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps(result, indent=2))


def projection(benchmark):
    matrix = np.frombuffer(gzip.decompress((DATA / "vectors.f32.gz").read_bytes()), dtype="<f4")
    matrix = matrix.reshape(benchmark["documents"], benchmark["dimensions"]).astype(np.float64)
    centered = matrix - matrix.mean(axis=0)
    _, vectors = np.linalg.eigh(centered.T @ centered)
    axes = vectors[:, -2:][:, ::-1]
    coords = centered @ axes
    bounds = np.quantile(coords, [0.005, 0.995], axis=0)
    normalized = (coords - bounds[0]) / (bounds[1] - bounds[0])
    indices = np.random.default_rng(51).choice(len(matrix), 320, replace=False)
    points = normalized[indices]
    mask = np.all((points >= 0) & (points <= 1), axis=1)
    docs = json.loads(gzip.decompress((DATA / "corpus.json.gz").read_bytes()))
    samples = [[*xy, docs[i]["id"], docs[i]["title"]]
               for xy, i in zip(np.round(points[mask], 4).tolist(), indices[mask])]
    (OUT / "projection.json").write_text(json.dumps(samples, ensure_ascii=False, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    benchmark = json.loads((OUT / "benchmark.json").read_text())
    precision_recall(benchmark)
    dataset_figure(benchmark)
    pipeline_figure()
    analysis(benchmark)
    projection(benchmark)
