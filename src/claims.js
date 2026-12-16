const fields = ['precision_at_10', 'recall_at_100', 'average_precision', 'ndcg_at_10'];
const names = ['p10', 'recall100', 'map', 'ndcg10'];
// Read the published score format independently of the application.
const methods = ['bm25', 'tfidf', 'dense', 'rrf'];

// The benchmark writer emits strictly numeric, unquoted columns and one method ID.
export function readScores(csv) {
  const [header, ...rows] = csv.trim().split(/\r?\n/);
  if (header !== ['method', 'query_id', ...fields, 'first_relevant_rank', 'latency_ms'].join(',')) {
    throw new Error('Unknown per-query schema');
  }
  const claims = new Map();
  for (const line of rows) {
    const [method, id, ...values] = line.split(',');
    const rank = values[4] === '' ? null : Number(values[4]);
    if (!methods.includes(method) || !/^\d+$/.test(id) || values.length !== 6 ||
        values.some((v, i) => (i !== 4 && !v.trim()) || !Number.isFinite(Number(v)) ||
          Number(v) < 0 || (i < 4 && Number(v) > 1)) ||
        (rank !== null && (!Number.isSafeInteger(rank) || rank < 1))) {
      throw new Error('Invalid benchmark row for ' + id);
    }
    if (!claims.has(id)) claims.set(id, { id, scores: {}, ranks: {} });
    const row = claims.get(id);
    if (method in row.scores) throw new Error('Duplicate method for ' + id);
    row.ranks[method] = rank;
    row.scores[method] = Object.fromEntries(names.map((key, i) => [key, Number(values[i])]));
  }
  if (!claims.size) throw new Error('Empty benchmark');
  return [...claims.values()].map(row => {
    if (Object.keys(row.ranks).length !== methods.length) throw new Error('Missing method for ' + row.id);
    const delta = row.scores.rrf.ndcg10 - row.scores.bm25.ndcg10;
    const outcome = Math.abs(delta) <= 1e-10 ? 'tie' : delta > 0 ? 'gain' : 'loss';
    return { ...row, delta, outcome };
  });
}

export function verifyScores(csv, benchmark, analysis) {
  const cases = readScores(csv);
  if (cases.length !== benchmark.testQueries) throw new Error('Unexpected claim count');
  if (Object.keys(benchmark.results).length !== methods.length ||
      !methods.every(method => Object.hasOwn(benchmark.results, method))) {
    throw new Error('Unexpected benchmark methods');
  }
  for (const method of methods) {
    for (const key of names) {
      const mean = cases.reduce((sum, item) => sum + item.scores[method][key], 0) / cases.length;
      if (!Number.isFinite(benchmark.results[method][key]) ||
          Math.abs(mean - benchmark.results[method][key]) > 0.00000051) {
        throw new Error('Metric mismatch for ' + method + ' / ' + key);
      }
    }
  }
  for (const [index, name] of names.entries()) {
    const deltas = cases.map(c => c.scores.rrf[name] - c.scores.bm25[name]);
    const pair = analysis.paired[fields[index]];
    const higher = deltas.filter(d => d > 1e-10).length;
    const lower = deltas.filter(d => d < -1e-10).length;
    if (!Number.isFinite(pair.delta) || higher !== pair.higher || lower !== pair.lower || cases.length - higher - lower !== pair.equal ||
        Math.abs(pair.delta - deltas.reduce((a, b) => a + b, 0) / cases.length) > 1e-9) {
      throw new Error('Paired comparison mismatch for ' + name);
    }
  }
  return cases;
}
