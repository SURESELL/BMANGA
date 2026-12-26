import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { Database, PlusCircle, AlertTriangle, FileWarning } from "lucide-react";
import { canAccess } from "@/lib/rbac";
import { isDataParcoursEnabled } from "@/lib/data-knowledge";
import { parsePage, paginationArgs, totalPages as computeTotalPages } from "@/lib/pagination";
import { Pagination } from "@/components/ui/pagination";
import type { UserRole } from "@/types";
import Link from "next/link";

export const metadata = { title: "Sources de données" };

const ORIGIN_LABELS: Record<string, string> = {
  INTERNAL: "Interne",
  EXTERNAL: "Externe",
  WEB: "Web",
};

export default async function DataSourcesPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  if (!isDataParcoursEnabled()) {
    return (
      <div className="max-w-2xl mx-auto bg-amber-50 border border-amber-300 rounded-xl p-6 text-center">
        <FileWarning className="w-8 h-8 text-amber-600 mx-auto mb-2" />
        <h1 className="text-lg font-semibold text-amber-900">Parcours DATA non activé</h1>
        <p className="text-sm text-amber-800 mt-1">
          Le dépôt et la qualification de sources ne sont pas encore activés sur cette organisation.
        </p>
      </div>
    );
  }

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  const role = (session.user as { role?: UserRole })?.role;
  const page = parsePage((await searchParams).page);
  const where = { organizationId: orgId ?? "__none__" };

  const [sources, totalCount, quarantined] = orgId
    ? await Promise.all([
        db.dataSource.findMany({
          where,
          include: { _count: { select: { extracts: true } } },
          orderBy: { createdAt: "desc" },
          ...paginationArgs(page),
        }),
        db.dataSource.count({ where }),
        db.dataSource.count({ where: { ...where, quarantineStatus: "PENDING", deletedAt: null } }),
      ])
    : [[], 0, 0];
  const pageCount = computeTotalPages(totalCount);

  const canCreate = role ? canAccess(role, "data", "create") : false;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Sources de données</h1>
          <p className="text-sm text-gray-500 mt-1">
            Dépôt qualifié, extraits et propositions — aucune collecte externe réelle (P0)
          </p>
        </div>
        {canCreate && (
          <Link
            href="/data-sources/new"
            className="flex items-center gap-2 bg-[#145B8C] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-[#0B1F33] transition-colors"
          >
            <PlusCircle className="w-4 h-4" /> Déposer une source
          </Link>
        )}
      </div>

      <div className="bg-amber-50 border border-amber-300 rounded-xl p-4">
        <div className="flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
          <p className="text-sm text-amber-800">
            Lot P0 : dépôt manuel qualifié uniquement. Aucun fournisseur externe n&apos;est contacté. Une proposition
            n&apos;a aucun effet tant qu&apos;elle n&apos;a pas été validée par un administrateur.
          </p>
        </div>
      </div>

      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900">Sources déposées</h2>
          <span className="text-xs text-gray-500">
            {totalCount} source{totalCount > 1 ? "s" : ""}
            {quarantined > 0 ? ` · ${quarantined} en quarantaine` : ""}
          </span>
        </div>
        {sources.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <Database className="w-8 h-8 text-gray-300 mx-auto mb-2" />
            <p className="text-gray-400 text-sm">Aucune source déposée</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Référence</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600 hidden md:table-cell">Origine</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Extraits</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {sources.map((source) => (
                <tr key={source.id} className="hover:bg-gray-50 transition-colors cursor-pointer">
                  <td className="px-4 py-3">
                    <Link href={`/data-sources/${source.id}`} className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-lg bg-sky-100 flex items-center justify-center shrink-0">
                        <Database className="w-3.5 h-3.5 text-sky-600" />
                      </div>
                      <span className="font-medium text-gray-900">{source.reference}</span>
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-gray-600 hidden md:table-cell">{ORIGIN_LABELS[source.origin] ?? source.origin}</td>
                  <td className="px-4 py-3 text-gray-600">{source._count.extracts}</td>
                  <td className="px-4 py-3">
                    {source.deletedAt ? (
                      <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-gray-100 text-gray-500">Invalidée</span>
                    ) : source.quarantineStatus === "PENDING" ? (
                      <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-amber-100 text-amber-700">Quarantaine</span>
                    ) : source.quarantineStatus === "REJECTED" ? (
                      <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-red-100 text-red-700">Rejetée</span>
                    ) : (
                      <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-green-100 text-green-700">Levée</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            </table>
          </div>
        )}
        <Pagination currentPage={page} totalPages={pageCount} basePath="/data-sources" />
      </div>
    </div>
  );
}
