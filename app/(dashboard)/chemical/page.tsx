import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { Beaker, PlusCircle, AlertTriangle } from "lucide-react";
import { canAccess } from "@/lib/rbac";
import { parsePage, paginationArgs, totalPages as computeTotalPages } from "@/lib/pagination";
import { Pagination } from "@/components/ui/pagination";
import { PREUVIA_DISCLAIMER } from "@/types";
import type { UserRole } from "@/types";
import Link from "next/link";

export const metadata = { title: "Produits chimiques" };

const STATUS_LABELS: Record<string, { label: string; bg: string; color: string }> = {
  ACTIVE: { label: "En usage", bg: "bg-green-100", color: "text-green-700" },
  SUBSTITUTED: { label: "Substitué", bg: "bg-blue-100", color: "text-blue-700" },
  WITHDRAWN: { label: "Retiré", bg: "bg-gray-100", color: "text-gray-500" },
};

export default async function ChemicalPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  const role = (session.user as { role?: UserRole })?.role;
  const page = parsePage((await searchParams).page);
  const where = { organizationId: orgId ?? "__none__" };

  const [products, totalCount, activeCount, withoutCurrentFds] = orgId
    ? await Promise.all([
        db.chemicalProduct.findMany({
          where,
          include: {
            site: { select: { name: true } },
            _count: { select: { safetyDataSheets: true, exposureAssessments: true, substitutionReviews: true } },
          },
          orderBy: [{ status: "asc" }, { createdAt: "desc" }],
          ...paginationArgs(page),
        }),
        db.chemicalProduct.count({ where }),
        db.chemicalProduct.count({ where: { ...where, status: "ACTIVE" } }),
        db.chemicalProduct.count({ where: { ...where, status: "ACTIVE", safetyDataSheets: { none: {} } } }),
      ])
    : [[], 0, 0, 0];
  const pageCount = computeTotalPages(totalCount);
  const canCreate = role ? canAccess(role, "chemical", "create") : false;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Produits chimiques</h1>
          <p className="text-sm text-gray-500 mt-1">
            Inventaire, fiches de données de sécurité (FDS), évaluations d&apos;exposition et recherche de substitution
          </p>
        </div>
        {canCreate && (
          <Link
            href="/chemical/new"
            className="flex items-center gap-2 bg-[#145B8C] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-[#0B1F33] transition-colors"
          >
            <PlusCircle className="w-4 h-4" /> Ajouter un produit
          </Link>
        )}
      </div>

      <div className="bg-amber-50 border border-amber-300 rounded-xl p-4">
        <div className="flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
          <p className="text-sm text-amber-800">{PREUVIA_DISCLAIMER}</p>
        </div>
      </div>

      {withoutCurrentFds > 0 && (
        <div className="bg-orange-50 border border-orange-200 rounded-xl p-4">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-orange-600 mt-0.5 shrink-0" />
            <p className="text-sm text-orange-800">
              <span className="font-medium">{withoutCurrentFds} produit{withoutCurrentFds > 1 ? "s" : ""} en usage sans FDS déposée.</span>{" "}
              Déposez la fiche de données de sécurité correspondante.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        <Stat label="Produits enregistrés" value={totalCount} color="blue" />
        <Stat label="En usage" value={activeCount} color="blue" />
        <Stat label="Sans FDS à jour" value={withoutCurrentFds} color="red" />
      </div>

      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900">Inventaire des produits chimiques</h2>
          <span className="text-xs text-gray-500">{totalCount} produit{totalCount > 1 ? "s" : ""}</span>
        </div>
        {products.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <Beaker className="w-8 h-8 text-gray-300 mx-auto mb-2" />
            <p className="text-gray-400 text-sm">Aucun produit chimique enregistré</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Produit</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600 hidden md:table-cell">N° CAS</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600 hidden md:table-cell">Site</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">FDS</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {products.map((product) => {
                const status = STATUS_LABELS[product.status] ?? STATUS_LABELS.ACTIVE;
                const noFds = product.status === "ACTIVE" && product._count.safetyDataSheets === 0;
                return (
                  <tr key={product.id} className="hover:bg-gray-50 transition-colors cursor-pointer">
                    <td className="px-4 py-3">
                      <Link href={`/chemical/${product.id}`} className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-lg bg-cyan-100 flex items-center justify-center shrink-0">
                          <Beaker className="w-3.5 h-3.5 text-cyan-600" />
                        </div>
                        <div>
                          <p className="font-medium text-gray-900">{product.name}</p>
                          {product.supplier && <p className="text-xs text-gray-400">{product.supplier}</p>}
                        </div>
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-gray-600 hidden md:table-cell">{product.casNumber ?? "—"}</td>
                    <td className="px-4 py-3 text-gray-500 text-xs hidden md:table-cell">{product.site?.name ?? "—"}</td>
                    <td className="px-4 py-3">
                      {noFds ? (
                        <span className="text-xs text-red-600 font-medium">Manquante</span>
                      ) : (
                        <span className="text-xs text-gray-600">{product._count.safetyDataSheets} version{product._count.safetyDataSheets > 1 ? "s" : ""}</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${status.bg} ${status.color}`}>
                        {status.label}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            </table>
          </div>
        )}
        <Pagination currentPage={page} totalPages={pageCount} basePath="/chemical" />
      </div>
    </div>
  );
}

function Stat({ label, value, color }: { label: string; value: number; color: "blue" | "red" }) {
  const colors = { blue: "text-[#145B8C]", red: "text-red-600" };
  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4 text-center">
      <p className={`text-2xl font-bold ${colors[color]}`}>{value}</p>
      <p className="text-xs text-gray-500 mt-0.5">{label}</p>
    </div>
  );
}
