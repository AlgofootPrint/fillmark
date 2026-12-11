export const WSOL_MINT = "So11111111111111111111111111111111111111112";

/** One side of a swap, from the wallet's point of view. */
export interface Leg {
  mint: string;
  /** Raw integer amount as a decimal string (exact). */
  raw: string;
  decimals: number;
  /** Human amount (raw / 10^decimals). */
  amount: number;
}

/** A two-legged swap detected in a wallet's transaction. */
export interface ParsedSwap {
  signature: string;
  slot: number;
  blockTime: number; // unix seconds
  sold: Leg;
  bought: Leg;
  /** Base + priority fee paid by the wallet (lamports). 0 if the wallet was not the fee payer. */
  feeLamports: number;
  /** SOL sent to known Jito tip accounts in this tx (lamports). */
  tipLamports: number;
  /** Refundable rent the wallet locked (+) or recovered (-) in token accounts (lamports). Not a trading cost. */
  rentLamports: number;
  /** Human labels of DEX/aggregator programs invoked. */
  venues: string[];
  /** Every program id invoked (top-level and inner), unique. */
  programs: string[];
  /**
   * Small SOL transfers from the wallet to third-party accounts inside the swap (≤5% of the SOL leg):
   * platform, bot and referral fees as they actually moved onchain.
   */
  feeTransfers: { to: string; lamports: number }[];
  /** Token-side fees (non-SOL), e.g. a cut of the bought token or of USDC, valued later at the arrival mark. */
  tokenFees?: { to: string; mint: string; amount: number }[];
  /** All account keys in the tx (used to find the pool CoinGecko indexed). */
  accountKeys: string[];
}

export type SkipReason =
  | "failed"
  | "not-a-swap"
  | "multi-asset"
  | "not-found"
  /** The RPC could not return it (rate-limited or pruned). Not counted as a swap or as a cost. */
  | "unavailable";

export interface SkippedTx {
  signature: string;
  blockTime: number | null;
  reason: SkipReason;
  /** For failed txs: fee burned (lamports). */
  feeLamports?: number;
  venues?: string[];
}

export interface ParseResult {
  swap?: ParsedSwap;
  skipped?: SkippedTx;
}
