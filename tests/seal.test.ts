import { beforeAll, describe, expect, it } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import { Transaction } from "@solana/web3.js";
import { buildSealTx, digestOf, MEMO_PROGRAM_ID, memoText, parseMemo, serializeUnsigned, type SealPayload } from "../src/lib/seal";

const W = "2S7eDcZAXrXscNMzKQCP7xMLT1KqDAvyWkuVb3r22Fc9";
const p: SealPayload = { v: 1, w: W, from: 1794211200, to: 1796903712, n: 32, vol: 13717.07, cost: 743.72, fee: 133.81, exec: 515.95, bps: 542 };

beforeAll(() => {
  const { privateKey } = generateKeyPairSync("ed25519");
  process.env.SLIPMARK_ATTESTOR_SECRET = Buffer.from(privateKey.export({ type: "pkcs8", format: "pem" }) as string).toString("base64");
  delete process.env.SLIPMARK_ATTESTOR_PUBKEY;
});

describe("seal memo", () => {
  it("round-trips; digest self-consistent and Slipmark attestation valid", () => {
    const m = memoText(p);
    expect(m.length).toBeLessThan(566); // Memo program limit
    const parsed = parseMemo(m)!;
    expect(parsed.payload).toEqual(p);
    expect(parsed.digestValid).toBe(true);
    expect(parsed.attested).toBe(true);
  });
  it("a forged memo with a recomputed digest is NOT attested (the judge's attack)", () => {
    const fake: SealPayload = { ...p, cost: 0, vol: 1_000_000 };
    const forged = `slipmark:v1 w=${fake.w} from=${fake.from} to=${fake.to} n=${fake.n} vol=${fake.vol} cost=${fake.cost} fee=${fake.fee} exec=${fake.exec} bps=${fake.bps} d=${digestOf(fake)}`;
    const parsed = parseMemo(forged)!;
    expect(parsed.digestValid).toBe(true); // anyone can compute this…
    expect(parsed.attested).toBe(false); // …but not Slipmark's signature
  });
  it("reusing a genuine attestation on changed numbers fails", () => {
    const genuine = memoText(p);
    const a = genuine.match(/ a=(\S+)$/)![1];
    const tampered: SealPayload = { ...p, cost: 12 };
    const parsed = parseMemo(`slipmark:v1 w=${W} from=${p.from} to=${p.to} n=${p.n} vol=${p.vol} cost=12 fee=${p.fee} exec=${p.exec} bps=${p.bps} d=${digestOf(tampered)} a=${a}`)!;
    expect(parsed.attested).toBe(false);
  });
  it("new seals use the slipmark:v1 prefix", () => {
    expect(memoText(p).startsWith("slipmark:v1 ")).toBe(true);
  });
  it("seals published under the legacy fillmark:v1 prefix still verify", () => {
    const legacy = memoText(p).replace(/^slipmark:v1 /, "fillmark:v1 ");
    const parsed = parseMemo(legacy)!;
    expect(parsed.payload).toEqual(p);
    expect(parsed.digestValid).toBe(true);
    expect(parsed.attested).toBe(true);
  });
  it("ignores memos that are not Slipmark seals", () => {
    expect(parseMemo("gm")).toBeNull();
  });
});

describe("seal transaction", () => {
  it("is one Memo instruction, signed and paid by the audited wallet", () => {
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
