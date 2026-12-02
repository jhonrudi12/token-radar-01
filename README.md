# Token Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/jhonrudi12/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/jhonrudi12/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token-launch radar for the make.fun **token-radar-01** bounty. It reads a sealed
DefiLlama snapshot of 758 protocols, ranks the ones that record no token by an implied
value for the token they might one day launch, and shows a reader how to farm each one.

## Run it

Node 22, standard library only, no network at run time:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json|directory>
```

It writes `out/board.json` (the ranked board), `out/data.js` (the dashboard's dataset),
copies `dashboard/` and `screenshots/` into `out/`, and writes `out/dossier.json` last.

## The model — radar-3

Every rankable protocol is scored from the snapshot's own figures only, through the
tokenized protocols in its own category:

```
peerMultiple(category) = median(mcap_usd / tvl_usd) of the category's tokenized protocols,
                         each ratio winsorized at 10x, then shrunk toward the snapshot-wide
                         median with a prior weight of 4, clamped to [0.02, 3.0]
sizeFactor(TVL)        = curve(TVL) / (TVL x global median), clamped to [0.05, 3.0]
curve(TVL)             = 10 ^ (2.0033 + 0.6652 x log10(TVL)
                               + (0.4749 - 0.6652) x max(0, log10(TVL) - log10(33,419,734)))
implied = round(TVL x peerMultiple x sizeFactor x growthMult x maturityMult)
growthMult   = 1 + clamp(change_7d, -60, 120) / 100 x 0.5
maturityMult = 0.6 + min(age_days, 1095) / 1095 x 0.4   (age unknown: 365 days)
```

The peer table is computed from the snapshot at run time; no protocol name is ever
special-cased. A category with few tokenized peers leans on the global median (0.2227);
a category with none uses it outright. The dashboard recomputes every row's implied
value from the peer table in `data.js` and shows whether it matches `board.json`.

The size curve is the change from radar-2. It is a two-piece least-squares fit of
log market cap on log TVL over the snapshot's 128 tokenized protocols, kinked at their
median TVL ($33,419,734). Both slopes land below 1 — 0.67 below the kink, 0.47 above
it — which is the size effect in numbers: a protocol ten times larger is typically
worth far less than ten times as much. Under radar-2 the implied value scaled linearly
with TVL, so the top of the board was just the three biggest TVLs. Under radar-3 the
curve damps the giants: the largest TVL on the board ($7.45B) drops out of the top ten
entirely, and the top ten runs from $290M down to $64M.

A protocol is rankable when the snapshot records no token for it (no market cap, no
CoinGecko id, no symbol) and it is not an exchange, not a versioned pool of another
protocol, and not a wrapped or bridged asset — a bridge's token is the asset it wraps,
so there is no future token left to value. Staking protocols stay rankable: their receipt
token is a product, and staking protocols routinely carry a separate governance token.

## Why this board can be trusted

The model was backtested on the snapshot itself. Every tokenized protocol's market cap
was predicted from its peers excluding itself — the size curve refitted without it, the
peer table rebuilt without it — over 128 protocols. The median absolute error is 0.58
log-points under radar-3, against 0.72 under radar-2: a 19.9% cut. A log-point is a
factor of ten, so 0.58 means the typical prediction lands within about 3.8× of the real
market cap — still wide, and the dashboard says so rather than hiding it. Eleven of the
fourteen categories with at least three tokenized protocols improve; the three that
worsen (Lending, Liquid Staking, CEX) are named in the dashboard's per-category table,
and CEX is never ranked.

Worked example, the rank-1 row traced end to end: Polymarket International holds
$320.19M of TVL in Prediction Market. Its multiple rests on 1 tokenized peer — Rain
(ratio 10.0000, winsorized) — so the category median is ×10.0000, shrunk toward the
global median (×0.2227) with prior weight 4 to give a multiple of ×2.1782. A flat
multiple would value it at $71.31M; the size curve, fitted at its TVL, predicts
$29.81M, a size factor of ×0.4180. Growth ×0.9946 and maturity ×1.0000 leave the
implied value at $289.96M. Its multiple rests on a single peer — the shrinkage toward
the global median is doing most of the work, and the row carries no per-category
backtest. That is the board's weakest kind of row, and it still tops the board because
the size curve damps its giant TVL by more than half.

## The board

239 rows on the sealed snapshot (2026-11-14): the full 40-protocol watchlist, plus 199
early rows the radar found below the $50M floor's watchlist rules. Implied values run
from $995,818 to $289,955,404. The 24 largest protocols whose token already trades are
set aside in the dashboard's Live token view, at the market's own value — never mixed
into the ranked board.

Each row carries a seven-step farm plan, derived from the protocol's own record (category,
chains, TVL, age): a first position with its cost, a second qualifying action, a hold
period, a claim step that names only the protocol's own page, a log step, and a seventh
step that nets the plan to the dollar — the total expected cost (gas across 8
transactions at the first chain's rate, plus the opportunity cost of the capital locked
for the hold at 5% a year) against the row's implied value, with a verdict. The verdict
compares the plan's cost with the implied value: under 0.0001% of it the farm is worth
doing, over 0.001% it is not, between the two it is thin. On this snapshot that gives
143 Farm, 75 Farm thin and 21 Skip. Every step states its cost and its time.

## Files

- `main.ts` — entrypoint: reads the snapshot, writes the board, data, dashboard, screenshots and dossier.
- `lib/model.ts` — the radar-3 model, the board builder, the farm plans, the snapshot parser.
- `vendor/makefun-board.ts` — the vendored make.fun dossier library.
- `dashboard/` — the static page: `index.html`, `app.css`, `app.js`. No network, no fonts, no images.
- `screenshots/` — board, protocol detail, filtered view, each 1440x900.

## Wording

The dashboard says a protocol "records no token". That is what the snapshot shows; it is
not proof that no token exists.
