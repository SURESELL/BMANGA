import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";

/**
 * Garde-fou SSRF (DEC-10) : le parcours DATA accepte des URL fournies par
 * l'utilisateur pour la lecture IA de liens. Sans ce contrôle, un lien vers
 * une adresse interne (métadonnées cloud, service d'administration,
 * localhost d'un autre conteneur) serait atteint par le serveur applicatif
 * lui-même avec ses propres accès réseau — c'est l'écart explicitement
 * noté dans docs/AUDIT_PREUVIA_360_GAP_MATRIX.md (PRE-F11) et traité ici
 * pour de bon avant toute récupération réelle de contenu externe.
 */

const BLOCKED_HOSTNAMES = new Set(["localhost", "metadata.google.internal"]);

function isPrivateOrReservedIPv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) return true;
  const [a, b] = parts;
  if (a === 0) return true; // "this network"
  if (a === 10) return true; // privé
  if (a === 127) return true; // loopback
  if (a === 169 && b === 254) return true; // link-local (inclut les métadonnées cloud 169.254.169.254)
  if (a === 172 && b >= 16 && b <= 31) return true; // privé
  if (a === 192 && b === 168) return true; // privé
  if (a === 192 && b === 0 && parts[2] === 0) return true; // IETF protocol assignments
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast + réservé
  return false;
}

/**
 * Décompose une adresse IPv6 textuelle valide (`isIP(...) === 6`) en ses 8
 * groupes de 16 bits, quelle que soit sa représentation textuelle. Une même
 * adresse a plusieurs écritures équivalentes (compressée ou non via "::",
 * zéros de tête omis dans un groupe, forme pointillée IPv4 en toute fin) :
 * comparer des préfixes de chaîne contre UNE seule forme canonique (ancienne
 * implémentation) en manque silencieusement toute autre écriture, par
 * exemple "0:0:0:0:0:0:0:1" pour "::1", ou "::ffff:7f00:1" pour
 * "::ffff:127.0.0.1" (la même IPv4 127.0.0.1 mappée, en hexadécimal plutôt
 * qu'en notation pointillée) — trouvaille Vercel "IPv6 literal normalization
 * enables private-network SSRF through mapped addresses" (2026-12-27) :
 * "::ffff:a9fe:a9fe" (169.254.169.254, métadonnées cloud, en hexadécimal)
 * n'était reconnue par aucun de ces préfixes et passait donc pour publique.
 */
function parseIPv6Groups(ip: string): number[] | null {
  const withoutZone = ip.split("%")[0];
  const sides = withoutZone.split("::");
  if (sides.length > 2) return null; // "::" ne peut apparaître qu'une fois

  const splitGroups = (side: string): string[] => (side === "" ? [] : side.split(":"));

  // Forme IPv4 pointillée en toute fin ("...:192.168.1.1") : la convertir en
  // ses deux groupes hexadécimaux équivalents avant de continuer.
  const convertTrailingIPv4 = (groupStrings: string[]): string[] | null => {
    if (groupStrings.length === 0) return groupStrings;
    const last = groupStrings[groupStrings.length - 1];
    if (!last.includes(".")) return groupStrings;
    if (isIP(last) !== 4) return null;
    const [a, b, c, d] = last.split(".").map(Number);
    const hi = (((a << 8) | b) >>> 0).toString(16);
    const lo = (((c << 8) | d) >>> 0).toString(16);
    return [...groupStrings.slice(0, -1), hi, lo];
  };

  const head = convertTrailingIPv4(splitGroups(sides[0]));
  const tail = sides.length === 2 ? convertTrailingIPv4(splitGroups(sides[1])) : [];
  if (head === null || tail === null) return null;

  if (sides.length === 1) {
    if (head.length !== 8) return null;
  } else if (head.length + tail.length > 8) {
    return null;
  }
  const middle = sides.length === 2 ? Array(8 - head.length - tail.length).fill("0") : [];
  const allGroups = [...head, ...middle, ...tail];
  if (allGroups.length !== 8) return null;

  const groups: number[] = [];
  for (const part of allGroups) {
    if (!/^[0-9a-fA-F]{1,4}$/.test(part)) return null;
    groups.push(parseInt(part, 16));
  }
  return groups;
}

function isPrivateOrReservedIPv6(ip: string): boolean {
  const groups = parseIPv6Groups(ip);
  if (!groups) return true; // adresse non reconnue : refuser par prudence

  const [g0, g1, g2, g3, g4, g5, g6, g7] = groups;

  if (groups.every((g) => g === 0)) return true; // "::" (non spécifiée)
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0 && g6 === 0 && g7 === 1) return true; // "::1" (loopback)
  if ((g0 & 0xffc0) === 0xfe80) return true; // fe80::/10, link-local
  if ((g0 & 0xfe00) === 0xfc00) return true; // fc00::/7, ULA

  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0xffff) {
    // IPv4-mapped (::ffff:0:0/96) : reconstruire l'IPv4 encapsulée, quelle
    // que soit la notation (pointillée ou hexadécimale), et la revalider.
    const a = (g6 >> 8) & 0xff;
    const b = g6 & 0xff;
    const c = (g7 >> 8) & 0xff;
    const d = g7 & 0xff;
    return isPrivateOrReservedIPv4(`${a}.${b}.${c}.${d}`);
  }

  return false;
}

function isPrivateOrReservedIp(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) return isPrivateOrReservedIPv4(ip);
  if (version === 6) return isPrivateOrReservedIPv6(ip);
  return true; // ni IPv4 ni IPv6 reconnu : refuser par prudence
}

// Un hôte IPv6 littéral dans une URL est entouré de crochets ("[::1]") :
// à retirer avant toute validation (isIP) ou résolution DNS, sans quoi
// ni l'une ni l'autre ne reconnaît l'adresse pour ce qu'elle est.
function stripBrackets(hostname: string): string {
  if (hostname.startsWith("[") && hostname.endsWith("]")) return hostname.slice(1, -1);
  return hostname;
}

export interface UrlSafetyCheck {
  safe: boolean;
  reason?: string;
  /**
   * IP validée (littérale, ou choisie parmi les adresses résolues par DNS)
   * à utiliser pour la connexion réelle. Portée par le résultat pour que
   * `safeFetchUrl` ne refasse jamais de résolution DNS après coup : c'est
   * cette seconde résolution implicite (un simple `fetch(url)`) qui ouvre
   * la fenêtre de contournement par DNS rebinding — un nom d'hôte qui
   * répond une IP publique à la vérification peut répondre une IP privée
   * à la connexion réelle si le TTL est nul et le second lookup relancé.
   */
  resolvedIp?: string;
}

/**
 * Valide le schéma, le nom d'hôte et les adresses IP résolues d'une URL
 * avant toute tentative réelle de récupération. N'effectue aucune requête
 * HTTP — à appeler avant chaque tentative (y compris après une redirection).
 * Le `resolvedIp` retourné doit être réutilisé tel quel pour la connexion :
 * voir `safeFetchUrl`.
 */
export async function checkUrlSafety(rawUrl: string): Promise<UrlSafetyCheck> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { safe: false, reason: "URL invalide." };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { safe: false, reason: "Seuls les liens http/https sont acceptés." };
  }

  const hostname = stripBrackets(parsed.hostname.toLowerCase());
  if (BLOCKED_HOSTNAMES.has(hostname)) {
    return { safe: false, reason: "Cette adresse n'est pas autorisée." };
  }

  // Un hôte littéralement une IP : valider directement, sans résolution DNS.
  if (isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) return { safe: false, reason: "Cette adresse n'est pas autorisée." };
    return { safe: true, resolvedIp: hostname };
  }

  let addresses: string[];
  try {
    const results = await dns.lookup(hostname, { all: true, verbatim: true });
    addresses = results.map((r) => r.address);
  } catch {
    return { safe: false, reason: "Nom d'hôte introuvable." };
  }
  if (addresses.length === 0) return { safe: false, reason: "Nom d'hôte introuvable." };
  if (addresses.some(isPrivateOrReservedIp)) {
    return { safe: false, reason: "Cette adresse pointe vers un réseau interne, non autorisée." };
  }
  return { safe: true, resolvedIp: addresses[0] };
}

const MAX_REDIRECTS = 5;
const MAX_RESPONSE_BYTES = 20 * 1024 * 1024; // 20 Mo, aligné sur le dépôt de fichiers (lib/blob-storage.ts)
const FETCH_TIMEOUT_MS = 15_000;

export interface SafeFetchResult {
  ok: true;
  contentType: string | null;
  bytes: Uint8Array;
  finalUrl: string;
}
export interface SafeFetchError {
  ok: false;
  reason: string;
}

function headerValue(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

class ResponseTooLargeError extends Error {}

/**
 * Effectue la requête HTTP(S) réelle en se connectant directement à l'IP
 * déjà validée par `checkUrlSafety` (`pinnedIp`), jamais au nom d'hôte —
 * c'est ce qui ferme la fenêtre de DNS rebinding : `fetch(url)` laisserait
 * le moteur HTTP résoudre le nom une seconde fois, après la vérification,
 * et un DNS contrôlé par l'attaquant (TTL nul) peut répondre différemment
 * la seconde fois. Le nom d'hôte d'origine est conservé dans l'en-tête
 * `Host` et, en HTTPS, comme `servername` (SNI) : le certificat présenté
 * est donc toujours vérifié contre le vrai nom, jamais contre l'IP.
 */
function requestPinned(
  url: URL,
  pinnedIp: string,
  isLiteralIp: boolean,
  signal: AbortSignal
): Promise<{ statusCode: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const isHttps = url.protocol === "https:";
    const transport = isHttps ? https : http;
    const options: https.RequestOptions = {
      hostname: pinnedIp,
      port: url.port ? Number(url.port) : isHttps ? 443 : 80,
      path: `${url.pathname}${url.search}`,
      method: "GET",
      headers: { Host: url.host },
      signal,
      ...(isHttps && !isLiteralIp ? { servername: url.hostname } : {}),
    };

    const req = transport.request(options, (res) => {
      const chunks: Buffer[] = [];
      let total = 0;
      res.on("data", (chunk: Buffer) => {
        total += chunk.length;
        if (total > MAX_RESPONSE_BYTES) {
          req.destroy();
          reject(new ResponseTooLargeError());
          return;
        }
        chunks.push(chunk);
      });
      res.on("end", () => {
        resolve({ statusCode: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) });
      });
      res.on("error", reject);
    });
    req.on("error", reject);
    req.end();
  });
}

/**
 * Récupère une URL fournie par l'utilisateur en revalidant la sécurité à
 * chaque redirection, et en épinglant chaque connexion réelle sur l'IP
 * déjà validée (voir `requestPinned`) pour empêcher tout contournement par
 * DNS rebinding entre la vérification et la connexion.
 */
export async function safeFetchUrl(rawUrl: string): Promise<SafeFetchResult | SafeFetchError> {
  let currentUrl = rawUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const check = await checkUrlSafety(currentUrl);
    if (!check.safe || !check.resolvedIp) return { ok: false, reason: check.reason ?? "URL non autorisée." };

    const parsedUrl = new URL(currentUrl);
    const isLiteralIp = isIP(stripBrackets(parsedUrl.hostname)) !== 0;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    let res: { statusCode: number; headers: http.IncomingHttpHeaders; body: Buffer };
    try {
      res = await requestPinned(parsedUrl, check.resolvedIp, isLiteralIp, controller.signal);
    } catch (error) {
      clearTimeout(timeout);
      if (error instanceof ResponseTooLargeError) {
        return { ok: false, reason: "Contenu trop volumineux (20 Mo maximum)." };
      }
      return { ok: false, reason: "Échec de la récupération du lien." };
    }
    clearTimeout(timeout);

    if (res.statusCode >= 300 && res.statusCode < 400) {
      const location = headerValue(res.headers.location);
      if (!location) return { ok: false, reason: "Redirection sans destination." };
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }

    if (res.statusCode < 200 || res.statusCode >= 300) {
      return { ok: false, reason: `Le lien a répondu avec le statut ${res.statusCode}.` };
    }

    return { ok: true, contentType: headerValue(res.headers["content-type"]), bytes: new Uint8Array(res.body), finalUrl: currentUrl };
  }
  return { ok: false, reason: "Trop de redirections." };
}
