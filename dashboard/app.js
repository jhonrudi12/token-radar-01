/* Token Radar dashboard: renders window.RADAR, no network, no fetch. */
'use strict';
const D = window.RADAR;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round4 = (v) => Math.round(v * 1e4) / 1e4;

/* Money: $289.96M, $543.20M, $12.4K, $842. */
function money(v) {
  if (v == null || !isFinite(v)) return '—';
  const a = Math.abs(v);
  if (a >= 1e9) return '$' + (v / 1e9).toFixed(2) + 'B';
  if (a >= 1e6) return '$' + (v / 1e6).toFixed(2) + 'M';
  if (a >= 1e3) return '$' + (v / 1e3).toFixed(1) + 'K';
  return '$' + Math.round(v);
}
const pct = (v) => v == null ? '—' : (v > 0 ? '+' : '') + v.toFixed(1) + '%';
const num = (v, d = 4) => v == null ? '—' : Number(v).toFixed(d);
const ageTxt = (r) => r.age_days == null ? 'unknown' : r.age_days + ' d';

/* The model, mirrored exactly (radar-3): TVL x peer multiple x size factor x growth x maturity.
   The size factor comes from the two-piece log curve in D.size_curve, whose parameters are
   rounded to four decimals in data.js; the model and this page both compute from those rounded
   values, in the same order, so the recomputation below matches the board to the dollar. */
const peerByCat = new Map(D.peers.map((p) => [p.category, p]));
const curve = D.size_curve || null;
function curvePred(tvl) {
  const x = Math.log10(tvl);
  const x0 = Math.log10(curve.kink_tvl_usd);
  const y = curve.intercept + curve.slope_below * x + (curve.slope_above - curve.slope_below) * Math.max(0, x - x0);
  return Math.pow(10, y);
}
function sizeFactorOf(row) {
  if (!curve) return 1;
  const flat = row.tvl_usd * D.global_peer_multiple;
  if (!(flat > 0)) return 1;
  return round4(clamp(curvePred(row.tvl_usd) / flat, 0.05, 3.0));
}
function impliedOf(row) {
  const peer = peerByCat.has(row.category) ? peerByCat.get(row.category).multiple : D.global_peer_multiple;
  const growth = clamp(row.change_7d ?? 0, -60, 120);
  const growthMult = 1 + growth / 100 * 0.5;
  const age = row.age_days ?? 365;
  const maturity = 0.6 + Math.min(Math.max(age, 0), 1095) / 1095 * 0.4;
  const base = row.tvl_usd * peer * sizeFactorOf(row);
  return Math.max(1, Math.round(base * growthMult * maturity));
}
function peerRow(row) {
  return peerByCat.get(row.category) || null;
}
function peerN(row) {
  const p = peerRow(row);
  return p ? p.n : 0;
}
function looFor(category) {
  if (!D.validation || !D.validation.per_category) return null;
  return D.validation.per_category.find((c) => c.category === category) || null;
}

const state = { tab: 'pre', q: '', cat: '', sortKey: 'implied', sortDir: -1 };
const bySlug = new Map(D.rows.map((r) => [r.slug, r]));

/* Columns: [key, label, sortable]. Pre-token board and live view differ. */
const PRE_COLS = [['rank', 'Rank'], ['name', 'Protocol'], ['category', 'Category'], ['tvl', 'TVL'], ['change', '7d'], ['age', 'Age'], ['implied', 'Implied value']];
const LIVE_COLS = [['name', 'Protocol'], ['category', 'Category'], ['tvl', 'TVL'], ['change', '7d'], ['mcap', 'Market value']];
const val = {
  rank: (r) => r.rank, name: (r) => r.name.toLowerCase(), category: (r) => (r.category || '').toLowerCase(),
  tvl: (r) => r.tvl_usd, change: (r) => r.change_7d ?? -Infinity, age: (r) => r.age_days ?? -1,
  implied: (r) => r.implied_value_usd, mcap: (r) => r.mcap_usd ?? 0,
};
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function filtered() {
  const q = state.q.trim().toLowerCase();
  let list = (state.tab === 'pre' ? D.rows : D.live).filter((r) =>
    (!state.cat || r.category === state.cat) &&
    (!q || r.name.toLowerCase().includes(q) || r.slug.toLowerCase().includes(q)));
  const f = val[state.sortKey] || val.implied;
  list = [...list].sort((a, b) => state.sortDir * cmp(f(a), f(b)) || cmp(a.slug, b.slug));
  return list;
}

function renderHead() {
  const cols = state.tab === 'pre' ? PRE_COLS : LIVE_COLS;
  $('thead').innerHTML = '<tr>' + cols.map(([k, label]) => {
    const arrow = state.sortKey === k ? (state.sortDir === 1 ? ' ▲' : ' ▼') : '';
    return `<th data-k="${k}" class="${k === 'tvl' || k === 'change' || k === 'age' || k === 'implied' || k === 'mcap' || k === 'rank' ? 'num' : ''}" aria-sort="${state.sortKey === k ? (state.sortDir === 1 ? 'ascending' : 'descending') : 'none'}">${label}${arrow}</th>`;
  }).join('') + '</tr>';
  $('thead').querySelectorAll('th').forEach((th) => th.addEventListener('click', () => {
    const k = th.dataset.k;
    if (state.sortKey === k) state.sortDir *= -1;
    else { state.sortKey = k; state.sortDir = k === 'name' || k === 'category' ? 1 : -1; }
    render();
  }));
}

function rowHtml(r) {
  const ch = pct(r.change_7d);
  const cls = r.change_7d == null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
  if (state.tab === 'live') return `<tr><td><strong>${esc(r.name)}</strong><span class="slug">${esc(r.slug)}</span></td><td>${esc(r.category || '—')}</td><td class="num">${money(r.tvl_usd)}</td><td class="num ${cls}">${ch}</td><td class="num"><strong>${money(r.mcap_usd)}</strong></td></tr>`;
  const badge = r.rank <= 3 ? ` class="rank top${r.rank}"` : ' class="rank"';
  return `<tr data-slug="${esc(r.slug)}" tabindex="0"><td${badge}>${r.rank}</td><td><strong>${esc(r.name)}</strong><span class="slug">${esc(r.slug)}</span></td><td>${esc(r.category || '—')}</td><td class="num">${money(r.tvl_usd)}</td><td class="num ${cls}">${ch}</td><td class="num">${ageTxt(r)}</td><td class="num"><strong>${money(r.implied_value_usd)}</strong></td></tr>`;
}

function render() {
  const list = filtered();
  renderHead();
  $('tbody').innerHTML = list.map(rowHtml).join('');
  $('empty').hidden = list.length > 0;
  const total = state.tab === 'pre' ? D.board_size : D.live_size;
  $('count').textContent = `Showing ${list.length} of ${total} ${state.tab === 'pre' ? 'ranked protocols' : 'live-token protocols'}.`;
  $('livenote').hidden = state.tab !== 'live';
  $('tab-pre').setAttribute('aria-selected', state.tab === 'pre');
  $('tab-live').setAttribute('aria-selected', state.tab === 'live');
  $('tbody').querySelectorAll('tr[data-slug]').forEach((tr) => {
    tr.addEventListener('click', () => openDetail(tr.dataset.slug));
    tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') openDetail(tr.dataset.slug); });
  });
  syncHash();
}

function openDetail(slug) {
  const r = bySlug.get(slug);
  if (!r) return;
  const peer = peerByCat.has(r.category) ? peerByCat.get(r.category).multiple : D.global_peer_multiple;
  const prow = peerRow(r);
  const growth = clamp(r.change_7d ?? 0, -60, 120);
  const gm = 1 + growth / 100 * 0.5;
  const age = r.age_days ?? 365;
  const mm = 0.6 + Math.min(Math.max(age, 0), 1095) / 1095 * 0.4;
  const sf = sizeFactorOf(r);
  const curveVal = curve ? Math.round(curvePred(r.tvl_usd)) : null;
  const recomputed = impliedOf(r);
  const match = recomputed === r.implied_value_usd;
  const chains = r.chains.length ? r.chains.join(', ') : '—';
  const loo = looFor(r.category);
  const comps = r.comparables || [];
  const compHtml = comps.length
    ? '<ul class="comp-list">' + comps.map((c) => `<li><span class="comp-name">${esc(c.name)}</span><span class="num">×${num(c.ratio)}</span></li>`).join('') + '</ul>'
    : '<p class="fine">No tokenized protocol shares this category, so the multiple is the global median outright.</p>';
  const looHtml = loo
    ? `In the leave-one-out backtest, this category's median error is <strong>${num(loo.radar3, 2)}</strong> log-points under radar-3 (radar-2: ${num(loo.radar2, 2)}), over ${loo.n} tokenized protocols.`
    : `This category has fewer than three tokenized protocols, so it carries no per-category backtest — its error is covered only by the board-wide figure of ${num(D.validation.radar3_male, 2)} log-points.`;
  const shrinkHtml = prow && prow.n > 0
    ? `The category median is ×${num(prow.median)} over ${prow.n} tokenized peer${prow.n === 1 ? '' : 's'}; shrunk toward the global median (×${num(D.global_peer_multiple)}) with prior weight 4, it becomes the multiple ×${num(peer)}.${prow.n === 1 ? ' With a single peer, the shrinkage does most of the work — the multiple is mostly the global median, not the one peer.' : ''}`
    : `No tokenized protocol shares this category, so the multiple is the global median (×${num(D.global_peer_multiple)}) outright.`;
  const curveHtml = curve
    ? `At ${money(r.tvl_usd)} of TVL — ${r.tvl_usd >= curve.kink_tvl_usd ? 'above' : 'below'} the curve's kink at ${money(curve.kink_tvl_usd)} — the fitted size curve predicts a market cap of <strong>${money(curveVal)}</strong>. Against the flat prediction of ${money(Math.round(r.tvl_usd * D.global_peer_multiple))} (TVL × global median) that is a size factor of <strong>×${num(sf)}</strong>: this protocol is valued at ${Math.round(sf * 100)}% of what a flat multiple would give it, because value grows slower than size.`
    : 'No size curve is fitted for this snapshot, so the size factor is 1.';
  const farm = r.farm;
  const farmHtml = farm
    ? `<p class="fine">Plan economics: <strong>${money(farm.cost_usd)}</strong> total — ${money(farm.gas_usd)} gas across 8 transactions plus ${money(farm.lockup_usd)} of ${money(farm.capital_usd)} locked ${farm.hold_days} days at 5% a year. Verdict: <strong class="verdict-${farm.verdict === 'Farm' ? 'farm' : farm.verdict === 'Farm thin' ? 'thin' : 'skip'}">${esc(farm.verdict)}</strong>.</p>`
    : '';
  $('d-body').innerHTML = `
    <p class="kicker">#${r.rank} · ${esc(r.category || '—')} · records no token</p>
    <h2 id="d-name">${esc(r.name)}</h2>
    <dl class="facts-d">
      <div><dt>Chains</dt><dd>${esc(chains)}</dd></div>
      <div><dt>TVL</dt><dd>${money(r.tvl_usd)}</dd></div>
      <div><dt>7-day change</dt><dd class="${r.change_7d == null ? '' : r.change_7d >= 0 ? 'pos' : 'neg'}">${pct(r.change_7d)}</dd></div>
      <div><dt>Age</dt><dd>${r.age_days == null ? 'unknown — model uses 365 days' : r.age_days + ' days'}</dd></div>
    </dl>
    <h3>Model breakdown</h3>
    <p class="formula">${money(r.tvl_usd)} TVL × ${num(peer)} peer multiple (${peerN(r)} peer${peerN(r) === 1 ? '' : 's'} in ${esc(r.category || '—')}) × ${num(sf)} size factor × ${num(gm)} growth × ${num(mm)} maturity = <strong>${money(recomputed)}</strong></p>
    <p class="match ${match ? 'pos' : 'neg'}">${match ? 'Recomputation matches the board value of ' + money(r.implied_value_usd) + '.' : 'Recomputation gives ' + money(recomputed) + ' against a board value of ' + money(r.implied_value_usd) + '.'}</p>
    <h3>Evidence behind this row</h3>
    <h4>Comparables — the tokenized protocols behind the multiple</h4>
    ${compHtml}
    <p class="fine">${shrinkHtml}</p>
    <h4>Where this row sits on the size curve</h4>
    <p>${curveHtml}</p>
    <h4>How well the model predicts this category</h4>
    <p>${looHtml}</p>
    <h3>Farm plan</h3>
    ${farmHtml}
    <ol class="steps">${r.farm_steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>`;
  const dlg = $('detail');
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0; /* showModal focuses the Close button, which scrolls tall dialogs down */
  history.replaceState(null, '', '#p=' + encodeURIComponent(slug));
}
$('detail').addEventListener('close', () => {
  if (location.hash.startsWith('#p=')) history.replaceState(null, '', location.pathname + location.search);
});
$('detail').addEventListener('click', (e) => { if (e.target === $('detail')) $('detail').close(); });

function syncHash() {
  if (location.hash.startsWith('#p=')) return;
  const p = new URLSearchParams();
  if (state.cat) p.set('category', state.cat);
  if (state.q) p.set('q', state.q);
  const h = p.toString();
  history.replaceState(null, '', h ? '#' + h : location.pathname + location.search);
}

/* Controls. */
function initControls() {
  const cats = [...new Set(D.rows.map((r) => r.category).filter(Boolean))].sort();
  $('cat').innerHTML = '<option value="">All categories</option>' + cats.map((c) => `<option>${esc(c)}</option>`).join('');
  $('q').addEventListener('input', () => { state.q = $('q').value; render(); });
  $('cat').addEventListener('change', () => { state.cat = $('cat').value; render(); });
  $('tab-pre').addEventListener('click', () => { state.tab = 'pre'; state.sortKey = 'implied'; state.sortDir = -1; render(); });
  $('tab-live').addEventListener('click', () => { state.tab = 'live'; state.sortKey = 'mcap'; state.sortDir = -1; render(); });
}

/* Header, facts, peer table, validation table, evidence block. */
function initStatic() {
  $('asof').textContent = D.as_of;
  $('source').textContent = D.source.split(' ')[0];
  $('modelver').textContent = D.model_version;
  $('f-ranked').textContent = D.board_size;
  $('f-watch').textContent = D.watchlist_size + '/' + D.watchlist_size;
  $('f-early').textContent = D.early_size;
  $('f-model').textContent = D.model_version;
  $('peercount').textContent = D.peers.length;
  const top = [...D.peers].sort((a, b) => b.n - a.n || cmp(a.category, b.category)).slice(0, 12);
  $('peers').innerHTML = top.map((p) => `<tr><td>${esc(p.category)}</td><td class="num">${p.n}</td><td class="num">${num(p.median)}</td><td class="num">${num(p.multiple)}</td></tr>`).join('');
  const v = D.validation;
  if (v) {
    $('loo-2').textContent = num(v.radar2_male, 2);
    $('loo-3').textContent = num(v.radar3_male, 2);
    $('loo-n').textContent = v.n;
    $('loo-pct').textContent = ((v.radar2_male - v.radar3_male) / v.radar2_male * 100).toFixed(1) + '%';
    $('loo-rows').innerHTML = v.per_category.map((c) => `<tr><td>${esc(c.category)}</td><td class="num">${c.n}</td><td class="num">${num(c.radar2, 2)}</td><td class="num">${num(c.radar3, 2)}</td></tr>`).join('');
    $('t-loo-2').textContent = num(v.radar2_male, 2);
    $('t-loo-3').textContent = num(v.radar3_male, 2);
    $('t-loo-pct').textContent = ((v.radar2_male - v.radar3_male) / v.radar2_male * 100).toFixed(1) + '%';
    $('t-loo-n').textContent = v.n;
  }
  if (curve) {
    $('t-kink').textContent = money(curve.kink_tvl_usd);
    $('t-slope-below').textContent = num(curve.slope_below, 2);
    $('t-slope-above').textContent = num(curve.slope_above, 2);
    $('t-curve-n').textContent = curve.n;
  }
  /* Worked example: the rank-1 row, traced end to end from its own numbers. */
  const r1 = D.rows[0];
  if (r1) {
    const p1 = peerRow(r1);
    const sf1 = sizeFactorOf(r1);
    const flat1 = Math.round(r1.tvl_usd * D.global_peer_multiple);
    const comp1 = (r1.comparables || []).map((c) => `${c.name} (×${num(c.ratio)})`).join(', ') || 'none';
    $('t-ex-name').textContent = r1.name;
    $('t-ex-rank').textContent = r1.rank;
    $('t-ex-tvl').textContent = money(r1.tvl_usd);
    $('t-ex-cat').textContent = r1.category || '—';
    $('t-ex-peer-n').textContent = peerN(r1);
    $('t-ex-comp').textContent = comp1;
    $('t-ex-median').textContent = p1 ? '×' + num(p1.median) : '—';
    $('t-ex-multiple').textContent = '×' + num(r1.peer_multiple);
    $('t-ex-flat').textContent = money(flat1);
    $('t-ex-curve').textContent = money(r1.curve_implied_usd);
    $('t-ex-sf').textContent = '×' + num(sf1);
    $('t-ex-growth').textContent = num(r1.growth_multiplier);
    $('t-ex-maturity').textContent = num(r1.maturity_multiplier);
    $('t-ex-implied').textContent = money(r1.implied_value_usd);
    $('t-ex-caveat').textContent = peerN(r1) === 1
      ? `Its multiple rests on a single peer, ${comp1.split(' (')[0]} — the shrinkage toward the global median is doing most of the work, and the row carries no per-category backtest. That is the board's weakest kind of row, and it still tops the board because the size curve damps its giant TVL by more than half.`
      : `Its multiple rests on ${peerN(r1)} tokenized peers.`;
  }
}

/* Hash state on load: #p=slug opens detail; #category=&q= set filters. */
function initHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.get('category')) { state.cat = h.get('category'); $('cat').value = state.cat; }
  if (h.get('q')) { state.q = h.get('q'); $('q').value = state.q; }
  render();
  if (h.get('p')) openDetail(h.get('p'));
}

initStatic();
initControls();
initHash();
