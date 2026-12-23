import { redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { canAccess } from "@/lib/rbac";
import {
  MEASURE_REVIEW_STATUSES,
  MEASURE_STATUS_LABELS,
  effectiveRiskLevel,
  isUrgentMeasure,
  measureProgress,
  riskLevelRank,
  sortByUrgency,
} from "@/lib/risk-measures";
import { measureInclude, serializeMeasure } from "@/lib/risk-measures-service";
import { MeasureProgressBars } from "@/components/risk-measures/MeasureProgressBars";
import { MeasuresReview } from "@/components/risk-measures/MeasuresReview";
import type { MeasureDTO } from "@/components/risk-measures/shared";
import { RISK_LEVELS, type RiskLevel, type UserRole } from "@/types";

export const metadata = { title: "Revue des mesures de prévention" };

interface Filters {
  status?: string;
  level?: string;
  urgent?: string;
  signal?: string;
}

const LEVELS: RiskLevel[] = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "NEGLIGIBLE"];

export default async function MeasuresReviewPage({ searchParams }: { searchParams: Promise<Filters> }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const { organizationId: orgId, role } = session.user as { organizationId?: string; role?: UserRole };
  if (!orgId || !role) redirect("/login");
  if (!canAccess(role, "risks", "view")) redirect("/dashboard");

  const filters = await searchParams;
  const canUpdate = canAccess(role, "risks", "update");

  const [measures, risksWithoutMeasure, users] = await Promise.all([
    db.riskMeasure.findMany({
      where: { organizationId: orgId },
      include: measureInclude,
      orderBy: [{ createdAt: "asc" }, { position: "asc" }],
    }),
    db.risk.findMany({
      where: { organizationId: orgId, measures: { none: {} } },
      select: { id: true, hazardDescription: true, riskLevel: true, grossRisk: true },
    }),
    canUpdate
      ? db.user.findMany({
          where: { organizationId: orgId, isActive: true, deletedAt: null },
          select: { id: true, name: true },
          orderBy: { name: "asc" },
        })
      : [],
  ]);

  const visible = sortByUrgency(measures)
    .filter((m) => !filters.status || m.reviewStatus === filters.status)
    .filter((m) => !filters.level || effectiveRiskLevel(m.risk) === filters.level)
    .filter((m) => filters.urgent !== "1" || isUrgentMeasure(m))
    .map(serializeMeasure)
    .filter((m) => filters.signal !== "unassigned" || m.missingAssignment)
    .filter((m) => filters.signal !== "na_due" || m.naReviewDue);

  // Dossier incomplet : un risque élevé sans aucune mesure ne doit pas
  // disparaître de la vue faute de ligne à afficher.
  const uncovered = risksWithoutMeasure
    .filter((r) => riskLevelRank(effectiveRiskLevel(r)) >= riskLevelRank("HIGH"))
    .sort((a, b) => riskLevelRank(effectiveRiskLevel(b)) - riskLevelRank(effectiveRiskLevel(a)));

  function href(patch: Filters) {
    const entries = Object.entries({ ...filters, ...patch }).filter((e): e is [string, string] => typeof e[1] === "string");
    const query = new URLSearchParams(entries).toString();
    return query ? `/risks/measures?${query}` : "/risks/measures";
  }

  return (
    <div className="space-y-6 p-6">
      <div>
        <Link href="/risks" className="text-sm text-[#145B8C] hover:underline">
          ← Retour aux risques
        </Link>
        <h1 className="mt-1 text-2xl font-bold text-[#0B1F33]">Revue des mesures de prévention</h1>
        <p className="mt-1 text-sm text-gray-500">Les urgences sont affichées en premier, même si le dossier est incomplet.</p>
      </div>

      <MeasureProgressBars progress={measureProgress(measures)} />

      {uncovered.length > 0 && (
        <section aria-label="Risques sans mesure" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <h2 className="font-semibold">{uncovered.length} risque(s) élevé(s) ou critique(s) sans aucune mesure</h2>
          <ul className="mt-2 space-y-1">
            {uncovered.map((r) => (
              <li key={r.id}>
                <Link href={`/risks/${r.id}`} className="font-medium underline">
                  {r.hazardDescription}
                </Link>{" "}
                ({RISK_LEVELS[effectiveRiskLevel(r)].label})
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="space-y-2">
        <FilterRow label="État">
          <FilterLink href={href({ status: undefined })} active={!filters.status} label="Tous les états" />
          {MEASURE_REVIEW_STATUSES.map((s) => (
            <FilterLink key={s} href={href({ status: s })} active={filters.status === s} label={MEASURE_STATUS_LABELS[s]} />
          ))}
        </FilterRow>
        <FilterRow label="Niveau">
          <FilterLink href={href({ level: undefined })} active={!filters.level} label="Tous les niveaux" />
          {LEVELS.map((l) => (
            <FilterLink key={l} href={href({ level: l })} active={filters.level === l} label={RISK_LEVELS[l].label} />
          ))}
        </FilterRow>
        <FilterRow label="Signalements">
          <FilterLink
            href={href({ urgent: filters.urgent === "1" ? undefined : "1" })}
            active={filters.urgent === "1"}
            label="Urgences"
          />
          <FilterLink
            href={href({ signal: filters.signal === "unassigned" ? undefined : "unassigned" })}
            active={filters.signal === "unassigned"}
            label="Affectation manquante"
          />
          <FilterLink
            href={href({ signal: filters.signal === "na_due" ? undefined : "na_due" })}
            active={filters.signal === "na_due"}
            label="Réexamen à faire"
          />
        </FilterRow>
      </div>

      <MeasuresReview
        measures={JSON.parse(JSON.stringify(visible)) as MeasureDTO[]}
        users={users}
        canUpdate={canUpdate}
      />
    </div>
  );
}

function FilterRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="mr-1 text-sm text-gray-500">{label} :</span>
      {children}
    </div>
  );
}

function FilterLink({ href, active, label }: { href: string; active: boolean; label: string }) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
        active ? "bg-[#145B8C] text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
      }`}
    >
      {label}
    </Link>
  );
}
