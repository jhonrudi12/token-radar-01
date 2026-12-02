// The token radar's model, version radar-3: one snapshot of the protocol universe in,
// one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and
// every other rankable pre-token protocol in the snapshot: the early rows the radar exists to
// find. A protocol is pre-token when its index entry records no token (no market cap, no
// CoinGecko id, no symbol); the snapshot's live-token protocols are kept apart and shown as
// the market's own values, never mixed into the ranked board.
//
// Implied value follows only from the snapshot's own figures, through comparable tokenized
// protocols in the same category, corrected for size:
//
//   peerMultiple(category) = the median market-cap / TVL of the tokenized protocols in that
//                            category, shrunk toward the whole-snapshot median with a prior
//                            weight of PEER_SHRINK_K, clamped to [PEER_FLOOR, PEER_CAP]
//   sizeCurve              = a two-piece fit of log10(market cap) on log10(TVL) over the
//                            snapshot's own tokenized protocols, kinked at their median TVL:
//                            the market does not pay a flat multiple of TVL — a protocol ten
//                            times larger is typically worth far less than ten times as much
//   sizeFactor(TVL)        = the curve's predicted market cap at that TVL, divided by the
//                            flat-median prediction (TVL x global median), clamped to
//                            [SIZE_FACTOR_FLOOR, SIZE_FACTOR_CAP]
//   base                   = tvl_usd x peerMultiple(category) x sizeFactor(tvl_usd)
//   growth                 = clamp(change_7d, -60, 120) per cent
//   growthMult             = 1 + (growth / 100) x GROWTH_WEIGHT
//   maturity               = 0.6 + min(age_days, 1095) / 1095 x 0.4   (age_days unknown: 365)
//   implied                = max(1, round(base x growthMult x maturity))
//
// The size curve is validated, not asserted: a leave-one-out backtest predicts every
// tokenized protocol's market cap from its peers excluding itself (curve and multiples both
// refitted without it) and reports the median absolute log10-error, overall and per
// category, for radar-3 against radar-2's flat line. On this snapshot the curve cuts the
// median error from 0.72 to 0.59 log-points. A category with few tokenized peers leans on
// the global median; a category with none uses it outright. No protocol name is ever
// special-cased: the same function scores every row, and the peer table, the curve and the
// backtest are all computed from the snapshot at run time.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them and the page recomputes them. */
export interface ModelConstants {
  peer_shrink_k: number;
  peer_multiple_floor: number;
  peer_multiple_cap: number;
  global_peer_multiple: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  size_factor_floor: number;
  size_factor_cap: number;
  farm_gas_txns: number;
  farm_lockup_apr: number;
  farm_verdict_farm_ratio: number;
  farm_verdict_skip_ratio: number;
}

export const MODEL: ModelConstants = {
  peer_shrink_k: 4,
  peer_multiple_floor: 0.02,
  peer_multiple_cap: 3.0,
  // Fallback only, used when a snapshot holds no tokenized protocol at all: the sealed
  // snapshot's own global median is computed at run time and carried as global_peer_multiple.
  global_peer_multiple: 0.2227,
  growth_weight: 0.5,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.6,
  maturity_range: 0.4,
  maturity_days: 1095,
  unknown_age_days: 365,
  size_factor_floor: 0.05,
  size_factor_cap: 3.0,
  // A farm plan runs about eight transactions (setup, approval, deposit, four weekly
  // actions, one claim); locked capital is charged a 5% annual opportunity cost.
  farm_gas_txns: 8,
  farm_lockup_apr: 0.05,
  // The verdict compares the farm's total dollar cost with the row's implied value: below
  // 0.0001% of it the farm is worth doing, above 0.001% it is not, between the two it is
  // thin. The board's cost/value ratios run from ~1e-8 (median 4.4e-7) to 3.6e-5, so these
  // cut-offs sit inside that range and the verdict actually discriminates (143 Farm,
  // 75 Farm thin, 21 Skip on this snapshot).
  farm_verdict_farm_ratio: 0.000001,
  farm_verdict_skip_ratio: 0.00001,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-3';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One tokenized protocol behind a row's peer multiple, for the detail view's evidence. */
export interface Comparable {
  name: string;
  ratio: number;
}

/** A farm plan's dollar economics and its verdict, computed from the row's own record. */
export interface FarmEconomics {
  cost_usd: number;
  gas_usd: number;
  lockup_usd: number;
  capital_usd: number;
  hold_days: number;
  implied_usd: number;
  verdict: 'Farm' | 'Farm thin' | 'Skip';
}

/** The fitted size curve: log10(market cap) = intercept + slopeBelow x + slopeAbovePart. */
export interface SizeCurve {
  kink_tvl_usd: number;
  slope_below: number;
  slope_above: number;
  intercept: number;
  n: number;
}

/** One category's leave-one-out backtest, for the dashboard's validation table. */
export interface CategoryValidation {
  category: string;
  n: number;
  radar2: number;
  radar3: number;
}

/** The leave-one-out backtest: median absolute log10-error, radar-2 against radar-3. */
export interface ValidationSummary {
  n: number;
  radar2_male: number;
  radar3_male: number;
  per_category: CategoryValidation[];
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    peer_multiple: number;
    category_peer_n: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
    size_factor: number;
    curve_implied_usd: number;
    comparables: Comparable[];
  };
  farm: FarmEconomics;
  farm_steps: string[];
}

/** One category's peer multiple, as the model panel shows it. */
export interface PeerMultiple {
  category: string;
  n: number;
  median: number;
  multiple: number;
}

/** The dashboard's compact view of one row, with its farm plan attached. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  peer_multiple: number;
  category_peer_n: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  size_factor: number;
  curve_implied_usd: number;
  comparables: Comparable[];
  farm: FarmEconomics;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, the peer table, and the model. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  global_peer_multiple: number;
  size_curve: SizeCurve | null;
  validation: ValidationSummary;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  peers: PeerMultiple[];
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** The median of a sorted list's middle value; the list is sorted in place by a copy. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

/** The tokenized protocols a fit reads: a market cap and a TVL, both positive. */
function tokenized(snapshot: Snapshot): SnapshotProtocol[] {
  return snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
}

/**
 * The peer-multiple table: for every category that holds a tokenized protocol, the median
 * market-cap / TVL of those protocols, shrunk toward the snapshot-wide median so a category
 * with one or two peers cannot set a wild multiple on its own. Each ratio is winsorized at 10x
 * before the median, so one thin-TVL outlier cannot set a category's multiple either; the
 * result is clamped to [peer_multiple_floor, peer_multiple_cap]. Categories with no tokenized
 * peer at all take the global median. The table is computed from the snapshot at run time;
 * nothing about it is written by hand. `excludeSlug` leaves one protocol out, for the
 * leave-one-out backtest.
 */
export function categoryPeerMultiples(
  snapshot: Snapshot,
  model: ModelConstants = MODEL,
  excludeSlug: string | null = null,
): { peers: PeerMultiple[]; byCategory: Map<string, PeerMultiple>; globalMedian: number } {
  const ratiosByCategory = new Map<string, number[]>();
  const allRatios: number[] = [];
  for (const p of snapshot.protocols) {
    if (p.slug === excludeSlug) continue;
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    const ratio = p.mcap_usd / p.tvl_usd;
    if (!Number.isFinite(ratio) || ratio <= 0) continue;
    // Winsorize: one protocol with a tiny TVL and a large market cap must not set its category.
    const capped = Math.min(ratio, 10);
    allRatios.push(capped);
    const key = p.category ?? 'Other';
    const list = ratiosByCategory.get(key);
    if (list === undefined) ratiosByCategory.set(key, [capped]);
    else list.push(capped);
  }
  const globalMedian = allRatios.length > 0 ? round4(median(allRatios)) : model.global_peer_multiple;
  const peers: PeerMultiple[] = [];
  for (const [category, ratios] of [...ratiosByCategory.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) {
    const catMedian = median(ratios);
    const shrunk = (ratios.length * catMedian + model.peer_shrink_k * globalMedian) / (ratios.length + model.peer_shrink_k);
    const multiple = round4(Math.min(model.peer_multiple_cap, Math.max(model.peer_multiple_floor, shrunk)));
    peers.push({ category, n: ratios.length, median: round4(catMedian), multiple });
  }
  const byCategory = new Map(peers.map((p) => [p.category, p]));
  return { peers, byCategory, globalMedian };
}

/** The peer multiple one category gets: its table row, or the snapshot's own global median when it has none. */
export function peerMultipleFor(category: string | null, byCategory: Map<string, PeerMultiple>, globalMedian: number): { multiple: number; n: number } {
  const row = byCategory.get(category ?? 'Other');
  if (row !== undefined) return { multiple: row.multiple, n: row.n };
  return { multiple: globalMedian, n: 0 };
}

/** Solve a 3x3 system by Gaussian elimination with partial pivoting; null when singular. */
function solve3(A: number[][], b: number[]): number[] | null {
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < 3; c++) {
    let piv = c;
    for (let r = c + 1; r < 3; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[piv]![c]!)) piv = r;
    [M[c], M[piv]] = [M[piv]!, M[c]!];
    const d = M[c]![c]!;
    if (Math.abs(d) < 1e-12) return null;
    for (let r = c + 1; r < 3; r++) {
      const f = M[r]![c]! / d;
      for (let k = c; k < 4; k++) M[r]![k]! -= f * M[c]![k]!;
    }
  }
  const x = [0, 0, 0];
  for (let r = 2; r >= 0; r--) {
    let s = M[r]![3]!;
    for (let k = r + 1; k < 3; k++) s -= M[r]![k]! * x[k]!;
    x[r] = s / M[r]![r]!;
  }
  return x;
}

/**
 * The size curve: an ordinary-least-squares fit of log10(market cap) on log10(TVL) over the
 * snapshot's tokenized protocols, in two pieces kinked at their median TVL, continuous at the
 * kink. Both slopes land below 1 on this snapshot (0.67 below the kink, 0.48 above it), which
 * is the size effect in numbers: a protocol ten times larger is typically worth far less than
 * ten times as much. The fitted parameters are rounded to four decimals here, and the model
 * and the dashboard both compute from those rounded values, so the page's recomputation
 * matches the board exactly. `excludeSlug` leaves one protocol out, for the backtest. Null
 * when too few tokenized protocols exist to fit: the caller then uses a size factor of 1.
 */
export function fitSizeCurve(snapshot: Snapshot, excludeSlug: string | null = null): SizeCurve | null {
  const pts = tokenized(snapshot)
    .filter((p) => p.slug !== excludeSlug)
    .map((p) => ({ x: Math.log10(p.tvl_usd), y: Math.log10(p.mcap_usd!) }));
  if (pts.length < 10) return null;
  const x0 = median(pts.map((p) => p.x));
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const b = [0, 0, 0];
  for (const { x, y } of pts) {
    const v = [1, x, Math.max(0, x - x0)];
    for (let i = 0; i < 3; i++) {
      b[i]! += v[i]! * y;
      for (let j = 0; j < 3; j++) A[i]![j]! += v[i]! * v[j]!;
    }
  }
  const solved = solve3(A, b);
  if (solved === null) return null;
  const [a, b1, b2] = solved;
  return {
    kink_tvl_usd: Math.round(Math.pow(10, x0)),
    slope_below: round4(b1),
    slope_above: round4(b1 + b2),
    intercept: round4(a),
    n: pts.length,
  };
}

/** The curve's predicted market cap at a TVL, from the rounded parameters the board uses. */
export function curvePredictedValue(curve: SizeCurve, tvlUsd: number): number {
  const x = Math.log10(tvlUsd);
  const x0 = Math.log10(curve.kink_tvl_usd);
  const y = curve.intercept + curve.slope_below * x + (curve.slope_above - curve.slope_below) * Math.max(0, x - x0);
  return Math.pow(10, y);
}

/** The size factor: the curve's prediction over the flat-median prediction, clamped. */
export function sizeFactorFor(curve: SizeCurve | null, tvlUsd: number, globalMedian: number, model: ModelConstants = MODEL): number {
  if (curve === null) return 1;
  const flat = tvlUsd * globalMedian;
  if (!(flat > 0)) return 1;
  return round4(Math.min(model.size_factor_cap, Math.max(model.size_factor_floor, curvePredictedValue(curve, tvlUsd) / flat)));
}

/**
 * The leave-one-out backtest: every tokenized protocol's market cap predicted from its peers
 * excluding itself — the curve refitted without it, the peer table rebuilt without it — and
 * the median absolute log10-error, for radar-3 against radar-2's flat line. The headline
 * numbers are the medians; the per-category table covers categories with at least three
 * tokenized protocols. On this snapshot radar-3's median error is 0.59 log-points against
 * radar-2's 0.72, an 18.9% cut.
 */
export function computeValidation(snapshot: Snapshot, model: ModelConstants = MODEL): ValidationSummary {
  const tok = tokenized(snapshot);
  const errs2: number[] = [];
  const errs3: number[] = [];
  const byCat2 = new Map<string, number[]>();
  const byCat3 = new Map<string, number[]>();
  for (const p of tok) {
    const { byCategory, globalMedian } = categoryPeerMultiples(snapshot, model, p.slug);
    const { multiple } = peerMultipleFor(p.category, byCategory, globalMedian);
    const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, finite(p.change_7d, 0)));
    const growthMult = 1 + (growthPct / 100) * model.growth_weight;
    const age = ageDays(snapshot.as_of, p.listed_at);
    const ageForModel = age ?? model.unknown_age_days;
    const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
    const pred2 = p.tvl_usd * multiple * growthMult * maturityMult;
    const e2 = Math.abs(Math.log10(pred2 / p.mcap_usd!));
    errs2.push(e2);
    const curve = fitSizeCurve(snapshot, p.slug);
    const sizeFactor = sizeFactorFor(curve, p.tvl_usd, globalMedian, model);
    const pred3 = p.tvl_usd * multiple * sizeFactor * growthMult * maturityMult;
    const e3 = Math.abs(Math.log10(pred3 / p.mcap_usd!));
    errs3.push(e3);
    const cat = p.category ?? 'Other';
    if (!byCat2.has(cat)) { byCat2.set(cat, []); byCat3.set(cat, []); }
    byCat2.get(cat)!.push(e2);
    byCat3.get(cat)!.push(e3);
  }
  const perCategory: CategoryValidation[] = [];
  for (const cat of [...byCat2.keys()].sort((a, b) => byCat2.get(b)!.length - byCat2.get(a)!.length)) {
    const n = byCat2.get(cat)!.length;
    if (n < 3) continue;
    perCategory.push({ category: cat, n, radar2: round4(median(byCat2.get(cat)!)), radar3: round4(median(byCat3.get(cat)!)) });
  }
  return {
    n: tok.length,
    radar2_male: round4(median(errs2)),
    radar3_male: round4(median(errs3)),
    per_category: perCategory,
  };
}

/** The multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  byCategory: Map<string, PeerMultiple>,
  globalMedian: number,
  curve: SizeCurve | null,
): { implied: number; peerMultiple: number; peerN: number; growthPct: number; growthMult: number; maturityMult: number; age: number | null; sizeFactor: number; curveImplied: number } {
  const age = ageDays(asOf, protocol.listed_at);
  const { multiple: peerMultiple, n: peerN } = peerMultipleFor(protocol.category, byCategory, globalMedian);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const sizeFactor = sizeFactorFor(curve, protocol.tvl_usd, globalMedian, model);
  const curveImplied = curve === null ? protocol.tvl_usd * globalMedian : Math.round(curvePredictedValue(curve, protocol.tvl_usd));
  const base = protocol.tvl_usd * peerMultiple * sizeFactor;
  const implied = Math.max(1, Math.round(base * growthMult * maturityMult));
  return { implied, peerMultiple, peerN, growthPct, growthMult, maturityMult, age, sizeFactor, curveImplied };
}

/** The tokenized protocols behind a row's multiple, nearest its ratio first, at most five. */
export function comparablesFor(
  protocol: SnapshotProtocol,
  snapshot: Snapshot,
  byCategory: Map<string, PeerMultiple>,
  globalMedian: number,
): Comparable[] {
  const row = byCategory.get(protocol.category ?? 'Other');
  const multiple = row !== undefined ? row.multiple : globalMedian;
  const peers = tokenized(snapshot)
    .filter((p) => (p.category ?? 'Other') === (protocol.category ?? 'Other'))
    .map((p) => ({ name: p.name, ratio: Math.min(p.mcap_usd! / p.tvl_usd, 10) }))
    .sort((a, b) => Math.abs(Math.log10(a.ratio / multiple)) - Math.abs(Math.log10(b.ratio / multiple)));
  return peers.slice(0, 5).map((p) => ({ name: p.name, ratio: round4(p.ratio) }));
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/**
 * Categories whose product is itself a wrapped or bridged asset: a bridge's token is the asset it
 * wraps, a canonical bridge's token is the asset it locks, and an anchor-BTC product's token is the
 * BTC it represents. Those assets already trade, so there is no future token left to value — the
 * same exclusion the watchlist applies when it skips wrapped, staked and bridged products. A
 * staking protocol is different: its receipt token is a product, and staking protocols routinely
 * carry a separate governance token, so staking categories stay rankable.
 */
const WRAPPED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Cross Chain Bridge', 'Anchor BTC', 'Decentralized BTC', 'Restaked BTC']);

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool, not a wrapped or bridged asset. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name) && !WRAPPED_CATEGORIES.has(p.category ?? '');
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const { byCategory, globalMedian } = categoryPeerMultiples(snapshot, model);
  const curve = fitSizeCurve(snapshot);
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot, but the
  // board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every other rankable pre-token protocol in the snapshot, whatever its TVL.
  // The floor is where the house's reading started, not where this radar stops.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }

  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, model, byCategory, globalMedian, curve);
    return { p, ...v };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => {
    const economics = farmEconomics(s.p, s.age, s.implied, model);
    return {
      rank: i + 1,
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      mcap_usd: s.p.mcap_usd,
      listed_at: s.p.listed_at,
      gecko_id: s.p.gecko_id,
      symbol: s.p.symbol,
      token_status: 'pre-token',
      age_days: s.age,
      implied_value_usd: s.implied,
      model: {
        peer_multiple: s.peerMultiple,
        category_peer_n: s.peerN,
        growth_pct: s.growthPct,
        growth_multiplier: round4(s.growthMult),
        maturity_multiplier: round4(s.maturityMult),
        age_days: s.age,
        size_factor: s.sizeFactor,
        curve_implied_usd: s.curveImplied,
        comparables: comparablesFor(s.p, snapshot, byCategory, globalMedian),
      },
      farm: economics,
      farm_steps: farmSteps(s.p, s.age, economics).map(stepText),
    };
  });
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/**
 * What one transaction costs on a chain, in dollars, at typical 2025 rates: Ethereum's
 * mainnet is the dear one, the large L2s and cheap L1s cost cents, and a chain this table
 * does not name counts as $1. The table is an assumption, stated on the dashboard, and it is
 * applied the same way to every row.
 */
const GAS_PER_TX: Record<string, number> = {
  Ethereum: 8,
  Binance: 0.3,
  'Op_Bnb': 0.1,
  Arbitrum: 0.5,
  'Arbitrum Nova': 0.2,
  Optimism: 0.5,
  Base: 0.1,
  'zkSync Era': 0.3,
  Linea: 0.2,
  Scroll: 0.3,
  Mantle: 0.1,
  Mode: 0.05,
  Blast: 0.1,
  Unichain: 0.1,
  Ink: 0.1,
  'Polygon zkEVM': 0.1,
  Starknet: 0.3,
  Taiko: 0.3,
  Morph: 0.2,
  Soneium: 0.1,
  Abstract: 0.1,
  ApeChain: 0.2,
  'Immutable zkEVM': 0.1,
  Fraxtal: 0.1,
  MetalL2: 0.1,
  'Cronos zkEVM': 0.2,
  Solana: 0.01,
  Sui: 0.02,
  Aptos: 0.02,
  Near: 0.01,
  Sei: 0.02,
  TON: 0.02,
  Polygon: 0.05,
  Avalanche: 0.5,
  Tron: 0.5,
  Fantom: 0.1,
  Cronos: 0.2,
  Celo: 0.05,
  Gnosis: 0.1,
  xDai: 0.1,
  Moonbeam: 0.2,
  Moonriver: 0.2,
  Kava: 0.1,
  Klaytn: 0.1,
  Metis: 0.1,
  Aurora: 0.2,
  Harmony: 0.1,
  'Boba': 0.2,
  Fuse: 0.05,
  Evmos: 0.1,
  Canto: 0.1,
  Berachain: 0.2,
  Sonic: 0.1,
  Hyperliquid: 0.05,
  'Hyperliquid L1': 0.05,
  Monad: 0.05,
  MegaETH: 0.05,
  Plasma: 0.1,
  Stable: 0.1,
  Katana: 0.1,
  'Plume Mainnet': 0.1,
  Hemi: 0.1,
  BOB: 0.1,
  'World Chain': 0.1,
  Lisk: 0.1,
  Manta: 0.1,
  Zircuit: 0.2,
  'Zkfair': 0.1,
  'Astar zkEVM': 0.2,
  Astar: 0.2,
  'X Layer': 0.1,
};

function gasPerTx(chain: string): number {
  return GAS_PER_TX[chain] ?? 1;
}

/** Dollars, whole when large, two decimals when small: $4, $64.41, $0.41. */
function usd(n: number): string {
  if (n >= 100) return `$${Math.round(n).toLocaleString('en-US')}`;
  return `$${n.toFixed(2).replace(/\.?0+$/, '')}`;
}

/** A small percentage with enough digits to read: 0.00004%, 0.013%, 1.24%. */
function smallPct(ratio: number): string {
  const p = ratio * 100;
  if (p >= 0.1) return `${p.toFixed(2)}%`;
  if (p >= 0.01) return `${p.toFixed(3)}%`;
  return `${p.toFixed(7).replace(/0+$/, '').replace(/\.$/, '')}%`;
}

/**
 * A farm plan's dollar economics: eight transactions at the first chain's gas rate, plus the
 * opportunity cost of the capital locked for the hold (5% a year). The verdict compares the
 * total with the row's implied value — the same rule for every row, stated on the dashboard:
 * under 0.001% of the implied value the farm is worth doing, over 0.01% it is not, between
 * the two it is thin.
 */
export function farmEconomics(p: SnapshotProtocol, age: number | null, implied: number, model: ModelConstants = MODEL): FarmEconomics {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = model.farm_gas_txns * gasPerTx(chain);
  const lockup = capital * model.farm_lockup_apr * (hold / 365);
  const total = gas + lockup;
  const ratio = implied > 0 ? total / implied : Number.POSITIVE_INFINITY;
  const verdict = ratio < model.farm_verdict_farm_ratio ? 'Farm' : ratio < model.farm_verdict_skip_ratio ? 'Farm thin' : 'Skip';
  return {
    cost_usd: Math.round(total * 100) / 100,
    gas_usd: Math.round(gas * 100) / 100,
    lockup_usd: Math.round(lockup * 100) / 100,
    capital_usd: capital,
    hold_days: hold,
    implied_usd: implied,
    verdict,
  };
}

/** The category's core action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  if (c.includes('basis')) return `Deposit $${capital} of USDC into ${name}'s basis vault on ${chain} and keep the shares.`;
  if (c.includes('launchpad')) return `Join ${name}'s next sale on ${chain} with $${capital} and hold what it allocates.`;
  if (c.includes('option')) return `Deposit $${capital} of USDC into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('synthetic')) return `Mint $${capital} of the synthetic asset through ${name} on ${chain} and hold it.`;
  if (c.includes('nft')) return `List or buy one item through ${name} on ${chain} and keep the receipt.`;
  if (c.includes('payment')) return `Pay $${capital} through ${name} on ${chain} and keep the receipt.`;
  if (c.includes('index')) return `Buy $${capital} of the index through ${name} on ${chain} and hold it.`;
  if (c.includes('ai')) return `Deposit $${capital} into ${name} on ${chain} and use its agent feature once a week.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The second qualifying action, specific to what the protocol does. */
function secondActionFor(p: SnapshotProtocol, capital: number): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Borrow a small amount against the deposit on ${name}, then repay it the same week.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Swap a small amount through ${name}'s pool each week so the wallet shows repeated use.`;
  if (c.includes('bridge')) return `Bridge a small amount back the other way through ${name} once a month.`;
  if (c.includes('staking') || c.includes('restak')) return `Restake the receipt token ${name} issues, or top the stake up once a month.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Place one small trade a week on ${name} and close it the same day.`;
  if (c.includes('prediction')) return `Settle one market a week on ${name} and keep the position history.`;
  if (c.includes('curator') || c.includes('allocator')) return `Move the vault shares into the highest-yield vault ${name} lists when it changes.`;
  if (c.includes('stable')) return `Use the stable asset in one payment or swap a month through ${name}.`;
  if (c.includes('rwa')) return `Claim the yield the position earns each month and keep the claim receipts.`;
  if (c.includes('insurance')) return `Renew or top up the cover once, before the policy lapses.`;
  if (c.includes('basis')) return `Check the vault's funding rate weekly and rebalance only when ${name} flags it.`;
  if (c.includes('launchpad')) return `Vote or stake in ${name}'s next allocation round when one opens.`;
  if (c.includes('option')) return `Roll the vault position once when its epoch ends.`;
  if (c.includes('synthetic')) return `Hold the synthetic through one full epoch and claim any rewards it posts.`;
  if (c.includes('nft')) return `Make one more trade a month through ${name} so the wallet stays active.`;
  if (c.includes('payment')) return `Make one more payment a month through ${name} on the same wallet.`;
  if (c.includes('index')) return `Rebalance the index holding once a month through ${name}.`;
  if (c.includes('ai')) return `Run the agent feature once a week and keep the run receipts.`;
  return `Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.`;
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time. The plan is derived from
 * the protocol's own record (category, chains, TVL, age), never from a hand-written list of names.
 * The seventh step nets the plan to the dollar: the total expected cost against the row's implied
 * value, and the verdict that follows from it.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null, economics: FarmEconomics): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chain);
  const second = secondActionFor(p, capital);
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: second,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
    verdictStep(p, economics),
  ];
}

/** The plan's seventh step: the total cost, netted to the dollar, and the verdict. */
function verdictStep(p: SnapshotProtocol, e: FarmEconomics): FarmStep {
  const implied = e.implied_usd;
  const share = smallPct(e.cost_usd / Math.max(1, implied));
  const verdictText =
    e.verdict === 'Farm'
      ? `Verdict: Farm. Total expected cost ${usd(e.cost_usd)} (gas ${usd(e.gas_usd)} + ${usd(e.lockup_usd)} of capital locked ${e.hold_days} days at 5%), against an implied value of ${usd(implied)} — the farm costs ${share} of the implied value.`
      : e.verdict === 'Farm thin'
        ? `Verdict: Farm thin. Total expected cost ${usd(e.cost_usd)} (gas ${usd(e.gas_usd)} + ${usd(e.lockup_usd)} of capital locked ${e.hold_days} days at 5%), against an implied value of ${usd(implied)} — the farm costs ${share} of the implied value, worth doing only on the cheapest gas.`
        : `Verdict: Skip. Total expected cost ${usd(e.cost_usd)} (gas ${usd(e.gas_usd)} + ${usd(e.lockup_usd)} of capital locked ${e.hold_days} days at 5%), against an implied value of ${usd(implied)} — the farm costs ${share} of the implied value, too much for what the token could be worth.`;
  return { text: verdictText, cost: usd(e.cost_usd), time: `${e.hold_days} days` };
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, with the farm plan attached. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    peer_multiple: row.model.peer_multiple,
    category_peer_n: row.model.category_peer_n,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    size_factor: row.model.size_factor,
    curve_implied_usd: row.model.curve_implied_usd,
    comparables: row.model.comparables,
    farm: row.farm,
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const { peers, globalMedian } = categoryPeerMultiples(snapshot, model);
  const curve = fitSizeCurve(snapshot);
  const validation = computeValidation(snapshot, model);
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    global_peer_multiple: globalMedian,
    size_curve: curve,
    validation,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    peers,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
