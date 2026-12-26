const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // garde-fou serveur, au-delà de la compression côté client

export function validateImageUpload(mimeType: string, size: number): { ok: true } | { ok: false; error: string } {
  if (!ALLOWED_IMAGE_TYPES.includes(mimeType as (typeof ALLOWED_IMAGE_TYPES)[number])) {
    return { ok: false, error: "Format d'image non pris en charge (JPEG, PNG ou WebP attendu)." };
  }
  if (size > MAX_IMAGE_BYTES) {
    return { ok: false, error: "Image trop volumineuse (8 Mo maximum)." };
  }
  if (size <= 0) {
    return { ok: false, error: "Fichier vide." };
  }
  return { ok: true };
}

// Documents de source (DEC-10, parcours DATA) : liste volontairement plus
// large que les images seules, mais toujours un allowlist explicite — pas
// "n'importe quel fichier" (risque de stocker un exécutable ou autre
// contenu dangereux). Le .doc binaire historique est accepté au dépôt par
// tolérance mais n'est pas lisible par la lecture IA (seul .docx l'est,
// voir lib/ai-document-reader.ts) ni par aucun outil d'extraction ici.
const ALLOWED_DOCUMENT_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "text/plain",
  "text/markdown",
  "text/csv",
  "text/html",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
] as const;
const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024;

export function validateDocumentUpload(mimeType: string, size: number): { ok: true } | { ok: false; error: string } {
  if (!ALLOWED_DOCUMENT_TYPES.includes(mimeType as (typeof ALLOWED_DOCUMENT_TYPES)[number])) {
    return { ok: false, error: "Format de fichier non pris en charge." };
  }
  if (size > MAX_DOCUMENT_BYTES) {
    return { ok: false, error: "Fichier trop volumineux (20 Mo maximum)." };
  }
  if (size <= 0) {
    return { ok: false, error: "Fichier vide." };
  }
  return { ok: true };
}

const MIME_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "application/pdf": "pdf",
  "text/plain": "txt",
  "text/markdown": "md",
  "text/csv": "csv",
  "text/html": "html",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
};

export function extensionForMimeType(mimeType: string): string {
  return MIME_EXTENSIONS[mimeType] ?? "bin";
}

/**
 * ALLOWED_DOCUMENT_TYPES inclut volontairement text/html (une source peut être
 * l'export HTML d'une page officielle). Le servir en Content-Type: text/html
 * le ferait interpréter comme une page par le navigateur : la CSP (nonce
 * strict-dynamic, voir lib/security-headers.ts) bloque déjà l'exécution de
 * script, mais pas une redirection <meta http-equiv="refresh"> vers un site
 * de phishing sous une URL de l'appli. Seuls les types qu'on affiche
 * volontairement dans le navigateur (image, PDF) sont servis inline ; tout
 * le reste (dont text/html) est forcé en téléchargement.
 */
export function shouldServeInline(mimeType: string): boolean {
  return mimeType.startsWith("image/") || mimeType === "application/pdf";
}

/**
 * Le store "Preuvia_360_medias" est relié au projet via OIDC (pas de
 * BLOB_READ_WRITE_TOKEN statique) : Vercel injecte BLOB_STORE_ID et le jeton
 * OIDC à l'exécution, lus automatiquement par le SDK @vercel/blob.
 */
export function hasBlobCredentials(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
}

/**
 * Dépôt d'une image sur Vercel Blob. Le store "Preuvia_360_medias" est privé
 * (photos de sites/risques, pas destinées à une URL publique devinable) : la
 * lecture passe par downloadImage(), via une route authentifiée de l'appli.
 * Sans jeton ni store configurés (environnement de développement/test), le
 * dépôt est simulé et journalisé au lieu d'échouer — même principe que
 * lib/email.ts pour Resend : jamais d'échec silencieux.
 */
export async function uploadImage(file: Blob, pathname: string): Promise<{ pathname: string; simulated: boolean }> {
  if (!hasBlobCredentials()) {
    console.info(`[blob:simulated] pathname=${pathname}`);
    return { pathname, simulated: true };
  }

  const { put } = await import("@vercel/blob");
  const blob = await put(pathname, file, { access: "private", addRandomSuffix: true });
  return { pathname: blob.pathname, simulated: false };
}

/**
 * Lecture d'une image privée pour la servir via une route authentifiée.
 * Retourne null si aucun identifiant n'est configuré (dépôt simulé en
 * développement/test — rien de réel à lire) ou si le blob est introuvable.
 */
export async function downloadImage(pathname: string): Promise<{ stream: ReadableStream; contentType: string | null } | null> {
  if (!hasBlobCredentials()) return null;

  const { get } = await import("@vercel/blob");
  try {
    const result = await get(pathname, { access: "private" });
    if (!result?.stream) return null;
    return { stream: result.stream, contentType: result.blob.contentType };
  } catch {
    return null;
  }
}

/**
 * Variante en octets (plutôt qu'en flux) pour les cas où le contenu doit
 * être manipulé en mémoire — ex: envoi à l'API Anthropic pour la lecture IA
 * (DEC-10), qui attend un contenu encodé en base64, pas un flux.
 */
export async function downloadImageBytes(pathname: string): Promise<{ bytes: Uint8Array; contentType: string | null } | null> {
  const result = await downloadImage(pathname);
  if (!result) return null;
  const buf = await new Response(result.stream).arrayBuffer();
  return { bytes: new Uint8Array(buf), contentType: result.contentType };
}
