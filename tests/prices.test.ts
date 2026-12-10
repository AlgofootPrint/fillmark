import { describe, expect, it, vi } from "vitest";

// Pool A is the highest-volume pool but stops trading an hour before T2; pool B covers T2.
const T1 = 1_800_000_045;
const T2 = T1 + 3 * 3600;
const minute = (t: number) => Math.floor(t / 60) * 60;

vi.mock("../src/lib/coingecko/client", () => ({
  tokenPoolsByVolume: vi.fn(async (mint: string) =>
    mint === "NOPOOLS"
      ? { data: [] }
      : { data: [{ attributes: { address: "A", name: "TOK / SOL" } }, { attributes: { address: "B", name: "TOK / USDC" } }] },
  ),
  poolOhlcvMinute: vi.fn(async (pool: string, _mint: string, before: number) => {
    const m = minute(before);
    const list =
      pool === "A"
        ? [[m, 1, 1.1, 0.9, 1.05, 10], [m - 60, 1, 1.1, 0.9, 1.0, 10]].filter((c) => c[0] <= minute(T1))
        : [[m, 2, 2, 2, 2.2, 10]];
    return { data: { attributes: { ohlcv_list: list.length ? list : [[minute(T1) - 60, 1, 1, 1, 1.0, 1]] } } };
  }),
}));

const { PriceBook } = await import("../src/lib/tca/prices");

describe("PriceBook arrival benchmark", () => {
  it("uses the close of the minute before the trade's minute — never the trade's own candle", async () => {
    const book = new PriceBook();
    await book.load("TOK", [T1]);
    const a = book.arrival("TOK", T1);
    expect("priceUsd" in a && a.priceUsd).toBe(1.05);
    expect("candleTs" in a && a.candleTs).toBe(minute(T1) - 60);
    expect("pool" in a && a.pool).toBe("A");
  });

  it("falls back to the next highest-volume pool when the first has no fresh candle", async () => {
    const book = new PriceBook();
    await book.load("TOK", [T1, T2]);
    const a = book.arrival("TOK", T2);
    expect("pool" in a && a.pool).toBe("B");
    expect("priceUsd" in a && a.priceUsd).toBe(2.2);
  });

  it("refuses to price when every pool is stale", async () => {
    const book = new PriceBook();
    await book.load("TOK", [T1]);
    const a = book.arrival("TOK", T1 + 6 * 3600);
    expect("error" in a && a.error).toMatch(/min before this swap/);
  });

  it("reports untracked tokens instead of inventing a price", async () => {
    const book = new PriceBook();
    await book.load("NOPOOLS", [T1]);
    const a = book.arrival("NOPOOLS", T1);
    expect("error" in a && a.error).toMatch(/no pools/);
  });
});
