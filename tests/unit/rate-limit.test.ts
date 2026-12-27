import { describe, expect, it, vi } from "vitest";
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

// Régression : signalée par le scanner de sécurité Vercel ("Redis failures
// permit unthrottled password-reset email floods"). Quand Upstash est
// configuré mais indisponible, checkRateLimit() autorisait systématiquement
// la requête (fail-open) — une panne, même transitoire, supprimait donc
// totalement la limite sur des routes pré-authentification qui envoient un
// email (forgot-password, register, activate). Doit maintenant se replier
// sur le même limiteur en mémoire que lorsque Upstash n'est pas configuré
// du tout, jamais sur une autorisation inconditionnelle.
describe("checkRateLimit avec Upstash configuré mais en panne", () => {
  it("se replie sur le limiteur en mémoire plutôt que d'autoriser sans condition", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://example.upstash.io");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fake-token-for-test");
    vi.doMock("@upstash/redis", () => ({
      Redis: class {
        incr() {
          return Promise.reject(new Error("ECONNREFUSED (simulated Upstash outage)"));
        }
      },
    }));
    vi.resetModules();
    const { checkRateLimit: checkRateLimitWithBrokenRedis } = await import("@/lib/rate-limit");

    try {
      const key = `test-redis-down:${Math.random()}`;
      for (let i = 0; i < 3; i++) {
        expect((await checkRateLimitWithBrokenRedis(key, 3, 60_000)).allowed).toBe(true);
      }
      const blocked = await checkRateLimitWithBrokenRedis(key, 3, 60_000);
      expect(blocked.allowed).toBe(false);
    } finally {
      vi.unstubAllEnvs();
      vi.doUnmock("@upstash/redis");
      vi.resetModules();
    }
  });
});
