import { readFileSync } from "node:fs";
for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) { const m = line.match(/^([A-Z_]+)=(.*)$/); if (m && m[2].trim()) process.env[m[1]] = m[2].trim(); }
const { walletTrades } = await import("../src/lib/coingecko/client");
const { getTransaction } = await import("../src/lib/solana/rpc");
const { parseSwap } = await import("../src/lib/solana/parse");
const [wallet, prefix] = process.argv.slice(2);
const now = Math.floor(Date.now() / 1000);
const rows = (await walletTrades(wallet, now - 2 * 86400, now)).map((r) => r.attributes).filter((r) => r.tx_hash.startsWith(prefix));
for (const r of rows) console.log(r.pool_dex, r.from_token_address.slice(0, 6), r.from_token_amount, "->", r.to_token_address.slice(0, 6), r.to_token_amount, "vol$", r.volume_in_usd);
if (rows[0]) { const s = parseSwap(await getTransaction(rows[0].tx_hash), wallet, rows[0].tx_hash).swap!; console.log("ours", s.sold.mint.slice(0, 6), s.sold.amount, "->", s.bought.mint.slice(0, 6), s.bought.amount, s.venues); }
