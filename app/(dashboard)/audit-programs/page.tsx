import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import Link from "next/link";
import { ClipboardList, Plus } from "lucide-react";
import { parsePage, paginationArgs, totalPages as computeTotalPages } from "@/lib/pagination";
import { Pagination } from "@/components/ui/pagination";

export const metadata = { title: "Programmes d'audit" };

const STATUS_STYLES: Record<string, { label: string; bg: string; color: string }> = {
  DRAFT:    { label: "Brouillon", bg: "bg-gray-100",   color: "text-gray-600" },
  APPROVED: { label: "Approuvé",  bg: "bg-blue-100",   color: "text-blue-700" },
  ACTIVE:   { label: "Actif",     bg: "bg-green-100",  color: "text-green-700" },
  CLOSED:   { label: "Clôturé",   color: "text-gray-500", bg: "bg-gray-100" },
};

export default async function AuditProgramsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  const page = parsePage((await searchParams).page);
  const where = { organizationId: orgId ?? "__none__" };

  const [programs, totalCount] = orgId
    ? await Promise.all([
        db.auditProgram.findMany({
          where,
          include: { _count: { select: { audits: true } } },
          orderBy: [{ year: "desc" }, { createdAt: "desc" }],
          ...paginationArgs(page),
        }),
        db.auditProgram.count({ where }),
      ])
    : [[], 0];
  const pageCount = computeTotalPages(totalCount);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Programmes d&apos;audit</h1>
          <p className="text-sm text-gray-500 mt-1">
            Planification pluriannuelle fondée sur le risque, distincte du cycle de vie de chaque audit.
          </p>
        </div>
        <Link
          href="/audit-programs/new"
          className="flex items-center gap-2 bg-[#145B8C] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-[#0B1F33] transition-colors"
        >
          <Plus className="w-4 h-4" /> Nouveau programme
        </Link>
      </div>

      {programs.length === 0 ? (
        <div className="bg-white border border-dashed border-gray-300 rounded-xl p-12 text-center">
          <ClipboardList className="w-10 h-10 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500 font-medium">Aucun programme d&apos;audit</p>
          <p className="text-sm text-gray-400 mt-1">Créez un programme pour planifier vos audits par niveau de risque</p>
        </div>
      ) : (
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Programme</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Année</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Statut</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Audits rattachés</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {programs.map((p) => {
                const style = STATUS_STYLES[p.status] ?? STATUS_STYLES.DRAFT;
                return (
                  <tr key={p.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3">
                      <Link href={`/audit-programs/${p.id}`} className="font-medium text-gray-900 hover:text-[#145B8C]">
                        {p.title}
                      </Link>
                      {p.scope && <p className="text-xs text-gray-400 mt-0.5">{p.scope}</p>}
                    </td>
                    <td className="px-4 py-3 text-gray-600">{p.year}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${style.bg} ${style.color}`}>
                        {style.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-gray-500">{p._count.audits}</td>
                  </tr>
                );
              })}
            </tbody>
            </table>
          </div>
          <Pagination currentPage={page} totalPages={pageCount} basePath="/audit-programs" />
        </div>
      )}
    </div>
  );
}
