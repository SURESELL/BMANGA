import { notFound } from "next/navigation";
import Link from "next/link";
import { db } from "@/lib/db";
import { auth } from "@/lib/auth";
import { formatDate } from "@/lib/utils";
import { RISK_LEVELS, ACTION_STATUS_LABELS, type RiskLevel, type ActionStatus, type UserRole } from "@/types";
import { canAccess } from "@/lib/rbac";
import { measureInclude, serializeMeasure } from "@/lib/risk-measures-service";
import { MeasuresSection } from "@/components/risk-measures/MeasuresSection";
import type { ActionPlanDTO, MeasureDTO } from "@/components/risk-measures/shared";

interface PageProps {
  params: Promise<{ id: string }>;
}

function CotationCard({
  title,
  frequency,
  gravity,
  mastery,
  score,
  level,
}: {
  title: string;
  frequency: number | null;
  gravity: number | null;
  mastery: number | null;
  score: number | null;
  level: string | null;
}) {
  const lvl = level as RiskLevel | null;
  const lvlInfo = lvl ? RISK_LEVELS[lvl] : null;

  return (
    <div className="bg-gray-50 rounded-xl border border-gray-200 p-5 flex-1">
      <h3 className="text-sm font-semibold text-gray-700 mb-4 uppercase tracking-wide">{title}</h3>
      <dl className="space-y-2 text-sm">
        <div className="flex justify-between">
          <dt className="text-gray-500">Fréquence</dt>
          <dd className="font-medium text-gray-800">{frequency ?? "—"} / 5</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-gray-500">Gravité</dt>
          <dd className="font-medium text-gray-800">{gravity ?? "—"} / 5</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-gray-500">Maîtrise</dt>
          <dd className="font-medium text-gray-800">{mastery ?? "—"} / 3</dd>
        </div>
        <div className="flex justify-between border-t border-gray-200 pt-2 mt-2">
          <dt className="font-semibold text-gray-700">Score</dt>
          <dd className="font-bold text-[#145B8C] text-lg">{score ?? "—"}</dd>
        </div>
        <div className="flex justify-between items-center">
          <dt className="font-semibold text-gray-700">Niveau</dt>
          <dd>
            {lvlInfo ? (
              <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${lvlInfo.bg} ${lvlInfo.color}`}>
                {lvlInfo.label}
              </span>
            ) : (
              <span className="text-gray-400 text-xs">—</span>
            )}
          </dd>
        </div>
      </dl>
    </div>
  );
}

export default async function RiskDetailPage({ params }: PageProps) {
  const { id } = await params;
  const session = await auth();
  const { organizationId: orgId, role } = (session?.user ?? {}) as { organizationId?: string; role?: UserRole };

  if (!orgId || !role) notFound();

  const risk = await db.risk.findFirst({
    // Isolation par l'organisation du risque lui-même : l'unité de travail est
    // facultative, un risque sans unité doit rester consultable et révisable.
    where: { id, organizationId: orgId },
    include: {
      workUnit: { include: { site: true } },
      hazard: true,
      actionPlans: {
        include: {
          // `owner` est un User complet : select explicite obligatoire, sinon
          // `include: { owner: true }` renvoie aussi passwordHash et
          // mfaSecret/mfaBackupCodes (en clair) — voir app/api/duerp/[id]/route.ts.
          owner: { select: { id: true, name: true, email: true } },
          evidences: true,
          riskMeasure: { select: { id: true } },
        },
        orderBy: { dueDate: "asc" },
      },
      measures: { include: measureInclude, orderBy: [{ position: "asc" }, { createdAt: "asc" }] },
    },
  });

  if (!risk) notFound();

  const canUpdate = canAccess(role, "risks", "update");
  const users = canUpdate
    ? await db.user.findMany({
        where: { organizationId: orgId, isActive: true, deletedAt: null },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      })
    : [];
  // Actions ouvertes de ce risque, encore rattachables à une mesure "À faire".
  const availablePlans: ActionPlanDTO[] = risk.actionPlans
    .filter((ap) => !ap.riskMeasure && ap.status !== "DONE" && ap.status !== "CANCELED")
    .map((ap) => ({
      id: ap.id,
      title: ap.title,
      status: ap.status,
      priority: ap.priority,
      priorityReason: ap.priorityReason,
      ownerId: ap.ownerId,
      owner: ap.owner ? { id: ap.owner.id, name: ap.owner.name } : null,
      dueDate: ap.dueDate?.toISOString() ?? null,
      dueDateType: ap.dueDateType,
      budget: ap.budget,
      resources: ap.resources,
      successCriteria: ap.successCriteria,
    }));

  const grossScore = risk.grossRisk;
  const grossLevel = risk.riskLevel; // gross level approximated by riskLevel
  const residualScore = risk.residualRisk;
  const residualLevel = risk.riskLevel;

  return (
    <div className="max-w-5xl mx-auto py-10 px-4 space-y-8">
      {/* Header */}
      <div>
        <Link href="/risks" className="text-sm text-[#145B8C] hover:underline">
          ← Retour aux risques
        </Link>
        <h1 className="mt-2 text-3xl font-bold text-[#145B8C] flex items-center gap-3 flex-wrap">
          {risk.hazardDescription ?? "Risque sans description"}
          {risk.origin === "SECTOR_TEMPLATE" && (
            <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-indigo-100 text-indigo-700 border border-indigo-200">
              Suggestion automatique — à adapter à votre situation réelle
            </span>
          )}
        </h1>
        <p className="text-gray-500 text-sm mt-1">
          {risk.workUnit?.name}
          {risk.workUnit?.site && ` — ${risk.workUnit.site.name}`}
        </p>
      </div>

      {/* Risk Info Card */}
      <section className="bg-white rounded-xl shadow border border-gray-200 p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
        <div>
          <h2 className="text-lg font-semibold text-[#145B8C] mb-4">Informations</h2>
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="text-gray-500 mb-0.5">Famille de danger</dt>
              <dd className="font-medium text-gray-800">{risk.hazard?.name ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-gray-500 mb-0.5">Description</dt>
              <dd className="text-gray-800">{risk.hazardDescription}</dd>
            </div>
            <div>
              <dt className="text-gray-500 mb-0.5">Personnes exposées</dt>
              <dd className="text-gray-800">{risk.exposedPersons ?? "—"}</dd>
            </div>
          </dl>
        </div>
        <div>
          <h2 className="text-lg font-semibold text-[#145B8C] mb-4">Mesures existantes (historique)</h2>
          {risk.existingMeasures ? (
            <p className="text-sm text-gray-800 whitespace-pre-wrap">{risk.existingMeasures}</p>
          ) : (
            <p className="text-sm text-gray-400">Aucune mesure renseignée.</p>
          )}
        </div>
      </section>

      {/* Cotation */}
      <section>
        <h2 className="text-lg font-semibold text-[#145B8C] mb-3">Cotation</h2>
        <div className="flex gap-4 flex-col sm:flex-row">
          <CotationCard
            title="Cotation brute"
            frequency={risk.grossFrequency}
            gravity={risk.grossGravity}
            mastery={risk.grossMastery}
            score={grossScore}
            level={grossLevel as string}
          />
          <CotationCard
            title="Cotation résiduelle"
            frequency={risk.residualFrequency}
            gravity={risk.residualGravity}
            mastery={risk.residualMastery}
            score={residualScore}
            level={residualLevel as string}
          />
        </div>
      </section>

      <MeasuresSection
        riskId={risk.id}
        initialMeasures={JSON.parse(JSON.stringify(risk.measures.map(serializeMeasure))) as MeasureDTO[]}
        users={users}
        availablePlans={availablePlans}
        canUpdate={canUpdate}
        canValidate={canAccess(role, "risks", "validate")}
        canDelete={canAccess(role, "risks", "delete")}
      />

      {/* Action Plans */}
      <section className="bg-white rounded-xl shadow border border-gray-200 p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-[#145B8C]">Plans d&apos;action</h2>
          <Link
            href={`/action-plans/new?riskId=${id}`}
            className="inline-flex items-center gap-1 rounded-lg bg-[#145B8C] text-white px-4 py-2 text-sm font-semibold hover:bg-[#162d4a] transition"
          >
            + Ajouter une action
          </Link>
        </div>

        {risk.actionPlans.length === 0 ? (
          <p className="text-sm text-gray-400">Aucun plan d&apos;action pour ce risque.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 text-left">
                  <th className="pb-2 pr-4 font-semibold text-gray-600">Titre</th>
                  <th className="pb-2 pr-4 font-semibold text-gray-600">Statut</th>
                  <th className="pb-2 pr-4 font-semibold text-gray-600">Responsable</th>
                  <th className="pb-2 font-semibold text-gray-600">Échéance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {risk.actionPlans.map((ap) => {
                  const statusInfo = ACTION_STATUS_LABELS[ap.status as ActionStatus];
                  return (
                    <tr key={ap.id} className="hover:bg-gray-50 transition">
                      <td className="py-2.5 pr-4">
                        <Link
                          href={`/action-plans/${ap.id}`}
                          className="font-medium text-[#145B8C] hover:underline"
                        >
                          {ap.title}
                        </Link>
                      </td>
                      <td className="py-2.5 pr-4">
                        {statusInfo ? (
                          <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusInfo.color} bg-opacity-10`}>
                            {statusInfo.label}
                          </span>
                        ) : (
                          <span className="text-gray-400">{ap.status}</span>
                        )}
                      </td>
                      <td className="py-2.5 pr-4 text-gray-700">
                        {ap.owner?.name ?? <span className="text-gray-400">—</span>}
                      </td>
                      <td className="py-2.5 text-gray-700">
                        {ap.dueDate ? formatDate(ap.dueDate) : <span className="text-gray-400">—</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Evidences — aggregated from action plans */}
      {(() => {
        const allEvidences = risk.actionPlans.flatMap((ap) => ap.evidences);
        return (
          <section className="bg-white rounded-xl shadow border border-gray-200 p-6">
            <h2 className="text-lg font-semibold text-[#145B8C] mb-4">Preuves / Documents</h2>
            {allEvidences.length === 0 ? (
              <p className="text-sm text-gray-400">Aucune preuve associée.</p>
            ) : (
              <ul className="space-y-2">
                {allEvidences.map((ev) => (
                  <li key={ev.id} className="flex items-center gap-3 text-sm text-gray-700">
                    <span className="inline-block w-2 h-2 rounded-full bg-[#145B8C] shrink-0" />
                    <span>{ev.title}</span>
                    {ev.fileUrl && (
                      <a
                        href={ev.fileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#145B8C] hover:underline text-xs"
                      >
                        Ouvrir
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })()}
    </div>
  );
}
