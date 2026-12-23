import { measureDisplayLabel } from "@/lib/risk-measures";
import type { MeasureDTO } from "./shared";

function badgeStyle(m: MeasureDTO): string {
  if (m.reviewStatus === "TODO") return "bg-blue-100 text-blue-700";
  if (m.reviewStatus === "NOT_APPLICABLE") return "bg-gray-200 text-gray-700";
  if (m.reviewStatus === "TO_REVIEW") return "bg-yellow-100 text-yellow-800";
  if (m.efficacyVerified) return "bg-green-600 text-white";
  return m.verificationRequired ? "bg-orange-100 text-orange-700" : "bg-green-100 text-green-700";
}

export function MeasureStatusBadges({ measure }: { measure: MeasureDTO }) {
  const base = "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold";
  return (
    <span className="inline-flex flex-wrap gap-1.5">
      <span data-testid="measure-status" className={`${base} ${badgeStyle(measure)}`}>
        {measureDisplayLabel(measure)}
      </span>
      {measure.missingAssignment && (
        <span className={`${base} bg-red-100 text-red-700`}>Affectation manquante</span>
      )}
      {measure.naReviewDue && <span className={`${base} bg-red-100 text-red-700`}>Réexamen à faire</span>}
    </span>
  );
}
