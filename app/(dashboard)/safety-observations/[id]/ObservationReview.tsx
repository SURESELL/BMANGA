"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { formatDate } from "@/lib/utils";

type Status = "OPEN" | "REVIEWED" | "ESCALATED" | "CLOSED";

const STATUS_LABELS: Record<Status, string> = { OPEN: "Ouverte", REVIEWED: "Revue", ESCALATED: "Escaladée", CLOSED: "Clôturée" };
const STATUS_COLORS: Record<Status, string> = {
  OPEN: "bg-blue-100 text-blue-700",
  REVIEWED: "bg-amber-100 text-amber-700",
  ESCALATED: "bg-red-100 text-red-700",
  CLOSED: "bg-gray-100 text-gray-500",
};
const CATEGORY_LABELS: Record<string, string> = {
  UNSAFE_CONDITION: "Condition dangereuse",
  UNSAFE_BEHAVIOR: "Comportement à risque",
  NEAR_MISS: "Presque-accident",
  SUGGESTION: "Suggestion d'amélioration",
  OTHER: "Autre",
};

interface ReviewerDTO {
  name: string | null;
  email: string;
}

interface ObservationDTO {
  id: string;
  status: Status;
  category: string;
  reviewComment: string | null;
  escalatedIncidentId: string | null;
  reviewedBy: ReviewerDTO | null;
  createdAt: string;
}

export function ObservationReview({ observation, canManage }: { observation: ObservationDTO; canManage: boolean }) {
  const router = useRouter();
  const [current, setCurrent] = useState(observation);
  const [comment, setComment] = useState(observation.reviewComment ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const isTerminal = current.status === "CLOSED" || current.status === "ESCALATED";

  async function patch(data: Record<string, unknown>) {
    setError("");
    setSaving(true);
    try {
      const res = await fetch(`/api/safety-observations/${current.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(typeof json.error === "string" ? json.error : "Erreur lors du traitement.");
      setCurrent(json);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur inconnue.");
    } finally {
      setSaving(false);
    }
  }

  async function markReviewed() {
    await patch({ status: "REVIEWED", reviewComment: comment });
  }

  async function escalate() {
    setError("");
    setSaving(true);
    try {
      const incidentRes = await fetch("/api/incidents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `Escalade depuis une remontée terrain — ${CATEGORY_LABELS[current.category] ?? current.category}`,
          description: comment || "Remontée terrain escaladée en incident formel.",
          type: "NEAR_MISS",
          severity: "MINOR",
          occurredAt: current.createdAt,
        }),
      });
      const incident = await incidentRes.json();
      if (!incidentRes.ok) throw new Error(typeof incident.error === "string" ? incident.error : "Erreur lors de la création de l'incident.");

      const res = await fetch(`/api/safety-observations/${current.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "ESCALATED", escalatedIncidentId: incident.id, reviewComment: comment }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(typeof json.error === "string" ? json.error : "Erreur lors de l'escalade.");
      setCurrent(json);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur inconnue.");
    } finally {
      setSaving(false);
    }
  }

  async function close() {
    await patch({ status: "CLOSED", reviewComment: comment });
  }

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_COLORS[current.status]}`}>
          {STATUS_LABELS[current.status]}
        </span>
        <span className="text-xs text-gray-400">{CATEGORY_LABELS[current.category] ?? current.category} — reçue le {formatDate(current.createdAt)}</span>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {current.escalatedIncidentId && (
        <p className="text-sm text-gray-600">
          Escaladée vers l&apos;incident{" "}
          <Link href={`/incidents/${current.escalatedIncidentId}`} className="text-blue-600 hover:underline font-medium">
            voir l&apos;incident
          </Link>
          .
        </p>
      )}

      {current.reviewedBy && (
        <p className="text-xs text-gray-400">
          Traitée par {current.reviewedBy.name ?? current.reviewedBy.email}
        </p>
      )}

      {canManage && !isTerminal ? (
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Commentaire de traitement</label>
            <textarea
              name="reviewComment"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              rows={3}
              className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5"
            />
          </div>
          <div className="flex gap-2 flex-wrap">
            {current.status === "OPEN" && (
              <button onClick={markReviewed} disabled={saving} className="text-sm bg-gray-700 text-white px-3 py-1.5 rounded-md font-medium disabled:opacity-50">
                Marquer revue
              </button>
            )}
            <button onClick={escalate} disabled={saving} className="text-sm bg-red-600 text-white px-3 py-1.5 rounded-md font-medium disabled:opacity-50">
              Escalader en incident
            </button>
            <button onClick={close} disabled={saving} className="text-sm bg-blue-600 text-white px-3 py-1.5 rounded-md font-medium disabled:opacity-50">
              Clôturer sans suite
            </button>
          </div>
        </div>
      ) : (
        current.reviewComment && (
          <div>
            <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Commentaire de traitement</p>
            <p className="text-sm text-gray-700 whitespace-pre-wrap">{current.reviewComment}</p>
          </div>
        )
      )}
    </div>
  );
}
