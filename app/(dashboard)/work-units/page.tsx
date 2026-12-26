import { redirect } from "next/navigation";
import Link from "next/link";
import { db } from "@/lib/db";
import { auth } from "@/lib/auth";
import { parsePage, paginationArgs, totalPages as computeTotalPages } from "@/lib/pagination";
import { Pagination } from "@/components/ui/pagination";

export default async function WorkUnitsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) redirect("/login");

  const page = parsePage((await searchParams).page);
  const where = { organizationId: orgId, deletedAt: null };

  const [workUnits, totalCount] = await Promise.all([
    db.workUnit.findMany({
      where,
      orderBy: { name: "asc" },
      include: {
        site: { select: { name: true } },
        _count: { select: { risks: true } },
      },
      ...paginationArgs(page),
    }),
    db.workUnit.count({ where }),
  ]);
  const pageCount = computeTotalPages(totalCount);

  return (
    <div className="max-w-6xl mx-auto py-10 px-4">
      <div className="mb-8 flex items-center justify-between">
        <div>
          <Link href="/sites" className="text-sm text-[#145B8C] hover:underline">← Retour aux sites</Link>
          <h1 className="text-3xl font-bold text-[#145B8C] mt-1">Unités de travail</h1>
          <p className="text-gray-500 text-sm mt-1">
            {totalCount} unité{totalCount !== 1 ? "s" : ""} enregistrée{totalCount !== 1 ? "s" : ""}
          </p>
        </div>
        <Link
          href="/work-units/new"
          className="inline-flex items-center gap-1 rounded-lg bg-[#145B8C] text-white px-5 py-2.5 text-sm font-semibold hover:bg-[#162d4a] transition"
        >
          + Ajouter une unité de travail
        </Link>
      </div>

      {workUnits.length === 0 ? (
        <div className="bg-white rounded-xl shadow border border-gray-200 px-6 py-16 text-center">
          <p className="text-gray-400 text-sm">Aucune unité de travail enregistrée.</p>
          <Link
            href="/work-units/new"
            className="mt-4 inline-flex items-center gap-1 rounded-lg bg-[#145B8C] text-white px-5 py-2 text-sm font-semibold hover:bg-[#162d4a] transition"
          >
            Créer la première unité de travail
          </Link>
        </div>
      ) : (
        <div className="bg-white rounded-xl shadow border border-gray-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="px-6 py-3 text-left font-semibold text-gray-600">Nom</th>
                <th className="px-6 py-3 text-left font-semibold text-gray-600">Site</th>
                <th className="px-6 py-3 text-center font-semibold text-gray-600">Effectif</th>
                <th className="px-6 py-3 text-center font-semibold text-gray-600">Risques</th>
                <th className="px-6 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {workUnits.map((wu) => (
                <tr key={wu.id} className="hover:bg-gray-50 transition">
                  <td className="px-6 py-4 font-medium text-[#145B8C]">{wu.name}</td>
                  <td className="px-6 py-4 text-gray-600">
                    {wu.site?.name ?? <span className="text-gray-400">—</span>}
                  </td>
                  <td className="px-6 py-4 text-center font-medium text-gray-700">
                    {wu.employeeCount ?? <span className="text-gray-400">—</span>}
                  </td>
                  <td className="px-6 py-4 text-center font-medium text-gray-700">
                    {wu._count.risks}
                  </td>
                  <td className="px-6 py-4 text-right">
                    <Link
                      href={`/work-units/${wu.id}`}
                      className="text-xs text-[#145B8C] font-semibold hover:underline"
                    >
                      Détail →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
            </table>
          </div>
          <Pagination currentPage={page} totalPages={pageCount} basePath="/work-units" />
        </div>
      )}
    </div>
  );
}
