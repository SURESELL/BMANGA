import { Redis } from "@upstash/redis";

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();

// Store partagé (Upstash Redis, REST — pas de connexion persistante, donc
// compatible avec des fonctions serverless) quand les identifiants sont
// configurés ; sinon repli en mémoire locale (dev/tests uniquement — ne
// protège pas un déploiement multi-instance, voir docs/REPOSITORY_AUDIT.md §6,
// désormais résolu dès que ces deux variables sont renseignées en prod).
const redis =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
    ? new Redis({
        url: process.env.UPSTASH_REDIS_REST_URL,
        token: process.env.UPSTASH_REDIS_REST_TOKEN,
      })
    : null;

function checkRateLimitMemory(
  key: string,
  limit: number,
  windowMs: number
): { allowed: boolean; retryAfterMs: number } {
  const now = Date.now();
  const bucket = buckets.get(key);

  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterMs: 0 };
  }

  if (bucket.count >= limit) {
    return { allowed: false, retryAfterMs: bucket.resetAt - now };
  }

  bucket.count += 1;
  return { allowed: true, retryAfterMs: 0 };
}

async function checkRateLimitRedis(
  key: string,
  limit: number,
  windowMs: number
): Promise<{ allowed: boolean; retryAfterMs: number }> {
  const redisKey = `ratelimit:${key}`;
  // INCR est atomique côté serveur Redis : pas de lecture-puis-écriture
  // séparée qui laisserait une fenêtre de concurrence entre deux requêtes
  // simultanées (contrairement à un simple get/set).
  const count = await redis!.incr(redisKey);
  if (count === 1) {
    await redis!.pexpire(redisKey, windowMs);
  }
  if (count > limit) {
    const ttl = await redis!.pttl(redisKey);
    return { allowed: false, retryAfterMs: ttl > 0 ? ttl : windowMs };
  }
  return { allowed: true, retryAfterMs: 0 };
}

/**
 * Limiteur de débit à fenêtre fixe, par clé. Voir la définition de `redis`
 * ci-dessus pour le choix du store.
 */
export async function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): Promise<{ allowed: boolean; retryAfterMs: number }> {
  if (!redis) return checkRateLimitMemory(key, limit, windowMs);

  try {
    return await checkRateLimitRedis(key, limit, windowMs);
  } catch (error) {
    // Panne/latence Redis : autoriser sans condition (comme pour l'isolation
    // des notifications, lib/critical-incident-alert.ts) transformerait
    // toute panne, même transitoire, en absence totale de limite — exactement
    // le trou qu'Upstash a été ajouté pour combler (signalé par le scanner
    // Vercel : "Redis failures permit unthrottled password-reset email
    // floods"). On replie donc sur le même limiteur en mémoire que lorsque
    // Upstash n'est pas configuré : affaibli sous multi-instance, mais
    // jamais totalement absent.
    console.error("[rate-limit] Upstash indisponible, repli sur le limiteur en mémoire :", error);
    return checkRateLimitMemory(key, limit, windowMs);
  }
}

export async function resetRateLimit(key: string): Promise<void> {
  if (!redis) {
    buckets.delete(key);
    return;
  }
  try {
    await redis.del(`ratelimit:${key}`);
  } catch (error) {
    console.error("[rate-limit] Upstash indisponible, reset ignoré :", error);
  }
}
