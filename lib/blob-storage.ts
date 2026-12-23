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

export function extensionForMimeType(mimeType: string): string {
  return { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }[mimeType] ?? "bin";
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
