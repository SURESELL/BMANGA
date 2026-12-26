export const DEFAULT_PAGE_SIZE = 25;

/**
 * Lit et borne le numéro de page depuis un searchParam d'URL (texte brut,
 * potentiellement absent/invalide/négatif) — toujours un entier >= 1.
 */
export function parsePage(raw: string | string[] | undefined): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const n = Number.parseInt(value ?? "1", 10);
  return Number.isFinite(n) && n >= 1 ? n : 1;
}

export function paginationArgs(page: number, pageSize: number = DEFAULT_PAGE_SIZE): { skip: number; take: number } {
  return { skip: (page - 1) * pageSize, take: pageSize };
}

export function totalPages(totalCount: number, pageSize: number = DEFAULT_PAGE_SIZE): number {
  return Math.max(1, Math.ceil(totalCount / pageSize));
}
