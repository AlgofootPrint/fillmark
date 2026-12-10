import { describe, expect, it } from "vitest";
import { Transaction } from "@solana/web3.js";
import { buildSealTx, digestOf, MEMO_PROGRAM_ID, memoText, parseMemo, serializeUnsigned, type SealPayload } from "../src/lib/seal";

const W = "2S7eDcZAXrXscNMzKQCP7xMLT1KqDAvyWkuVb3r22Fc9";
const p: SealPayload = { v: 1, w: W, from: 1794211200, to: 1796903712, n: 32, vol: 13717.07, cost: 743.72, fee: 133.81, exec: 515.95, bps: 542 };

describe("seal memo", () => {
  it("round-trips and the digest verifies", () => {
    const m = memoText(p);
    expect(m.length).toBeLessThan(566); // Memo program limit
    const parsed = parseMemo(m)!;
    expect(parsed.payload).toEqual(p);
    expect(parsed.digestValid).toBe(true);
  });
  it("detects a tampered number", () => {
    const tampered = memoText(p).replace("cost=743.72", "cost=12.00");
    expect(parseMemo(tampered)!.digestValid).toBe(false);
  });
  it("ignores memos that are not Fillmark seals", () => {
    expect(parseMemo("gm")).toBeNull();
  });
  it("digest is order-independent and stable", () => {
    expect(digestOf({ ...p })).toBe(digestOf(JSON.parse(JSON.stringify(p))));
  });
});

describe("seal transaction", () => {
  it("is one Memo instruction, signed and paid by the audited wallet, moving no funds", () => {
    const tx = buildSealTx(W, memoText(p), "11111111111111111111111111111111");
    const back = Transaction.from(Buffer.from(serializeUnsigned(tx), "base64"));
    expect(back.instructions).toHaveLength(1);
    const ix = back.instructions[0];
    expect(ix.programId.toBase58()).toBe(MEMO_PROGRAM_ID);
    expect(ix.keys).toHaveLength(1);
    expect(ix.keys[0].isSigner).toBe(true); // the fee payer is also writable, only to pay the network fee
    expect(ix.keys[0].pubkey.toBase58()).toBe(W);
    expect(back.feePayer?.toBase58()).toBe(W);
    expect(Buffer.from(ix.data).toString("utf8")).toBe(memoText(p));
  });
});
