# Slipmark

**Live: [slipmark.vercel.app](https://slipmark.vercel.app)** · [demo video](https://youtu.be/zBKbccDBDZA) · [recorded demo](https://slipmark.vercel.app/report?demo=1) · [a real seal](https://slipmark.vercel.app/seal/5tAeRqaiyW7TugMYpWKJEZtwNicBUjtd4SfPwUT243U5xYWibwm3KDnossZoMNXiNgZFz95yAfZpXE97g6KE2epp) · [for judges](https://slipmark.vercel.app/judges) · [app cost index](https://slipmark.vercel.app/apps)

**You saw one price. You got another.** Slipmark measures what Solana trading apps really cost. That means fees as they actually leave your wallet, not the advertised rate, plus price impact and network cost, from real swaps and Coingecko data. Two surfaces:

- **App cost index (`/apps`):** every major trading app measured with the same method on recent real swaps, ranked by the fee each app takes, with what never reached a pool measured per venue from Coingecko's trade index.
- **Wallet report (`/report`):** any wallet's swaps, labelled by the app that executed them, with a per-swap receipt.

Slipmark began as an execution-quality report for any Solana wallet. It measures what every swap actually cost against the Coingecko market price the minute before it executed. It then reconciles each fill with Coingecko's own trade index, which reveals how much of that cost went to bots and front-ends before your trade ever reached a pool.

Built for the Coingecko API × Superteam **Long Tail** hackathon, *Trading & Financial Markets* track.

![Demo report](docs/report.png)

## Verify in five minutes (no API keys needed)

```bash
git clone <this repo> && cd slipmark
npm install
npm test        # 47 tests: parser on real mainnet txs, cost math, 7 failure drills, deterministic replay
npm run dev     # open http://localhost:3000/report?demo=1 and http://localhost:3000/judges
```

Without a key, Slipmark serves a **recorded replay** of a real mainnet wallet: every Solana RPC and Coingecko response captured on 10 Dec 2026. The UI labels it *Recorded replay*, and the replay test checks that it reproduces the recorded summary exactly.

To audit any wallet live, copy `.env.example` to `.env.local` and set `COINGECKO_API_KEY` (Analyst plan or above).

| Page | What it shows |
|---|---|
| `/apps` | App cost index: app fee, in-pool execution and network cost per trading app, with sample sizes, spread and a no-app baseline |
| `/report?wallet=<address>` | The audit: total cost, off-pool vs in-pool split, size vs cost scatter, size guard and a ledger in which every swap opens its proof |
| `/judges` | Each judging criterion mapped to an action, the expected result and live evidence |
| `/drills` | Seven failure drills you can run in the browser, each showing the healthy run beside the broken one |
| `/findings` | Multi-wallet study comparing Slipmark with the obvious baseline, with denominators and caveats |
| `/api/verify?sig=…&wallet=…` | Live recompute of one swap, with every input in the JSON |
| `/api/health` | Data mode plus Coingecko and Solana RPC reachability |

## How apps are identified

The app fee is not inferred. It is the SOL the trader's wallet sends to third-party accounts inside the swap transaction. For example, the demo wallet's 2-SOL buy sends 0.0096 + 0.0064 + 0.0040 SOL to three wallets, exactly 1%, split 48/32/20. Apps are named only when those recipients, or the app's router program, appear in [DefiLlama's public fee adapters](https://github.com/DefiLlama/dimension-adapters/tree/master/fees), which DefiLlama itself uses to count each app's fees (Axiom, Photon, BullX, Maestro, Banana Gun, Bloom and Telemetry; addresses only, see `src/lib/apps.ts`). Every other app is shown by its top fee wallet, never guessed.

## What it measures

For every swap the wallet made:

```
cost = (amount sold × mark_sold) − (amount bought × mark_bought) + network fee + Jito tips
mark = Coingecko close of the last full minute *before* the swap (never the candle the swap itself moved)
```

Each swap is then split at the **block-before mark**, the last Coingecko-indexed trade of the token in a strictly earlier block (usually 0–3 s before):

```
market drift = cost vs minute mark − cost vs block-before mark   (the market moving before your trade landed)
execution    = app fee (measured from transfers) + in-pool cost (impact, LP fees, MEV)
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

Coingecko's token OHLCV picks a token's "most liquid pool" by *reported reserve*. For SOL on 10 Dec 2026, it picked a MONERO/SOL pool reporting about $1.9B of reserve, with candles up to two hours apart. On the recorded demo wallet, that default could price only **8 of 32** swaps, and the reported cost would have shrunk from **$743.72 to $54.01**. Slipmark ranks pools by 24h volume and prices 32 of 32. The `default-pool` drill reproduces this offline, and `/findings` measures it across wallets.

Coingecko's trade index can also miss a hop of a multi-hop route (for example token → X → cbBTC → SOL, where the final hop is absent). A naive reconciliation turns that into an impossible negative fee. Slipmark checks that the route closes (every intermediate token nets to zero) and that the fee share is plausible. Otherwise it marks the swap *partial*.

### App cost index: 316 real swaps, measured 2026-12-11

`npm run app-index` samples recent swaps of at least 0.5 SOL through each labelled app's fee wallets, plus recent Jupiter swaps for the baseline, with at most 3 swaps per trader so one heavy wallet or bot can't set an app's median. Every swap is measured with the report's method and reconciled against Coingecko's wallet trade index. If a labelled router program executed the trade, the trade belongs to that app; otherwise an app's listed fee wallet must receive the majority of the fee (a tool sending a token amount to a well-known app wallet is not that app).

- **Apps are ranked only on the fee they take**: SOL or token transfers from the wallet to third parties inside the swap, at the top level or from the transaction's own entry program. Route legs inside aggregators and AMMs are excluded. Labelled apps: **100–129 bps** at the median. BullX is not ranked: DefiLlama marks its adapter dead and its listed wallet now receives about 1 bps, so it may no longer be BullX's fee wallet. Medians move between snapshots as the mix of traders changes; the p25–p75 range is shown for that reason.
- **The rest that never reached a pool is mostly the venue's fee, so it is reported per venue.** Coingecko's index shows what each swap actually put into the pool. Beyond the app fee, the remainder tracks the venue, not the app: about 94 bps on PumpSwap and 122 bps on Pump.fun, consistent with the protocol and creator fees they take inside their own programs, and none on Meteora. An earlier version of this index charged that to the apps; an independent review caught it, and this is the corrected method.
- **The baseline is chosen by route, not by result**: Jupiter swaps with no third-party transfer and no app program (39 swaps; 5 bps never reached a pool).

| App | Swaps (traders) | App fee (median, p25–p75) | Where it traded | In-pool, indicative | Label |
|---|---:|---|---|---:|---|
| Direct route (no app) | 39 (36) | 0 bps (0–0) | PumpSwap 64% · Meteora DLMM 13% | 100 bps | baseline: chosen by route |
| Unlabelled · KfHb…zMFQ | 44 (37) | 45 bps (40–45) | Orca + Pump.fun 14% · PumpSwap + meteora-dlmm-pro + Orca 10% | 214 bps | unlabelled, by fee wallet |
| Axiom | 27 (26) | 100 bps (100–100) | PumpSwap 56% · Pump.fun 44% | 735 bps | DefiLlama fee adapter |
| Telemetry | 39 (19) | 100 bps (92–100) | Pump.fun 23% · PumpSwap 13% | 226 bps | DefiLlama fee adapter |
| Banana Gun | 22 (16) | 102 bps (100–115) | PumpSwap 45% · Meteora DLMM 9% | 305 bps | DefiLlama fee adapter |
| Photon | 31 (14) | 102 bps (101–120) | Pump.fun 29% · Meteora DLMM 13% | 262 bps | DefiLlama fee adapter |
| Bloom | 37 (22) | 119 bps (105–148) | Pump.fun 27% · PumpSwap 22% | 498 bps | DefiLlama fee adapter |
| Maestro | 37 (25) | 129 bps (108–155) | PumpSwap 27% · Pump.fun 24% | 494 bps | DefiLlama fee adapter |

| Venue (pool DEX) | Swaps confirmed | Never reached a pool (median) | Of which beyond the app fee |
|---|---:|---:|---:|
| PumpSwap | 114 | 95 bps | 94 bps |
| Pump.fun | 49 | 222 bps | 122 bps |
| Raydium AMM | 13 | 111 bps | 0 bps |
| Meteora DLMM | 12 | 100 bps | 0 bps |
| Meteora DLMM + PumpSwap | 6 | 102 bps | 0 bps |
| Raydium LaunchLab | 5 | 106 bps | 0 bps |

Apps with fewer than 10 qualifying swaps are not ranked: none. Per-swap rows (with venue) are in `study/app-index.json`, and any row can be recomputed at `/api/verify`.

### Findings: 565 real swaps, 17 wallets (10 Dec 2026)

`npm run study` runs Slipmark and the obvious baseline (Coingecko's default pool) on the same swaps, with the same arrival rule and staleness limit:

| Metric | Default pool | Slipmark | n |
|---|---|---|---|
| Swaps with a fresh arrival price | 228 (40.4%) | **561 (99.3%)** | 565 |
| Swaps gained / lost by pool choice | — | 333 gained / 0 lost | 565 |
| Mark agreement where both priced | — | median 0% difference, 12 legs >1% apart | 456 legs |
| Reconciled with Coingecko's trade index | — | 489 matched · 63 partial (27 missing a hop) · 13 not indexed | 565 |
| Reconciled swaps paying >0.5% off-pool | — | 125 (75th percentile 0.6%) | 489 |
| Sandwich patterns flagged | — | 7 | 565 |

The sample is small and not random: recent Jupiter, PumpSwap and Meteora traders, with automated wallets excluded. Per-swap rows are in `study/results.json`, and each can be recomputed at `/api/verify`. See `/findings` for caveats.

## How Solana is used

- **Onchain data is the input.** `getSignaturesForAddress` and `getTransaction` (jsonParsed, v0 and v1 transactions with address lookup tables) read the wallet's history straight from mainnet RPC.
- **Route-agnostic swap detection.** Slipmark nets the balance changes of every token account the wallet owns, plus its SOL balance, and merges wrapped SOL. A swap is exactly one asset out and one asset in, so Jupiter, Raydium, Orca, Meteora, Pump.fun and trading bots all work without per-DEX decoders.
- **Fees are separated from cost.** The network fee (base plus priority) and Jito tips to the eight tip accounts are reported separately. Refundable account rent is detected and **never** counted as cost.
- **Wallet connect.** Phantom, Solflare and Backpack can share their address read-only. Slipmark never asks for a signature and never moves funds.
- **Seal: an onchain attestation the wallet signs.** On a live report, "Seal this score on Solana" asks the audited wallet to sign a Memo transaction recording the headline (cost, fees, execution, bps, window) plus Slipmark's Ed25519 attestation over exactly those numbers (`a=`). Slipmark only attests numbers it computed itself, so a wallet cannot seal made-up figures; only that wallet can sign the transaction, and it moves no funds. `/seal/<signature>` reads it back from mainnet and checks that the signer is the audited wallet and that the attestation verifies against Slipmark's published public key (`SLIPMARK_ATTESTOR_PUBKEY`, also shown on the page). A hand-written memo with a recomputed digest is rejected (`tests/seal.test.ts`). Slipmark's attestor public key (Ed25519, SPKI DER, base64) is `MCowBQYDK2VwAyEAXVNjHjdOdZblQhQEMUqzZ60UjIsRRDq5SFkPUn/xQl8=`; check any memo offline with Node's `crypto.verify(null, canonicalJsonOfFields, key, signature)`. Endpoints that start live audits are rate-limited per IP. **A real seal on mainnet:** [slipmark.vercel.app/seal/5tAeRqaiyW…](https://slipmark.vercel.app/seal/5tAeRqaiyW7TugMYpWKJEZtwNicBUjtd4SfPwUT243U5xYWibwm3KDnossZoMNXiNgZFz95yAfZpXE97g6KE2epp) (10 priced swaps, $1.65 cost, 88 bps; signed by the audited wallet and attested by Slipmark; [transaction on Solscan](https://solscan.io/tx/5tAeRqaiyW7TugMYpWKJEZtwNicBUjtd4SfPwUT243U5xYWibwm3KDnossZoMNXiNgZFz95yAfZpXE97g6KE2epp)). The project was called Fillmark when that seal was made, so its memo starts with the legacy `fillmark:v1` prefix; new seals use `slipmark:v1`, and the verifier accepts both (the attestation covers only the numbers). `npx tsx scripts/simulate-seal.ts` builds the seal for the demo report and simulates it on mainnet without a signature: the Memo program logs `Signed by 2S7e…` and the memo, and returns success. Also available as a Blink at `/seal` (`/api/actions/seal`, type `transaction`).
- **Solana Action (Blink).** Share `https://<host>/audit` on X and it unfurls as an **Audit my fills** Blink. One tap passes the viewer's connected wallet address and opens their report through the Actions `external-link` response, with no transaction to sign. The Action is served from `/api/actions/audit` and mapped by `/actions.json`, with Actions CORS and `X-Action-Version` / `X-Blockchain-Ids` headers.

## Failure behaviour

| Situation | What Slipmark does | Drill |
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

Stack: Next.js 15 (App Router), React 19 and TypeScript, with no UI framework. Fonts are Sora, Geist and Geist Mono (SIL OFL), self-hosted through `next/font`. Tests use Vitest; screenshots use Playwright Core.

## Limitations

- Totals use a minute-close mark. Each ledger row is priced against the trades in the block before it when Coingecko indexed one, and falls back to the minute close (labelled "min") only when it didn't.
- When Coingecko misses a hop or never indexed a swap, the off-pool/in-pool split comes from the transaction's own transfers ("onchain split"). That off-pool figure is a floor and is kept out of the verified totals. Amount conflicts between the sources are left unsplit on purpose.
- Sandwich flags are checked against Solana's block order (`getBlock`): confirmed only when the other trader's trades land either side of yours, dropped otherwise. That proves the shape, not intent.
- The size guard's ~1% figure is a constant-product estimate.
- Live audits read the latest 120 transactions, or 300 with "Scan deeper". The 30-day window is the limit of Coingecko's trade index.

## Built during the hackathon

Everything in this repository was written from 10 Dec 2026, within the hackathon period of 1–15 Dec 2026.

## License

MIT. Coingecko data is subject to Coingecko's API terms.
