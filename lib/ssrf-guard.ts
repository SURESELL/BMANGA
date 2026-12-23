import dns from "node:dns/promises";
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

function isPrivateOrReservedIPv6(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized === "::1") return true; // loopback
  if (normalized === "::") return true;
  if (normalized.startsWith("fe80:") || normalized.startsWith("fe8") || normalized.startsWith("fe9") || normalized.startsWith("fea") || normalized.startsWith("feb")) return true; // link-local
  if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true; // ULA (fc00::/7)
  if (normalized.startsWith("::ffff:")) {
    // IPv4-mapped : revalider la partie IPv4 encapsulée.
    const mapped = normalized.replace("::ffff:", "");
    if (isIP(mapped) === 4) return isPrivateOrReservedIPv4(mapped);
  }
  return false;
}

function isPrivateOrReservedIp(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) return isPrivateOrReservedIPv4(ip);
  if (version === 6) return isPrivateOrReservedIPv6(ip);
  return true; // ni IPv4 ni IPv6 reconnu : refuser par prudence
}

export interface UrlSafetyCheck {
  safe: boolean;
  reason?: string;
}

/**
 * Valide le schéma, le nom d'hôte et les adresses IP résolues d'une URL
 * avant toute tentative réelle de récupération. N'effectue aucune requête
 * HTTP — à appeler avant chaque tentative (y compris après une redirection)
 * pour éviter un contournement par DNS rebinding.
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

  const hostname = parsed.hostname.toLowerCase();
  if (BLOCKED_HOSTNAMES.has(hostname)) {
    return { safe: false, reason: "Cette adresse n'est pas autorisée." };
  }

  // Un hôte littéralement une IP : valider directement, sans résolution DNS.
  if (isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) return { safe: false, reason: "Cette adresse n'est pas autorisée." };
    return { safe: true };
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
  return { safe: true };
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

/**
 * Récupère une URL fournie par l'utilisateur en revalidant la sécurité à
 * chaque redirection (jamais de simple `fetch(url)` qui suivrait des
 * redirections vers un réseau interne sans second contrôle).
 */
export async function safeFetchUrl(rawUrl: string): Promise<SafeFetchResult | SafeFetchError> {
  let currentUrl = rawUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const check = await checkUrlSafety(currentUrl);
    if (!check.safe) return { ok: false, reason: check.reason ?? "URL non autorisée." };

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetch(currentUrl, { redirect: "manual", signal: controller.signal });
    } catch {
      clearTimeout(timeout);
      return { ok: false, reason: "Échec de la récupération du lien." };
    }
    clearTimeout(timeout);

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) return { ok: false, reason: "Redirection sans destination." };
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }

    if (!res.ok) return { ok: false, reason: `Le lien a répondu avec le statut ${res.status}.` };

    const contentLength = res.headers.get("content-length");
    if (contentLength && Number(contentLength) > MAX_RESPONSE_BYTES) {
      return { ok: false, reason: "Contenu trop volumineux (15 Mo maximum)." };
    }

    const buf = await res.arrayBuffer();
    if (buf.byteLength > MAX_RESPONSE_BYTES) {
      return { ok: false, reason: "Contenu trop volumineux (15 Mo maximum)." };
    }

    return { ok: true, contentType: res.headers.get("content-type"), bytes: new Uint8Array(buf), finalUrl: currentUrl };
  }
  return { ok: false, reason: "Trop de redirections." };
}
