import { describe, expect, it } from "vitest";
import { limited } from "../src/lib/ratelimit";

describe("rate limiter", () => {
  it("allows up to max hits per window, then asks the client to wait", () => {
    const key = `t:${Math.random()}`;
    for (let i = 0; i < 3; i++) expect(limited(key, 3)).toBe(0);
    expect(limited(key, 3)).toBeGreaterThan(0);
  });
});
