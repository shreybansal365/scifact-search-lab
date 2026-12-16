export const RECALL_GRID = Array.from({ length: 11 }, (_, i) => i / 10);

// Binary relevance, macro-averaged over queries by the benchmark runner.
export function evaluateRanking(ranking, relevant) {
  if (!relevant.size) throw new Error('Expected at least one relevant document');
  let hits = 0;
  let hits10 = 0;
  let hits100 = 0;
  let sumPrecision = 0;
  let dcg = 0;
  let firstRelevant = null;
  const precisionAtRecall = RECALL_GRID.map(() => 0);
  for (let i = 0; i < ranking.length; i++) {
    if (!relevant.has(ranking[i].doc)) continue;
    const rank = i + 1;
    hits++;
    firstRelevant ??= rank;
    if (rank <= 10) {
      hits10++;
      dcg += 1 / Math.log2(rank + 1);
    }
    if (rank <= 100) hits100++;
    const precision = hits / rank;
    const recall = hits / relevant.size;
    sumPrecision += precision;
    RECALL_GRID.forEach((threshold, index) => {
      if (recall >= threshold) precisionAtRecall[index] = Math.max(precisionAtRecall[index], precision);
    });
  }
  let idealDcg = 0;
  for (let rank = 1; rank <= Math.min(10, relevant.size); rank++) idealDcg += 1 / Math.log2(rank + 1);
  return {
    p10: hits10 / 10,
    recall100: hits100 / relevant.size,
    ap: sumPrecision / relevant.size,
    ndcg10: dcg / idealDcg,
    firstRelevant, precisionAtRecall,
  };
}
