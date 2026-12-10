# Fillmark

**You saw one price. You got another.** Fillmark is an execution-quality report for any Solana wallet. It measures what every swap actually cost against the Coingecko market price the minute before it executed. It then reconciles each fill with Coingecko's own trade index, which reveals how much of that cost went to bots and front-ends before your trade ever reached a pool.

Built for the Coingecko API × Superteam **Long Tail** hackathon, *Trading & Financial Markets* track.

![Demo report](docs/report.png)

## Verify in five minutes (no API keys needed)

```bash
git clone <this repo> && cd fillmark
npm install
npm test        # 38 tests: parser on real mainnet txs, cost math, 7 failure drills, deterministic replay
npm run dev     # open http://localhost:3000/report?demo=1 and http://localhost:3000/judges
```

Without a key, Fillmark serves a **recorded replay** of a real mainnet wallet: every Solana RPC and Coingecko response captured on 10 Dec 2026. The UI labels it *Recorded replay*, and the replay test checks that it reproduces the recorded summary exactly.

To audit any wallet live, copy `.env.example` to `.env.local` and set `COINGECKO_API_KEY` (Analyst plan or above).

| Page | What it shows |
|---|---|
| `/report?wallet=<address>` | The audit: total cost, off-pool vs in-pool split, size vs cost scatter, size guard and a ledger in which every swap opens its proof |
| `/judges` | Each judging criterion mapped to an action, the expected result and live evidence |
| `/drills` | Seven failure drills you can run in the browser, each showing the healthy run beside the broken one |
| `/findings` | Multi-wallet study comparing Fillmark with the obvious baseline, with denominators and caveats |
| `/api/verify?sig=…&wallet=…` | Live recompute of one swap, with every input in the JSON |
| `/api/health` | Data mode plus Coingecko and Solana RPC reachability |

## What it measures

For every swap the wallet made:

```
cost = (amount sold × mark_sold) − (amount bought × mark_bought) + network fee + Jito tips
mark = Coingecko close of the last full minute *before* the swap (never the candle the swap itself moved)
```

This is the standard *implementation shortfall* measure from trading desks, applied to a retail Solana wallet. It captures slippage, price impact, LP fees, MEV and any fee taken along the way, whatever the route.

Then, using Coingecko's independent index of the same transaction:

```
off-pool fees = what left the wallet − what reached a pool (valued at the mark)
in-pool cost  = what reached the pool − what came back out
```

![Proof drawer](docs/proof.png)

## How the Coingecko API is used

Coingecko data drives every number. Without it there is no benchmark, no reconciliation and no size guard.

| Endpoint | Role |
|---|---|
| `/onchain/networks/solana/tokens/{mint}/pools?sort=h24_volume_usd_desc` | Picks the benchmark pools for each token by 24h volume (see *Findings*) |
| `/onchain/networks/solana/pools/{pool}/ohlcv/minute?token={mint}&currency=usd` | Arrival mark for both legs of every swap, with fallback across the top three pools |
| `/onchain/networks/solana/wallets/{wallet}/trades` | Independent record of the wallet's trades, matched by tx hash, which splits off-pool from in-pool cost |
| `/onchain/networks/solana/tokens/{mint}/trades/range` | Same-block, same-pool trades, scanned for sandwich patterns |
| `/onchain/networks/solana/tokens/multi/{mints}?include=top_pools` | Symbols, logos, liquidity and deepest pool, which feed the size guard |
| `/onchain/networks/solana/tokens/{mint}/ohlcv/minute` | Baseline only: Coingecko's default "most liquid pool", used in the default-pool drill and the study |

Every screen showing this data carries **Data by Coingecko API**. The key is used server-side only, sent as a header, and never stored in fixtures or logs.

### We audit the data too

Coingecko's token OHLCV picks a token's "most liquid pool" by *reported reserve*. For SOL on 10 Dec 2026, it picked a MONERO/SOL pool reporting about $1.9B of reserve, with candles up to two hours apart. On the recorded demo wallet, that default could price only **8 of 32** swaps, and the reported cost would have shrunk from **$743.72 to $54.01**. Fillmark ranks pools by 24h volume and prices 32 of 32. The `default-pool` drill reproduces this offline, and `/findings` measures it across wallets.

Coingecko's trade index can also miss a hop of a multi-hop route (for example token → X → cbBTC → SOL, where the final hop is absent). A naive reconciliation turns that into an impossible negative fee. Fillmark checks that the route closes (every intermediate token nets to zero) and that the fee share is plausible. Otherwise it marks the swap *partial*.

### Findings: 547 real swaps, 17 wallets (10 Dec 2026)

`npm run study` runs Fillmark and the obvious baseline (Coingecko's default pool) on the same swaps, with the same arrival rule and staleness limit:

| Metric | Default pool | Fillmark | n |
|---|---|---|---|
| Swaps with a fresh arrival price | 202 (36.9%) | **538 (98.4%)** | 547 |
| Swaps gained / lost by pool choice | — | 336 gained / 0 lost | 547 |
| Mark agreement where both priced | — | median 0% difference, 8 legs >1% apart | 404 legs |
| Reconciled with Coingecko's trade index | — | 461 matched · 70 partial (27 missing a hop) · 16 not indexed | 547 |
| Reconciled swaps paying >0.5% off-pool | — | 120 (75th percentile 0.6%) | 461 |
| Sandwich patterns flagged | — | 5 | 547 |

The sample is small and not random: recent Jupiter, PumpSwap and Meteora traders, with automated wallets excluded. Per-swap rows are in `study/results.json`, and each can be recomputed at `/api/verify`. See `/findings` for caveats.

## How Solana is used

- **Onchain data is the input.** `getSignaturesForAddress` and `getTransaction` (jsonParsed, v0 and v1 transactions with address lookup tables) read the wallet's history straight from mainnet RPC.
- **Route-agnostic swap detection.** Fillmark nets the balance changes of every token account the wallet owns, plus its SOL balance, and merges wrapped SOL. A swap is exactly one asset out and one asset in, so Jupiter, Raydium, Orca, Meteora, Pump.fun and trading bots all work without per-DEX decoders.
- **Fees are separated from cost.** The network fee (base plus priority) and Jito tips to the eight tip accounts are reported separately. Refundable account rent is detected and **never** counted as cost.
- **Wallet connect.** Phantom, Solflare and Backpack can share their address read-only. Fillmark never asks for a signature and never moves funds.
- **Solana Action (Blink).** Share `https://<host>/audit` on X and it unfurls as an **Audit my fills** Blink. One tap passes the viewer's connected wallet address and opens their report through the Actions `external-link` response, with no transaction to sign. The Action is served from `/api/actions/audit` and mapped by `/actions.json`, with Actions CORS and `X-Action-Version` / `X-Blockchain-Ids` headers.

## Failure behaviour

| Situation | What Fillmark does | Drill |
|---|---|---|
| Coingecko trade index down | Costs still measured; reconciliation shows *unavailable*; no off-pool fee is guessed | `index-outage` |
| Candles unavailable | Every swap *unpriced*, with a reason; no $0 costs; bps headline withheld | `price-outage` |
| Last price older than 30 min | Swap *unpriced*, stating how stale the price was | `stale-market` |
| Index missing a route hop | Swap *partial*; excluded from the off-pool split | `missing-hop` |
| Index amounts tampered | Mismatch beyond any plausible fee → *partial* | `tampered-index` |
| Solana RPC down | Clear error; no half-finished report shown as complete | `solana-outage` |
| Coingecko's default pool is inflated | Volume-ranked pools instead (drill shows the difference) | `default-pool` |

## Architecture

```
src/lib/solana/      rpc.ts (paged signatures, retries, bounded concurrency) · parse.ts (balance-delta swap detection)
src/lib/coingecko/   client.ts (typed endpoints, pacing, header auth)
src/lib/tca/         prices.ts (volume-ranked pool marks + baseline) · compute.ts (shortfall, reconciliation, summary)
src/lib/audit.ts     pipeline as an async generator → streamed to the browser as NDJSON
src/lib/http.ts      record / replay / live, plus request-scoped fault injection for drills
src/lib/drills.ts    seven drills with machine-checked expectations
scripts/             study.ts · record-demo.ts · find-wallets.ts
```

Stack: Next.js 15 (App Router), React 19 and TypeScript, with no UI framework. Fonts are Fraunces, Geist and Geist Mono (SIL OFL), self-hosted through `next/font`. Tests use Vitest; screenshots use Playwright Core.

## Limitations

- The mark is a minute close. On very fast tokens, a single swap's cost is noisy in both directions, so use totals and medians.
- Off-pool and in-pool cost are split only for swaps whose route Coingecko fully indexed.
- Sandwich flags are pattern matches, not proof of intent.
- The size guard's ~1% figure is a constant-product estimate.
- Live audits cover the most recent 120 transactions within 30 days, the window of Coingecko's trade index.

## Built during the hackathon

Everything in this repository was written from 10 Dec 2026, within the hackathon period of 1–15 Dec 2026.

## License

MIT. Coingecko data is subject to Coingecko's API terms.
