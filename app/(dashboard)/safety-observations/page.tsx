import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Eye, Plus } from "lucide-react";
import { canAccess } from "@/lib/rbac";
import { parsePage, paginationArgs, totalPages as computeTotalPages } from "@/lib/pagination";
import { Pagination } from "@/components/ui/pagination";
import type { UserRole } from "@/types";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Remontées terrain" };

const STATUS_STYLES: Record<string, { label: string; bg: string; color: string }> = {
  OPEN:      { label: "Ouverte",   bg: "bg-blue-100",   color: "text-blue-700" },
  REVIEWED:  { label: "Revue",     bg: "bg-amber-100",  color: "text-amber-700" },
  ESCALATED: { label: "Escaladée", bg: "bg-red-100",    color: "text-red-700" },
  CLOSED:    { label: "Clôturée",  bg: "bg-gray-100",   color: "text-gray-500" },
};

const CATEGORY_LABELS: Record<string, string> = {
  UNSAFE_CONDITION: "Condition dangereuse",
  UNSAFE_BEHAVIOR: "Comportement à risque",
  NEAR_MISS: "Presque-accident",
  SUGGESTION: "Suggestion d'amélioration",
  OTHER: "Autre",
};

export default async function SafetyObservationsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  const role = (session.user as { role?: UserRole })?.role;
  const canCreate = role ? canAccess(role, "safety_observations", "create") : false;
  const page = parsePage((await searchParams).page);
  const where = { organizationId: orgId ?? "__none__" };

  const [observations, totalCount] = orgId
    ? await Promise.all([
        db.safetyObservation.findMany({
          where,
          include: { reportedBy: { select: { name: true, email: true } } },
          orderBy: [{ status: "asc" }, { createdAt: "desc" }],
          ...paginationArgs(page),
        }),
        db.safetyObservation.count({ where }),
      ])
    : [[], 0];
  const pageCount = computeTotalPages(totalCount);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Remontées terrain</h1>
          <p className="text-sm text-gray-500 mt-1">
            Signalements de conditions ou comportements à risque, sans déclaration d&apos;incident formel.
          </p>
        </div>
        {canCreate && (
          <Link
            href="/safety-observations/new"
            className="flex items-center gap-2 bg-[#145B8C] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-[#0B1F33] transition-colors"
          >
            <Plus className="w-4 h-4" /> Signaler
          </Link>
        )}
      </div>

      {observations.length === 0 ? (
        <div className="bg-white border border-dashed border-gray-300 rounded-xl p-12 text-center">
          <Eye className="w-10 h-10 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500 font-medium">Aucune remontée pour le moment</p>
          <p className="text-sm text-gray-400 mt-1">
            Toute personne peut signaler une situation à risque, y compris anonymement.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Description</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Catégorie</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Signalé par</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Statut</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {observations.map((o) => {
                const style = STATUS_STYLES[o.status] ?? STATUS_STYLES.OPEN;
                return (
                  <tr key={o.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3">
                      <Link href={`/safety-observations/${o.id}`} className="font-medium text-gray-900 hover:text-[#145B8C] line-clamp-1">
                        {o.description}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-gray-600">{CATEGORY_LABELS[o.category]}</td>
                    <td className="px-4 py-3 text-gray-500">
                      {o.anonymous ? "Anonyme" : o.reportedBy?.name ?? o.reportedBy?.email ?? "—"}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${style.bg} ${style.color}`}>
                        {style.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-gray-400">{formatDate(o.createdAt)}</td>
                  </tr>
                );
              })}
            </tbody>
            </table>
          </div>
          <Pagination currentPage={page} totalPages={pageCount} basePath="/safety-observations" />
        </div>
      )}
    </div>
  );
}
