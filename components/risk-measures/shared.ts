import type { ActionStatus, RiskLevel } from "@/types";
import type { DueDateType, MeasureReviewStatusLike } from "@/lib/risk-measures";

export interface UserOption {
  id: string;
  name: string | null;
}

export interface ActionPlanDTO {
  id: string;
  title: string;
  status: ActionStatus;
  priority: number;
  priorityReason: string | null;
  ownerId: string | null;
  owner: UserOption | null;
  dueDate: string | null;
  dueDateType: string;
  budget: number | null;
  resources: string | null;
  successCriteria: string | null;
}

/** Forme JSON de `serializeMeasure` (lib/risk-measures-service.ts). */
export interface MeasureDTO {
  id: string;
  riskId: string;
  description: string;
  reviewStatus: MeasureReviewStatusLike;
  hazardPresent: boolean | null;
  comment: string | null;
  completedAt: string | null;
  completionJustification: string | null;
  completedByUser: UserOption | null;
  verificationRequired: boolean;
  efficacyVerified: boolean;
  efficacyVerifiedAt: string | null;
  efficacyVerifiedByUser: UserOption | null;
  naJustification: string | null;
  naReviewDate: string | null;
  naDecidedAt: string | null;
  naDecidedByUser: UserOption | null;
  actionPlan: ActionPlanDTO | null;
  evidences: { id: string; title: string; fileUrl: string | null }[];
  risk: {
    id: string;
    hazardDescription: string;
    riskLevel: RiskLevel;
    grossRisk: number;
    workUnit: { name: string } | null;
  };
  missingAssignment: boolean;
  naReviewDue: boolean;
}

export const DECISIONS = ["DONE", "TODO", "NOT_APPLICABLE"] as const;
export type Decision = (typeof DECISIONS)[number];

export const PRIORITY_LABELS: Record<number, string> = {
  1: "1 — Critique",
  2: "2 — Haute",
  3: "3 — Moyenne",
  4: "4 — Faible",
  5: "5 — Très faible",
};

export const inputClass =
  "mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-[#145B8C] disabled:bg-gray-100";
export const labelClass = "block text-xs font-medium text-gray-600";
export const primaryButton =
  "rounded-lg bg-[#145B8C] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#0B1F33] disabled:opacity-50";
export const secondaryButton =
  "rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-50";

export function toDateInput(value: string | null): string {
  return value ? value.slice(0, 10) : "";
}

export function toDueDateType(value: string | undefined): DueDateType {
  return value === "MANDATORY" ? "MANDATORY" : "RECOMMENDED";
}

/** Appel JSON : renvoie le corps, ou un message d'erreur affichable. */
export async function callApi<T>(
  url: string,
  method: "POST" | "PATCH" | "DELETE",
  body?: unknown,
): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  try {
    const res = await fetch(url, {
      method,
      ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
    const data = (await res.json().catch(() => null)) as (T & { error?: unknown }) | null;
    if (res.ok && data) return { ok: true, data };
    return { ok: false, error: typeof data?.error === "string" ? data.error : "L'enregistrement a échoué." };
  } catch {
    return { ok: false, error: "Connexion impossible : la modification n'est pas enregistrée." };
  }
}
