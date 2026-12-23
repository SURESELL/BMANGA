import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { ChevronRight, ClipboardList } from "lucide-react";
import { formatDate } from "@/lib/utils";

const STATUS_STYLES: Record<string, { label: string; bg: string; color: string }> = {
  DRAFT:    { label: "Brouillon", bg: "bg-gray-100",   color: "text-gray-600" },
  APPROVED: { label: "Approuvé",  bg: "bg-blue-100",   color: "text-blue-700" },
  ACTIVE:   { label: "Actif",     bg: "bg-green-100",  color: "text-green-700" },
  CLOSED:   { label: "Clôturé",   color: "text-gray-500", bg: "bg-gray-100" },
};

export default async function AuditProgramDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  // Prisma ignore un filtre `undefined` : sans ce garde-fou, un compte sans
  // organisation (consultant, super admin) atteindrait toutes les organisations.
  if (!orgId) notFound();
  const { id } = await params;

  const program = await db.auditProgram.findFirst({
    where: { id, organizationId: orgId },
    include: { audits: { orderBy: { scheduledAt: "asc" } } },
  });

  if (!program) notFound();

  const style = STATUS_STYLES[program.status] ?? STATUS_STYLES.DRAFT;

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <div className="flex items-center gap-2 text-sm text-gray-500 mb-2">
          <Link href="/audit-programs" className="hover:underline">Programmes d&apos;audit</Link>
          <ChevronRight className="w-3.5 h-3.5" />
          <span className="text-gray-700 font-medium">{program.title}</span>
        </div>
        <h1 className="text-xl font-bold text-gray-900">{program.title}</h1>
        <div className="flex items-center gap-3 mt-2 flex-wrap">
          <span className={`inline-flex items-center text-xs px-2 py-0.5 rounded-full font-medium ${style.bg} ${style.color}`}>
            {style.label}
          </span>
          <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">{program.year}</span>
        </div>
      </div>

      {program.scope && (
        <div className="bg-white border border-gray-200 rounded-xl p-5">
          <p className="text-sm font-semibold text-gray-700 mb-2">Périmètre</p>
          <p className="text-sm text-gray-600">{program.scope}</p>
        </div>
      )}

      {program.riskCriteria && (
        <div className="bg-white border border-gray-200 rounded-xl p-5">
          <p className="text-sm font-semibold text-gray-700 mb-2">Critère de risque</p>
          <p className="text-sm text-gray-600 whitespace-pre-wrap">{program.riskCriteria}</p>
        </div>
      )}

      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
          <h2 className="font-semibold text-gray-900">Audits rattachés ({program.audits.length})</h2>
        </div>
        {program.audits.length === 0 ? (
          <div className="p-8 text-center">
            <ClipboardList className="w-8 h-8 text-gray-300 mx-auto mb-2" />
            <p className="text-gray-400 text-sm">Aucun audit rattaché à ce programme pour l&apos;instant</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {program.audits.map((a) => (
              <Link
                key={a.id}
                href={`/audits/${a.id}`}
                className="flex items-center justify-between px-5 py-3 hover:bg-gray-50 transition-colors"
              >
                <div>
                  <p className="text-sm font-medium text-gray-900">{a.title}</p>
                  {a.scheduledAt && <p className="text-xs text-gray-400 mt-0.5">Planifié : {formatDate(a.scheduledAt)}</p>}
                </div>
                <span className="text-xs text-gray-500">{a.status}</span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
