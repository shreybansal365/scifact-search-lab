import '@fontsource-variable/dm-sans';
import '@fontsource-variable/newsreader';
import '@fontsource-variable/newsreader/wght-italic.css';
import './style.css';
import benchmark from '../artifacts/benchmark.json';
import projection from '../artifacts/projection.json';
import { readGzipJson } from './assets.js';
import { METHODS, terms } from './ir.js';

const $ = selector => document.querySelector(selector);
const esc = value => String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const count = value => Number(value).toLocaleString('en-US');
const root = new URL(import.meta.env.BASE_URL, document.baseURI).href;
const path = file => new URL(file, root).href;
const exampleLabels = { '51': 'Breast cancer prognosis', '1088': 'Tumor progression', '1024': 'CTCF mutations' };
const validViews = ['search', 'benchmark', 'method'];
const validMethods = [...METHODS.map(method => method.id), 'compare'];
const arrow = '<span aria-hidden="true">↗</span>';
const arrowRight = '<span aria-hidden="true">→</span>';
const palette = { bm25: '#285570', tfidf: '#9b4e21', dense: '#7b4d86', rrf: '#087860' };
const dashes = { bm25: '8 5', tfidf: '2 5', dense: '10 4 2 4', rrf: '' };
const queryInput = $('#query');
const resultsRegion = $('#results');
const paper = $('#paper');
const state = {
  view: 'search', method: 'bm25', query: '', results: null, error: null, loading: '',
  id: 0, limit: 6, hiddenSeries: new Set(),
};
let documentsPromise;
let claimsPromise;
let documents;
let claims;
let worker;
let priorFocus;

function corpus() {
  documentsPromise ??= readGzipJson(path('data/corpus.json.gz')).then(value => documents = value).catch(error => {
    documentsPromise = undefined;
    throw error;
  });
  return documentsPromise;
}

function labeledClaims() {
  claimsPromise ??= readGzipJson(path('data/claims.json.gz')).then(rows => {
    claims = new Map(rows.map(row => [row.id, row]));
    return claims;
  }).catch(error => {
    claimsPromise = undefined;
    throw error;
  });
  return claimsPromise;
}

function exactClaim() {
  if (!claims) return undefined;
  const text = state.query.trim().replace(/\s+/g, ' ').toLowerCase();
  return [...claims.values()].find(claim => claim.text.replace(/\s+/g, ' ').trim().toLowerCase() === text);
}

function announce(text) { $('#search-status').textContent = text; }

function setUrl(replace) {
  const url = new URL(location.href);
  url.search = '';
  url.hash = '';
  if (state.view !== 'search') {
    url.searchParams.set('view', state.view);
  } else {
    if (state.query) url.searchParams.set('q', state.query);
    if (state.method !== 'bm25') url.searchParams.set('method', state.method);
  }
  history[replace ? 'replaceState' : 'pushState'](null, '', url);
}

function showView(view, updateUrl = true) {
  state.view = view;
  for (const name of validViews) {
    $('#' + name + '-view').hidden = name !== view;
  }
  document.querySelectorAll('nav [data-view]').forEach(link => {
    if (link.dataset.view === view) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  if (updateUrl) {
    setUrl(false);
    window.scrollTo({ top: 0 });
    $('#' + view + '-heading')?.focus({ preventScroll: true });
  }
}

function methodName(id) { return METHODS.find(method => method.id === id)?.name ?? 'Compare all'; }

function renderControls() {
  $('#rankers').innerHTML = METHODS.map(({ id, name, short }) => `
    <button type="button" data-method="${id}" aria-pressed="${id === state.method}">
      <span>${name}</span><small>${short}</small>
    </button>`).join('');
  $('#compare-button').setAttribute('aria-pressed', state.method === 'compare');
}

function initHero() {
  $('#hero-stats').innerHTML = [
    [count(benchmark.documents), 'Abstracts'], [count(benchmark.testQueries), 'Test claims'], ['4', 'Rankers'],
  ].map(([n, label]) => `<div><strong>${n}</strong><span>${label}</span></div>`).join('');
  $('#projection').innerHTML = `
    <defs><pattern id="grid" width="22" height="22" patternUnits="userSpaceOnUse">
      <path d="M22 0H0V22" fill="none" stroke="#517376" stroke-width=".65" opacity=".5"/>
    </pattern></defs>
    <rect x="0" y="0" width="400" height="188" fill="url(#grid)"/>
    <path d="M200 0v188M0 94h400" stroke="#739392" stroke-width=".7" stroke-dasharray="3 5" opacity=".7"/>
    ${projection.map(([x, y], i) => `<circle cx="${(12 + x * 376).toFixed(2)}" cy="${(10 + (1 - y) * 168).toFixed(2)}" r="${i % 31 === 0 ? 2.6 : 1.45}" fill="${i % 31 === 0 ? '#d9f18c' : '#8fc7bc'}" opacity="${i % 31 === 0 ? 1 : 0.68}"/>`).join('')}
    <text x="10" y="180" fill="#b5cbc4" font-size="9">PC 1</text>
    <text x="10" y="15" fill="#b5cbc4" font-size="9">PC 2</text>`;
  $('#map-count').textContent = count(projection.length) + ' sampled abstracts';
  $('#examples').innerHTML = Object.entries(exampleLabels).map(([id, label]) =>
    `<button class="example" type="button" data-example="${id}">${label} ${arrowRight}</button>`).join('');
}

function tokenMarkup(text, query) {
  const wanted = new Set(terms(query));
  return text.split(/([\p{L}\p{N}]+)/gu).map((part, i) =>
    i % 2 && terms(part).some(word => wanted.has(word)) ? '<mark>' + esc(part) + '</mark>' : esc(part)
  ).join('');
}

function excerpt(text, query) {
  const sentences = typeof Intl.Segmenter === 'function'
    ? [...new Intl.Segmenter('en', { granularity: 'sentence' }).segment(text)].map(row => row.segment.trim())
    : text.split(/(?<=[.!?])\s+/);
  const wanted = new Set(terms(query));
  let best = 0;
  let bestScore = -1;
  sentences.forEach((sentence, i) => {
    const score = new Set(terms(sentence).filter(word => wanted.has(word))).size;
    if (score > bestScore) {
      best = i;
      bestScore = score;
    }
  });
  const selected = sentences.slice(best, best + 2).join(' ');
  return selected.length > 340 ? selected.slice(0, 337).replace(/\s+\S*$/, '') + '…' : selected;
}

function paperBadges(claim, doc) {
  if (!claim?.relevant.includes(doc.id)) return '';
  const labels = [...new Set((claim.evidence[doc.id] ?? []).map(span => span.label))];
  return labels.length ? labels.map(label => `<span class="evidence-badge ${label === 'CONTRADICT' ? 'contradicts' : 'supports'}">${label === 'CONTRADICT' ? 'Contradicts claim' : 'Supports claim'}</span>`).join('')
    : '<span class="evidence-badge judged">Judged relevant</span>';
}

function formatScore(method, value) {
  return value.toFixed(method === 'rrf' ? 4 : 3);
}

function resultCard(hit, i, method, claim) {
  const doc = documents[hit.doc];
  return `<article class="result-card">
    <div class="result-index" aria-label="Rank ${i + 1}">${String(i + 1).padStart(2, '0')}</div>
    <div class="result-body">
      <div class="result-meta"><span>SCIFACT ${esc(doc.id)}</span>${paperBadges(claim, doc)}</div>
      <h3><button type="button" data-doc="${hit.doc}">${tokenMarkup(doc.title, state.query)}</button></h3>
      <p>${tokenMarkup(excerpt(doc.text, state.query), state.query)}</p>
      <button type="button" class="text-button" data-doc="${hit.doc}">Read abstract ${arrowRight}</button>
    </div>
    <div class="result-score" title="Score in this ranking method"><strong>${formatScore(method, hit.score)}</strong><span>Score</span></div>
  </article>`;
}

function renderResults() {
  if (state.loading) {
    resultsRegion.innerHTML = `<div class="message-card loading"><span class="spinner" aria-hidden="true"></span><div><h2>Searching the index</h2><p>${esc(state.loading)}</p></div></div>`;
    return;
  }
  if (state.error) {
    resultsRegion.innerHTML = `<div class="message-card"><div><h2>Search could not finish</h2><p>${esc(state.error.message)}</p>
      <div class="actions"><button type="button" class="button secondary" data-retry>Try again</button>
      ${state.error.semantic ? '<button type="button" class="button primary" data-method="bm25">Use keyword search</button>' : ''}</div></div></div>`;
    return;
  }
  if (!state.results) {
    resultsRegion.innerHTML = `<div class="start-strip">
      <p><strong>Start with a claim.</strong> Read the abstract, then switch rankers to see what moves.</p>
      <a href="?view=benchmark" data-view="benchmark">Explore the benchmark ${arrow}</a>
    </div>`;
    return;
  }
  const claim = exactClaim();
  const heading = `<div class="results-heading"><div><div class="eyebrow">SEARCH RESULTS</div>
    <h2>${state.method === 'compare' ? 'Rankings side by side' : methodName(state.method) + ' ranking'}</h2>
    <p>${esc(state.query)}</p></div><button type="button" class="button secondary" data-share>Copy search link ${arrow}</button></div>`;
  if (state.method === 'compare') {
    resultsRegion.innerHTML = heading + `<div class="compare-grid">${METHODS.map(({ id, name, short }) => {
      const { hits } = state.results[id];
      return `<section class="compare-column"><div class="compare-title" style="--method:${palette[id]}"><small>${short}</small><h3>${name}</h3></div>
        ${hits.slice(0, 4).map((hit, i) => {
          const doc = documents[hit.doc];
          return `<button type="button" class="compare-hit" data-doc="${hit.doc}"><span class="rank-number">${i + 1}</span><span>${esc(doc.title)}${paperBadges(claim, doc)}</span></button>`;
        }).join('') || '<p class="empty-column">No matching terms.</p>'}
        <button type="button" class="text-button compare-open" data-method="${id}">Full ranking ${arrowRight}</button></section>`;
    }).join('')}</div>
    <p class="footnote">Top four abstracts per ranker. ${claim ? 'Evidence badges come from SciFact annotations for this exact claim.' : 'Choose a labeled example to inspect SciFact evidence annotations.'}</p>`;
    return;
  }
  const ranking = state.results[state.method];
  const method = METHODS.find(row => row.id === state.method);
  if (!ranking.hits.length) {
    resultsRegion.innerHTML = heading + `<div class="message-card"><div><h3>No matching terms</h3><p>Try a different phrase or search by meaning.</p><button type="button" class="button secondary" data-method="dense">Try MiniLM</button></div></div>`;
    return;
  }
  resultsRegion.innerHTML = heading + `<div class="result-layout">
    <div><div class="result-summary"><span>${count(ranking.count)} ranked ${ranking.count === 1 ? 'abstract' : 'abstracts'}</span>
      <span>Showing ${Math.min(state.limit, ranking.hits.length)}</span></div>
      <div class="result-list">${ranking.hits.slice(0, state.limit).map((hit, i) => resultCard(hit, i, state.method, claim)).join('')}</div>
      ${state.limit < ranking.hits.length ? '<button type="button" class="button secondary more" data-more>Show more results ↓</button>' : ''}
    </div>
    <aside class="search-context">
      <div class="eyebrow"><span class="status-dot"></span> RANKING NOTES</div>
      <h3>${method.name}</h3><p>${method.description}</p>
      <div class="context-divider"></div>
      <h4>${claim ? 'Annotated test claim' : 'Open corpus search'}</h4>
      <p>${claim ? `Claim #${esc(claim.id)} has ${claim.relevant.length} judged relevant ${claim.relevant.length === 1 ? 'abstract' : 'abstracts'}. Original rationale sentences appear in the paper detail when available.` : 'Try one of the labeled claims to see SciFact’s original evidence annotations.'}</p>
      <p class="small">Ranking scores describe relevance in this collection. Use the abstract to assess what the study says.</p>
      <a href="?view=method" data-view="method">How ranking works ${arrow}</a>
    </aside>
  </div>`;
}

async function search(text = queryInput.value, updateUrl = true) {
  const query = text.trim().slice(0, 500);
  if (!query) {
    queryInput.focus();
    return;
  }
  state.query = query;
  queryInput.value = query;
  state.limit = 6;
  state.error = null;
  state.results = null;
  state.loading = 'Opening the SciFact index…';
  const id = ++state.id;
  if (updateUrl) setUrl(true);
  renderResults();
  announce(state.loading);
  try {
    const workerResult = new Promise((resolve, reject) => {
      worker ??= new Worker(new URL('./search-worker.js', import.meta.url), { type: 'module' });
      const activeWorker = worker;
      const receive = ({ data }) => {
        if (data.id !== id) return;
        if (data.type === 'status') {
          if (id === state.id) {
            state.loading = data.message;
            renderResults();
            announce(data.message);
          }
          return;
        }
        cleanup();
        if (data.type === 'error') reject(data);
        else resolve(data);
      };
      const fail = () => {
        cleanup();
        activeWorker.terminate();
        if (worker === activeWorker) worker = undefined;
        reject({ message: 'The search worker could not start.', semantic: state.method !== 'bm25' && state.method !== 'tfidf' });
      };
      const cleanup = () => {
        activeWorker.removeEventListener('message', receive);
        activeWorker.removeEventListener('error', fail);
      };
      activeWorker.addEventListener('message', receive);
      activeWorker.addEventListener('error', fail);
      activeWorker.postMessage({ id, root, text: query, method: state.method });
    });
    const [response] = await Promise.all([workerResult, corpus(), labeledClaims().catch(() => null)]);
    if (id !== state.id) return;
    state.results = response.results;
    state.loading = '';
    announce(state.method === 'compare' ? 'Four rankings ready.' : count(state.results[state.method].count) + ' abstracts ranked.');
  } catch (error) {
    if (id !== state.id) return;
    state.loading = '';
    state.error = error;
    announce('Search could not finish.');
  }
  renderResults();
}

function openPaper(index) {
  const doc = documents?.[index];
  if (!doc) return;
  const claim = exactClaim();
  const evidence = claim?.evidence[doc.id] ?? [];
  const lookup = 'https://www.semanticscholar.org/search?q=' + encodeURIComponent(doc.title);
  priorFocus = document.activeElement;
  $('#paper-content').innerHTML = `<div class="paper-heading">
    <div class="eyebrow">SCIFACT ABSTRACT <span>#${esc(doc.id)}</span></div>
    <button type="button" class="close-paper" data-close aria-label="Close abstract" autofocus>×</button>
    <h2 id="paper-title">${esc(doc.title)}</h2>${paperBadges(claim, doc)}
  </div>
  ${evidence.length ? `<section class="paper-evidence"><h3>SciFact rationale</h3>
    ${evidence.map(span => `<div class="rationale"><span>${span.label === 'CONTRADICT' ? 'Contradicts' : 'Supports'} this claim</span>
    <blockquote>${span.sentences.map(sentence => esc(sentence)).join(' ')}</blockquote></div>`).join('')}
    <p class="small">These sentences were annotated by SciFact. Retrieval scores are computed independently.</p></section>` : ''}
  <div class="paper-text"><h3>Abstract</h3><p>${tokenMarkup(doc.text, state.query)}</p></div>
  <div class="paper-actions"><a class="button secondary" target="_blank" rel="noopener" href="${esc(lookup)}">Find the paper ${arrow}</a>
    <button type="button" class="button secondary" data-copy-title="${index}">Copy title</button></div>`;
  paper.showModal();
  paper.scrollTop = 0;
}

function renderChart() {
  const chart = $('#pr-chart');
  const compact = matchMedia('(max-width: 680px)').matches;
  const right = compact ? 336 : 654;
  const bottom = compact ? 196 : 250;
  const x = recall => 52 + recall * (right - 52);
  const y = precision => bottom - precision * (bottom - 29);
  chart.setAttribute('viewBox', '0 0 ' + (right + 24) + ' ' + (bottom + 58));
  const ticks = [0, 0.2, 0.4, 0.6, 0.8, 1];
  chart.innerHTML = `<title>Macro-averaged interpolated precision and recall on SciFact</title>
    ${ticks.map(tick => `<path d="M52 ${y(tick)}H${right}" stroke="#dfe6e2"/><text x="42" y="${y(tick) + 4}" text-anchor="end">${tick.toFixed(1)}</text>
      <text x="${x(tick)}" y="${bottom + 23}" text-anchor="middle">${tick.toFixed(1)}</text>`).join('')}
    <path d="M52 29V${bottom}H${right}" stroke="#9eb0ab" fill="none"/>
    <text x="${x(0.5)}" y="${bottom + 49}" text-anchor="middle" class="axis-label">Recall</text>
    <text x="14" y="${y(0.5)}" transform="rotate(-90 14 ${y(0.5)})" text-anchor="middle" class="axis-label">Interpolated precision</text>
    ${METHODS.filter(method => !state.hiddenSeries.has(method.id)).map(({ id, name }) => {
      const values = benchmark.results[id].precision;
      const points = values.map((value, i) => x(benchmark.recall[i]) + ',' + y(value));
      return `<polyline points="${points.join(' ')}" stroke="${palette[id]}" stroke-width="2.7" stroke-dasharray="${dashes[id]}" fill="none"/>
        ${values.map((value, i) => `<circle cx="${x(benchmark.recall[i])}" cy="${y(value)}" r="3" fill="${palette[id]}"><title>${name} · Recall ${benchmark.recall[i].toFixed(1)} · Precision ${value.toFixed(3)}</title></circle>`).join('')}`;
    }).join('')}`;
}

function renderBenchmark() {
  const columns = [
    ['p10', 'P@10'], ['recall100', 'Recall@100'], ['map', 'MAP'], ['ndcg10', 'nDCG@10'], ['p50Ms', 'p50 (ms)'],
  ];
  const best = Object.fromEntries(columns.map(([key]) => [key, (key === 'p50Ms' ? Math.min : Math.max)(...METHODS.map(({ id }) => benchmark.results[id][key]))]));
  const hybrid = benchmark.results.rrf;
  $('#benchmark-view').innerHTML = `<div class="view-heading">
    <div class="eyebrow"><span class="status-dot"></span> RETRIEVAL BENCHMARK / BEIR SCIFACT</div>
    <h1 id="benchmark-heading" tabindex="-1">How the rankers performed.</h1>
    <p>Four methods, the same ${count(benchmark.documents)} abstracts, and ${benchmark.testQueries} held-out claims. Every number comes from a full-corpus run.</p>
  </div>
  <div class="metric-strip">
    <div><span>Hybrid nDCG@10</span><strong>${hybrid.ndcg10.toFixed(3)}</strong><small>${((hybrid.ndcg10 - benchmark.results.bm25.ndcg10) * 100).toFixed(2)} points above BM25</small></div>
    <div><span>Hybrid Recall@100</span><strong>${(hybrid.recall100 * 100).toFixed(1)}%</strong><small>Mean recall across test claims</small></div>
    <div><span>Positive judgments</span><strong>${benchmark.testJudgments}</strong><small>Across ${benchmark.testQueries} test claims</small></div>
  </div>
  <section class="bench-card" aria-labelledby="table-heading">
    <div class="card-heading"><div><div class="eyebrow">01 / RANKING QUALITY</div><h2 id="table-heading">Performance comparison</h2></div>
      <a class="button secondary" href="${esc(path('data/benchmark.json'))}" download>Download results ↓</a></div>
    <div class="table-wrap" tabindex="0" aria-label="Scrollable ranking metrics table">
      <table><caption class="sr-only">Mean test metrics, with the best value in each column highlighted</caption><thead>
        <tr><th scope="col">Method</th>${columns.map(([, label]) => `<th scope="col">${label}</th>`).join('')}</tr>
      </thead><tbody>${METHODS.map(({ id, name }) => `<tr><th scope="row"><i style="--method:${palette[id]}"></i>${name}</th>
      ${columns.map(([key]) => {
        const val = benchmark.results[id][key];
        return `<td class="${val === best[key] ? 'best' : ''}">${val.toFixed(key === 'p50Ms' ? 2 : 3)}</td>`;
      }).join('')}</tr>`).join('')}</tbody></table>
    </div>
    <p class="footnote">Macro averages over ${benchmark.testQueries} test claims. Latency is the local warm median on ${esc(benchmark.timing.processor)}, including encoding for MiniLM and Hybrid RRF. It excludes browser downloads and rendering.</p>
  </section>
  <section class="bench-card" aria-labelledby="pr-heading">
    <div class="card-heading"><div><div class="eyebrow">02 / PRECISION AND RECALL</div><h2 id="pr-heading">Precision–recall curves</h2></div></div>
    <div class="chart-legend" role="group" aria-label="Toggle methods in the chart">${METHODS.map(({ id, name }) =>
      `<button type="button" data-series="${id}" aria-pressed="true"><svg viewBox="0 0 26 8" aria-hidden="true"><path d="M1 4h24" stroke="${palette[id]}" stroke-width="2.8" stroke-dasharray="${dashes[id]}"/></svg>${name}</button>`).join('')}</div>
    <svg id="pr-chart" viewBox="0 0 680 310" role="img" aria-label="Precision–recall line chart comparing four ranking methods"></svg>
    <p class="footnote">At each recall threshold, take the highest precision achieved at or above that threshold for each claim, then average over claims. Judgments are sparse, so unjudged papers count as nonrelevant for these metrics.</p>
  </section>
  <section class="metric-guide" aria-label="Metric definitions">
    <div><h3>P@10</h3><p>The share of the first ten results judged relevant.</p></div>
    <div><h3>Recall@100</h3><p>The share of known relevant abstracts found in the first 100.</p></div>
    <div><h3>MAP</h3><p>Average precision across queries. Earlier relevant hits contribute more.</p></div>
    <div><h3>nDCG@10</h3><p>Ranking quality in the first ten results compared with an ideal order.</p></div>
  </section>`;
  renderChart();
}

function renderMethod() {
  $('#method-view').innerHTML = `<div class="view-heading">
    <div class="eyebrow"><span class="status-dot"></span> SYSTEM NOTES</div>
    <h1 id="method-heading" tabindex="-1">From claim to ranked abstracts.</h1>
    <p>Two retrieval paths share a fixed collection of titles and abstracts. The browser scores the collection for each search using the same ranking code as the benchmark.</p>
  </div>
  <div class="method-grid">
    ${[
      ['01', 'TF-IDF', 'Sparse cosine', 'Clean and tokenize the text, remove common English stop words, and apply Porter stemming. Weight each term by its frequency and rarity. Cosine similarity compares the query with each matching abstract.'],
      ['02', 'BM25', 'Sparse probabilistic ranking', 'Use the same inverted index. BM25 limits the effect of repeated terms and adjusts for document length. The benchmark uses k₁ = 1.2 and b = 0.75.'],
      ['03', 'MiniLM', 'Dense cosine', 'A frozen all-MiniLM-L6-v2 encoder maps the title and abstract to a 384-dimensional vector. Query vectors use the same quantized model. Compare normalized vectors with a dot product.'],
      ['04', 'Hybrid RRF', 'Sparse + dense ranks', 'Fuse the top 1,000 results from BM25 and MiniLM. Each appearance adds 1 / (60 + rank). A paper can rise when both methods rank it highly.'],
    ].map(([n, name, tag, description]) => `<article class="method-card"><div><span class="eyebrow">${n} / ${tag}</span><h2>${name}</h2></div><p>${description}</p></article>`).join('')}
  </div>
  <section class="bench-card method-notes">
    <div><div class="eyebrow">THE COLLECTION</div><h2>What the labels mean</h2>
      <p>SciFact supplies scientific claims, abstracts, and expert evidence annotations. The BEIR retrieval split uses binary document relevance. Both supporting and contradicting abstracts can be relevant. Some judged pairs have no annotated rationale.</p>
      <p>The collection has ${count(benchmark.documents)} abstracts. The test set uses ${benchmark.testQueries} claims from the original SciFact development split. The ${benchmark.trainQueries} BEIR train claims were held out of this evaluation. The model and fusion parameters were fixed for the comparison.</p></div>
    <div><div class="eyebrow">PROVENANCE</div><h2>Data and model credits</h2>
      <ul><li><a href="https://aclanthology.org/2020.emnlp-main.609/" target="_blank" rel="noopener">SciFact · Wadden et al. (2020) ${arrow}</a></li>
      <li><a href="https://github.com/beir-cellar/beir" target="_blank" rel="noopener">BEIR · Thakur et al. (2021) ${arrow}</a></li>
      <li><a href="https://huggingface.co/Xenova/all-MiniLM-L6-v2" target="_blank" rel="noopener">MiniLM quantized ONNX model ${arrow}</a></li></ul>
      <p>SciFact claims and annotations are CC BY 4.0. Abstracts derive from S2ORC under ODC-By 1.0. The model is Apache-2.0.</p></div>
  </section>`;
}

function restoreUrl() {
  const params = new URLSearchParams(location.search);
  const view = validViews.includes(params.get('view')) ? params.get('view') : 'search';
  const method = validMethods.includes(params.get('method')) ? params.get('method') : 'bm25';
  const query = (params.get('q') ?? '').trim().slice(0, 500);
  const changed = query !== state.query || method !== state.method;
  state.method = method;
  queryInput.value = query;
  renderControls();
  showView(view, false);
  if (query && (changed || !state.results)) search(query, false);
  else if (!query) {
    state.id++;
    state.query = '';
    state.loading = '';
    state.error = null;
    state.results = null;
    renderResults();
  }
}

async function copyText(text, button, confirmation) {
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = confirmation;
    announce(confirmation);
  } catch {
    button.textContent = 'Copy from the address bar';
  }
}

$('#query-form').addEventListener('submit', event => {
  event.preventDefault();
  search();
});
document.addEventListener('click', async event => {
  const control = event.target.closest('button, a[data-view]');
  if (!control) return;
  const { view, method, example, doc, series, copyTitle } = control.dataset;
  if (view) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    showView(view);
  } else if (method) {
    if (method === state.method && !state.error) return;
    state.method = method;
    renderControls();
    if (queryInput.value.trim()) search();
    else setUrl(true);
    if (method !== 'compare') document.querySelector('#rankers [data-method="' + method + '"]')?.focus({ preventScroll: true });
  } else if (example) {
    try {
      const rows = await labeledClaims();
      await search(rows.get(example).text);
    } catch (error) {
      state.error = error;
      state.loading = '';
      renderResults();
    }
  } else if (doc !== undefined) openPaper(Number(doc));
  else if (control.hasAttribute('data-more')) {
    state.limit += 6;
    renderResults();
    resultsRegion.querySelector('[data-more]')?.focus({ preventScroll: true });
  } else if (control.hasAttribute('data-retry')) search(state.query);
  else if (control.hasAttribute('data-share')) copyText(location.href, control, 'Link copied');
  else if (control.hasAttribute('data-close')) paper.close();
  else if (copyTitle !== undefined) copyText(documents[Number(copyTitle)].title, control, 'Title copied');
  else if (series) {
    if (state.hiddenSeries.has(series)) state.hiddenSeries.delete(series);
    else if (state.hiddenSeries.size < METHODS.length - 1) state.hiddenSeries.add(series);
    control.setAttribute('aria-pressed', !state.hiddenSeries.has(series));
    renderChart();
  }
});
paper.addEventListener('close', () => priorFocus?.focus({ preventScroll: true }));
paper.addEventListener('click', event => { if (event.target === paper) paper.close(); });
window.addEventListener('popstate', restoreUrl);
matchMedia('(max-width: 680px)').addEventListener('change', renderChart);
document.addEventListener('keydown', event => {
  if (event.key === '/' && state.view === 'search' && !paper.open && !event.target.matches('input, textarea')) {
    event.preventDefault();
    queryInput.focus();
  }
});
initHero();
renderBenchmark();
renderMethod();
restoreUrl();
