import Link from "next/link";

type Props = {
  currentPage: number;
  totalPages: number;
  basePath: string;
  /** Nom du searchParam de page (par défaut "page") — utile quand plusieurs listes indépendantes se paginent sur la même page. */
  pageParam?: string;
  /** Filtres/autres paginations déjà présents dans l'URL, reportés tels quels sur chaque lien. */
  searchParams?: Record<string, string | undefined>;
};

function buildHref(
  basePath: string,
  page: number,
  pageParam: string,
  searchParams?: Record<string, string | undefined>
) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams ?? {})) {
    if (value) params.set(key, value);
  }
  if (page > 1) params.set(pageParam, String(page));
  const qs = params.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

export function Pagination({ currentPage, totalPages, basePath, pageParam = "page", searchParams }: Props) {
  if (totalPages <= 1) return null;

  return (
    <nav
      aria-label="Pagination"
      className="flex items-center justify-between border-t border-gray-100 px-6 py-3 text-sm"
    >
      {currentPage > 1 ? (
        <Link
          href={buildHref(basePath, currentPage - 1, pageParam, searchParams)}
          className="text-[#145B8C] hover:text-[#0B1F33] font-medium"
        >
          ← Précédent
        </Link>
      ) : (
        <span className="text-gray-300">← Précédent</span>
      )}
      <span className="text-gray-500">
        Page {currentPage} sur {totalPages}
      </span>
      {currentPage < totalPages ? (
        <Link
          href={buildHref(basePath, currentPage + 1, pageParam, searchParams)}
          className="text-[#145B8C] hover:text-[#0B1F33] font-medium"
        >
          Suivant →
        </Link>
      ) : (
        <span className="text-gray-300">Suivant →</span>
      )}
    </nav>
  );
}
