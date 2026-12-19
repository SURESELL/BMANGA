"use client";

import { useEffect, useState } from "react";
import { formatDate } from "@/lib/utils";

type InvestigationStatus = "OPEN" | "IN_PROGRESS" | "COMPLETED" | "CLOSED";
type InvestigationMethod = "FIVE_WHYS" | "ISHIKAWA" | "FAULT_TREE" | "OTHER";

const STATUS_LABELS: Record<InvestigationStatus, string> = {
  OPEN: "Ouverte",
  IN_PROGRESS: "En cours",
  COMPLETED: "Terminée",
  CLOSED: "Clôturée",
};

const STATUS_COLORS: Record<InvestigationStatus, string> = {
  OPEN: "bg-blue-100 text-blue-700",
  IN_PROGRESS: "bg-orange-100 text-orange-700",
  COMPLETED: "bg-green-100 text-green-700",
  CLOSED: "bg-gray-100 text-gray-600",
};

const METHOD_LABELS: Record<InvestigationMethod, string> = {
  FIVE_WHYS: "5 Pourquoi",
  ISHIKAWA: "Ishikawa (5M)",
  FAULT_TREE: "Arbre des causes",
  OTHER: "Autre",
};

const NEXT_STATUS: Record<InvestigationStatus, InvestigationStatus | null> = {
  OPEN: "IN_PROGRESS",
  IN_PROGRESS: "COMPLETED",
  COMPLETED: "CLOSED",
  CLOSED: null,
};

interface OrgUser {
  id: string;
  name: string | null;
  email: string;
}

interface InvestigationDTO {
  id: string;
  method: InvestigationMethod;
  status: InvestigationStatus;
  startedAt: string;
  targetDate: string | null;
  findings: string | null;
  rootCauses: string | null;
  contributingFactors: string | null;
  completedAt: string | null;
  closedAt: string | null;
  leadInvestigator: OrgUser | null;
}

export function InvestigationsPanel({
  incidentId,
  incidentStatus,
  canManage,
  initialInvestigations,
}: {
  incidentId: string;
  incidentStatus: string;
  canManage: boolean;
  initialInvestigations: InvestigationDTO[];
}) {
  const [investigations, setInvestigations] = useState(initialInvestigations);
  const [users, setUsers] = useState<OrgUser[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState<string | null>(null);
  const [showNewForm, setShowNewForm] = useState(false);
  const [newForm, setNewForm] = useState({ method: "OTHER" as InvestigationMethod, leadInvestigatorId: "" });
  const [drafts, setDrafts] = useState<Record<string, { findings: string; rootCauses: string; contributingFactors: string }>>(
    Object.fromEntries(
      initialInvestigations.map((inv) => [
        inv.id,
        { findings: inv.findings ?? "", rootCauses: inv.rootCauses ?? "", contributingFactors: inv.contributingFactors ?? "" },
      ])
    )
  );

  useEffect(() => {
    if (!canManage) return;
    fetch("/api/users/org")
      .then((r) => r.json())
      .then(setUsers)
      .catch(() => {});
  }, [canManage]);

  const hasActive = investigations.some((inv) => inv.status !== "CLOSED");
  const incidentClosed = incidentStatus === "CLOSED" || incidentStatus === "ARCHIVED";
  const canOpenNew = canManage && !hasActive && !incidentClosed;

  async function createInvestigation(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSaving("new");
    try {
      const res = await fetch(`/api/incidents/${incidentId}/investigations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          method: newForm.method,
          ...(newForm.leadInvestigatorId ? { leadInvestigatorId: newForm.leadInvestigatorId } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Erreur à la création de l'enquête.");
      setInvestigations((prev) => [data, ...prev]);
      setDrafts((prev) => ({ ...prev, [data.id]: { findings: "", rootCauses: "", contributingFactors: "" } }));
      setShowNewForm(false);
      setNewForm({ method: "OTHER", leadInvestigatorId: "" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur inconnue.");
    } finally {
      setSaving(null);
    }
  }

  async function saveFields(investigationId: string) {
    setError("");
    setSaving(investigationId);
    try {
      const draft = drafts[investigationId];
      const res = await fetch(`/api/incidents/${incidentId}/investigations/${investigationId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Erreur à l'enregistrement.");
      setInvestigations((prev) => prev.map((inv) => (inv.id === investigationId ? data : inv)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur inconnue.");
    } finally {
      setSaving(null);
    }
  }

  async function advanceStatus(investigationId: string, nextStatus: InvestigationStatus) {
    setError("");
    setSaving(investigationId);
    try {
      const draft = drafts[investigationId];
      const res = await fetch(`/api/incidents/${incidentId}/investigations/${investigationId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...draft, status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Erreur lors du changement de statut.");
      setInvestigations((prev) => prev.map((inv) => (inv.id === investigationId ? data : inv)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur inconnue.");
    } finally {
      setSaving(null);
    }
  }

  if (investigations.length === 0 && !canOpenNew) return null;

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-gray-900">Enquête formelle</h2>
        {canOpenNew && !showNewForm && (
          <button
            onClick={() => setShowNewForm(true)}
            className="text-sm text-blue-600 hover:underline font-medium"
          >
            + Ouvrir une enquête
          </button>
        )}
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {showNewForm && (
        <form onSubmit={createInvestigation} className="border border-gray-200 rounded-lg p-4 space-y-3 bg-gray-50">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Méthode</label>
              <select
                value={newForm.method}
                onChange={(e) => setNewForm((f) => ({ ...f, method: e.target.value as InvestigationMethod }))}
                className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5"
              >
                {Object.entries(METHOD_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Enquêteur responsable</label>
              <select
                value={newForm.leadInvestigatorId}
                onChange={(e) => setNewForm((f) => ({ ...f, leadInvestigatorId: e.target.value }))}
                className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5"
              >
                <option value="">— Non assigné —</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>{u.name ?? u.email}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={saving === "new"}
              className="text-sm bg-blue-600 text-white px-3 py-1.5 rounded-md font-medium disabled:opacity-50"
            >
              {saving === "new" ? "Création…" : "Créer l'enquête"}
            </button>
            <button
              type="button"
              onClick={() => setShowNewForm(false)}
              className="text-sm text-gray-600 px-3 py-1.5"
            >
              Annuler
            </button>
          </div>
        </form>
      )}

      {investigations.length === 0 && (
        <p className="text-sm text-gray-500">Aucune enquête ouverte pour cet incident.</p>
      )}

      <div className="space-y-4">
        {investigations.map((inv) => {
          const isActive = inv.status !== "CLOSED";
          const draft = drafts[inv.id] ?? { findings: "", rootCauses: "", contributingFactors: "" };
          const next = NEXT_STATUS[inv.status];
          return (
            <div key={inv.id} className="border border-gray-200 rounded-lg p-4 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_COLORS[inv.status]}`}>
                    {STATUS_LABELS[inv.status]}
                  </span>
                  <span className="text-xs text-gray-500">{METHOD_LABELS[inv.method]}</span>
                </div>
                <span className="text-xs text-gray-400">Ouverte le {formatDate(inv.startedAt)}</span>
              </div>

              <p className="text-xs text-gray-500">
                Enquêteur responsable : {inv.leadInvestigator?.name ?? inv.leadInvestigator?.email ?? "Non assigné"}
              </p>

              {canManage && isActive ? (
                <div className="space-y-2">
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">Causes racines</label>
                    <textarea
                      value={draft.rootCauses}
                      onChange={(e) =>
                        setDrafts((prev) => ({ ...prev, [inv.id]: { ...draft, rootCauses: e.target.value } }))
                      }
                      className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5"
                      rows={2}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">Conclusions</label>
                    <textarea
                      value={draft.findings}
                      onChange={(e) =>
                        setDrafts((prev) => ({ ...prev, [inv.id]: { ...draft, findings: e.target.value } }))
                      }
                      className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5"
                      rows={2}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">Facteurs contributifs</label>
                    <textarea
                      value={draft.contributingFactors}
                      onChange={(e) =>
                        setDrafts((prev) => ({ ...prev, [inv.id]: { ...draft, contributingFactors: e.target.value } }))
                      }
                      className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5"
                      rows={2}
                    />
                  </div>
                  <div className="flex gap-2 pt-1">
                    <button
                      onClick={() => saveFields(inv.id)}
                      disabled={saving === inv.id}
                      className="text-sm bg-gray-700 text-white px-3 py-1.5 rounded-md font-medium disabled:opacity-50"
                    >
                      Enregistrer
                    </button>
                    {next && (
                      <button
                        onClick={() => advanceStatus(inv.id, next)}
                        disabled={saving === inv.id}
                        className="text-sm bg-blue-600 text-white px-3 py-1.5 rounded-md font-medium disabled:opacity-50"
                      >
                        {next === "IN_PROGRESS" && "Démarrer l'investigation"}
                        {next === "COMPLETED" && "Marquer terminée"}
                        {next === "CLOSED" && "Clôturer"}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  {inv.rootCauses && (
                    <div>
                      <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Causes racines</p>
                      <p className="text-sm text-gray-700 whitespace-pre-wrap">{inv.rootCauses}</p>
                    </div>
                  )}
                  {inv.findings && (
                    <div>
                      <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Conclusions</p>
                      <p className="text-sm text-gray-700 whitespace-pre-wrap">{inv.findings}</p>
                    </div>
                  )}
                  {inv.contributingFactors && (
                    <div>
                      <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Facteurs contributifs</p>
                      <p className="text-sm text-gray-700 whitespace-pre-wrap">{inv.contributingFactors}</p>
                    </div>
                  )}
                  {inv.closedAt && (
                    <p className="text-xs text-gray-400">Clôturée le {formatDate(inv.closedAt)}</p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
