import { describe, expect, it } from "vitest";
import { checkRateLimit, resetRateLimit } from "@/lib/rate-limit";

describe("checkRateLimit", () => {
  it("allows requests under the limit and blocks once exceeded", async () => {
    const key = `test:${Math.random()}`;
    for (let i = 0; i < 3; i++) {
      expect((await checkRateLimit(key, 3, 60_000)).allowed).toBe(true);
    }
    const blocked = await checkRateLimit(key, 3, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterMs).toBeGreaterThan(0);
  });

  it("resetRateLimit clears the bucket immediately", async () => {
    const key = `test:${Math.random()}`;
    await checkRateLimit(key, 1, 60_000);
    expect((await checkRateLimit(key, 1, 60_000)).allowed).toBe(false);
    await resetRateLimit(key);
    expect((await checkRateLimit(key, 1, 60_000)).allowed).toBe(true);
  });

  it("tracks independent keys separately", async () => {
    const keyA = `test-a:${Math.random()}`;
    const keyB = `test-b:${Math.random()}`;
    await checkRateLimit(keyA, 1, 60_000);
    expect((await checkRateLimit(keyA, 1, 60_000)).allowed).toBe(false);
    expect((await checkRateLimit(keyB, 1, 60_000)).allowed).toBe(true);
  });
});
