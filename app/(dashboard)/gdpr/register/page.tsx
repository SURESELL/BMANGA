import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import Link from "next/link";
import { ShieldCheck, Plus } from "lucide-react";
import { canAccess } from "@/lib/rbac";
import { parsePage, paginationArgs, totalPages as computeTotalPages } from "@/lib/pagination";
import { Pagination } from "@/components/ui/pagination";
import type { UserRole } from "@/types";

export const metadata = { title: "Registre des traitements (RGPD)" };

const STATUS_STYLES: Record<string, { label: string; bg: string; color: string }> = {
  DRAFT:    { label: "Brouillon", bg: "bg-gray-100",  color: "text-gray-600" },
  ACTIVE:   { label: "Publié",    bg: "bg-green-100", color: "text-green-700" },
  ARCHIVED: { label: "Archivé",   bg: "bg-gray-100",  color: "text-gray-500" },
};

const LEGAL_BASIS_LABELS: Record<string, string> = {
  CONSENT: "Consentement",
  CONTRACT: "Exécution d'un contrat",
  LEGAL_OBLIGATION: "Obligation légale",
  VITAL_INTEREST: "Sauvegarde des intérêts vitaux",
  PUBLIC_INTEREST: "Mission d'intérêt public",
  LEGITIMATE_INTEREST: "Intérêt légitime",
};

export default async function GdprRegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  const role = (session.user as { role?: UserRole })?.role;
  const canManage = role ? canAccess(role, "gdpr", "create") : false;

  if (!role || !canAccess(role, "gdpr", "view")) {
    return (
      <div className="max-w-2xl mx-auto bg-white border border-gray-200 rounded-xl p-8 text-center">
        <ShieldCheck className="w-10 h-10 text-gray-300 mx-auto mb-3" />
        <p className="text-gray-500 font-medium">Accès réservé à l&apos;administrateur de l&apos;organisation.</p>
      </div>
    );
  }

  const page = parsePage((await searchParams).page);
  const where = { organizationId: orgId ?? "__none__" };

  const [activities, totalCount] = orgId
    ? await Promise.all([
        db.processingActivity.findMany({
          where,
          orderBy: [{ status: "asc" }, { createdAt: "desc" }],
          ...paginationArgs(page),
        }),
        db.processingActivity.count({ where }),
      ])
    : [[], 0];
  const pageCount = computeTotalPages(totalCount);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Registre des traitements</h1>
          <p className="text-sm text-gray-500 mt-1">
            Registre des activités de traitement de données personnelles (RGPD, article 30).
          </p>
        </div>
        {canManage && (
          <Link
            href="/gdpr/register/new"
            className="flex items-center gap-2 bg-[#145B8C] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-[#0B1F33] transition-colors"
          >
            <Plus className="w-4 h-4" /> Nouveau traitement
          </Link>
        )}
      </div>

      <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-sm text-amber-800">
        Ce registre structure la documentation attendue par l&apos;article 30 du RGPD. Son contenu
        juridique (finalités, bases légales, durées de conservation...) reste de la responsabilité
        de l&apos;organisation ; PREUVIA ne garantit pas la conformité RGPD du contenu saisi.
      </div>

      {activities.length === 0 ? (
        <div className="bg-white border border-dashed border-gray-300 rounded-xl p-12 text-center">
          <ShieldCheck className="w-10 h-10 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500 font-medium">Aucun traitement enregistré</p>
          <p className="text-sm text-gray-400 mt-1">
            Ajoutez chaque activité de traitement de données personnelles de l&apos;organisation.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Traitement</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Base légale</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Statut</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Transfert hors UE</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {activities.map((a) => {
                const style = STATUS_STYLES[a.status] ?? STATUS_STYLES.DRAFT;
                return (
                  <tr key={a.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3">
                      <Link href={`/gdpr/register/${a.id}`} className="font-medium text-gray-900 hover:text-[#145B8C]">
                        {a.name}
                      </Link>
                      {a.purpose && <p className="text-xs text-gray-400 mt-0.5 line-clamp-1">{a.purpose}</p>}
                    </td>
                    <td className="px-4 py-3 text-gray-600">
                      {a.legalBasis ? LEGAL_BASIS_LABELS[a.legalBasis] : <span className="text-gray-400">—</span>}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${style.bg} ${style.color}`}>
                        {style.label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-gray-500">{a.crossBorderTransfer ? "Oui" : "Non"}</td>
                  </tr>
                );
              })}
            </tbody>
            </table>
          </div>
          <Pagination currentPage={page} totalPages={pageCount} basePath="/gdpr/register" />
        </div>
      )}
    </div>
  );
}
