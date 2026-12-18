"use client";

import { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import { ChevronRight, CheckCircle, Clock, AlertTriangle, PlusCircle, ShieldCheck, ShieldAlert } from "lucide-react";
import { formatDate } from "@/lib/utils";
import Link from "next/link";

const STATUS_CONFIG = {
  TODO:        { label: "À faire",   bg: "bg-blue-100",   color: "text-blue-700",   icon: Clock },
  IN_PROGRESS: { label: "En cours",  bg: "bg-yellow-100", color: "text-yellow-700", icon: Clock },
  DONE:        { label: "Terminée",  bg: "bg-green-100",  color: "text-green-700",  icon: CheckCircle },
  CANCELED:    { label: "Annulée",   bg: "bg-gray-100",   color: "text-gray-500",   icon: AlertTriangle },
};

const TYPE_CONFIG: Record<string, { label: string; bg: string; color: string }> = {
  MINOR:    { label: "Mineure",   bg: "bg-yellow-100", color: "text-yellow-700" },
  MAJOR:    { label: "Majeure",   bg: "bg-orange-100", color: "text-orange-700" },
  CRITICAL: { label: "Critique",  bg: "bg-red-100",    color: "text-red-700" },
};

const CAPA_TYPE_LABEL: Record<string, string> = { CORRECTIVE: "Corrective", PREVENTIVE: "Préventive" };

interface CapaAction {
  id: string; type: string; description: string; status: string;
  dueDate?: string; completedAt?: string;
  owner?: { name: string | null; email: string } | null;
}

interface NonConformity {
  id: string; title: string; description?: string; type: string;
  status: string; dueDate?: string; rootCause?: string; correctiveAction?: string;
  createdAt: string;
  effectivenessVerdict?: string | null;
  effectivenessNotes?: string | null;
  effectivenessReviewedAt?: string | null;
  effectivenessReviewer?: { name: string | null; email: string } | null;
  audit?: { title: string; type: string } | null;
  capaActions: CapaAction[];
}

export default function NonConformityDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [nc, setNc] = useState<NonConformity | null>(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState("");

  const [newAction, setNewAction] = useState({ type: "CORRECTIVE", description: "" });
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [reviewVerdict, setReviewVerdict] = useState<"EFFECTIVE" | "NOT_EFFECTIVE">("EFFECTIVE");
  const [reviewNotes, setReviewNotes] = useState("");

  function load() {
    return fetch(`/api/non-conformities/${id}`)
      .then((r) => r.json())
      .then((data) => setNc(data));
  }

  useEffect(() => {
    load().finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function updateStatus(status: string) {
    setUpdating(true);
    setError("");
    const res = await fetch(`/api/non-conformities/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    const data = await res.json();
    if (res.ok) setNc(data);
    else setError(data.error ?? "Erreur.");
    setUpdating(false);
  }

  async function addCapaAction(e: React.FormEvent) {
    e.preventDefault();
    if (newAction.description.trim().length < 5) return;
    setUpdating(true);
    setError("");
    const res = await fetch(`/api/non-conformities/${id}/capa-actions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newAction),
    });
    const data = await res.json();
    if (res.ok) {
      setNewAction({ type: "CORRECTIVE", description: "" });
      await load();
    } else {
      setError(data.error ?? "Erreur lors de l'ajout de l'action.");
    }
    setUpdating(false);
  }

  async function markActionDone(actionId: string) {
    setUpdating(true);
    setError("");
    const res = await fetch(`/api/non-conformities/${id}/capa-actions/${actionId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "DONE" }),
    });
    if (res.ok) await load();
    else setError((await res.json()).error ?? "Erreur.");
    setUpdating(false);
  }

  async function submitEffectivenessReview(e: React.FormEvent) {
    e.preventDefault();
    setUpdating(true);
    setError("");
    const res = await fetch(`/api/non-conformities/${id}/effectiveness-review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ verdict: reviewVerdict, notes: reviewNotes || undefined }),
    });
    const data = await res.json();
    if (res.ok) {
      setNc(data);
      setShowReviewForm(false);
      setReviewNotes("");
    } else {
      setError(data.error ?? "Erreur lors de la revue d'efficacité.");
    }
    setUpdating(false);
  }

  if (loading) return <div className="text-center py-12 text-sm text-gray-400">Chargement...</div>;
  if (!nc) return <div className="text-center py-12 text-sm text-gray-500">Non-conformité introuvable.</div>;

  const statusCfg = STATUS_CONFIG[nc.status as keyof typeof STATUS_CONFIG] ?? STATUS_CONFIG.TODO;
  const StatusIcon = statusCfg.icon;
  const typeCfg = TYPE_CONFIG[nc.type] ?? TYPE_CONFIG.MINOR;
  const isOpen = nc.status !== "DONE" && nc.status !== "CANCELED";
  const hasReview = nc.effectivenessVerdict != null;
  const canClose = nc.effectivenessVerdict === "EFFECTIVE";

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <div className="flex items-center gap-2 text-sm text-gray-500 mb-2">
          <Link href="/non-conformities" className="hover:underline">Non-conformités</Link>
          <ChevronRight className="w-3.5 h-3.5" />
          <span className="text-gray-700 font-medium truncate max-w-xs">{nc.title}</span>
        </div>
        <h1 className="text-xl font-bold text-gray-900">{nc.title}</h1>
        <div className="flex items-center gap-3 mt-2 flex-wrap">
          <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium ${statusCfg.bg} ${statusCfg.color}`}>
            <StatusIcon className="w-3 h-3" /> {statusCfg.label}
          </span>
          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${typeCfg.bg} ${typeCfg.color}`}>
            {typeCfg.label}
          </span>
        </div>
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{error}</div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <p className="text-xs text-gray-500 mb-1">Échéance</p>
          <p className={`text-sm font-medium ${nc.dueDate && new Date(nc.dueDate) < new Date() && nc.status !== "DONE" ? "text-red-600" : "text-gray-900"}`}>
            {nc.dueDate ? formatDate(new Date(nc.dueDate)) : "—"}
          </p>
        </div>
        {nc.audit && (
          <div className="bg-white border border-gray-200 rounded-xl p-4">
            <p className="text-xs text-gray-500 mb-1">Audit source</p>
            <p className="text-sm font-medium text-gray-900">{nc.audit.title}</p>
          </div>
        )}
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <p className="text-xs text-gray-500 mb-1">Créé le</p>
          <p className="text-sm font-medium text-gray-900">{formatDate(new Date(nc.createdAt))}</p>
        </div>
      </div>

      {nc.description && (
        <div className="bg-white border border-gray-200 rounded-xl p-5">
          <p className="text-sm font-semibold text-gray-700 mb-2">Description</p>
          <p className="text-sm text-gray-600 whitespace-pre-wrap">{nc.description}</p>
        </div>
      )}

      {nc.rootCause && (
        <div className="bg-white border border-gray-200 rounded-xl p-5">
          <p className="text-sm font-semibold text-gray-700 mb-2">Cause racine</p>
          <p className="text-sm text-gray-600 whitespace-pre-wrap">{nc.rootCause}</p>
        </div>
      )}

      {/* CAPA (PRE-F02) : actions correctives/préventives formelles, distinctes
          du champ libre "correctiveAction" saisi à la déclaration. */}
      <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4">
        <p className="text-sm font-semibold text-gray-700">Actions correctives / préventives (CAPA)</p>

        {nc.capaActions.length === 0 ? (
          <p className="text-sm text-gray-400 italic">Aucune action CAPA pour l&apos;instant.</p>
        ) : (
          <ul className="space-y-2">
            {nc.capaActions.map((action) => {
              const cfg = STATUS_CONFIG[action.status as keyof typeof STATUS_CONFIG] ?? STATUS_CONFIG.TODO;
              const done = action.status === "DONE" || action.status === "CANCELED";
              return (
                <li key={action.id} className="flex items-start justify-between gap-3 border border-gray-100 rounded-lg p-3">
                  <div>
                    <span className="text-xs font-medium text-gray-500">{CAPA_TYPE_LABEL[action.type] ?? action.type}</span>
                    <p className="text-sm text-gray-800">{action.description}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${cfg.bg} ${cfg.color}`}>{cfg.label}</span>
                    {!done && isOpen && (
                      <button
                        onClick={() => markActionDone(action.id)}
                        disabled={updating}
                        className="text-xs text-[#145B8C] hover:underline disabled:opacity-60"
                      >
                        Terminer
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {isOpen && (
          <form onSubmit={addCapaAction} className="flex gap-2 pt-2 border-t border-gray-100">
            <select
              value={newAction.type}
              onChange={(e) => setNewAction((s) => ({ ...s, type: e.target.value }))}
              className="border border-gray-300 rounded-lg px-2 py-2 text-sm"
            >
              <option value="CORRECTIVE">Corrective</option>
              <option value="PREVENTIVE">Préventive</option>
            </select>
            <input
              value={newAction.description}
              onChange={(e) => setNewAction((s) => ({ ...s, description: e.target.value }))}
              placeholder="Décrire l'action..."
              className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]"
            />
            <button
              type="submit"
              disabled={updating || newAction.description.trim().length < 5}
              className="flex items-center gap-1 bg-[#145B8C] text-white px-3 py-2 rounded-lg text-sm font-medium hover:bg-[#0B1F33] disabled:opacity-60"
            >
              <PlusCircle className="w-4 h-4" /> Ajouter
            </button>
          </form>
        )}
      </div>

      {/* Revue d'efficacité : obligatoire et favorable avant la clôture. */}
      <div className={`border rounded-xl p-5 space-y-3 ${hasReview ? (canClose ? "bg-green-50 border-green-200" : "bg-red-50 border-red-200") : "bg-amber-50 border-amber-200"}`}>
        <p className="text-sm font-semibold text-gray-800 flex items-center gap-2">
          {hasReview ? (canClose ? <ShieldCheck className="w-4 h-4 text-green-600" /> : <ShieldAlert className="w-4 h-4 text-red-600" />) : <ShieldAlert className="w-4 h-4 text-amber-600" />}
          Revue d&apos;efficacité
        </p>

        {hasReview ? (
          <div className="text-sm text-gray-700 space-y-1">
            <p>
              Verdict : <span className={`font-semibold ${canClose ? "text-green-700" : "text-red-700"}`}>
                {canClose ? "Efficace" : "Non efficace"}
              </span>
            </p>
            {nc.effectivenessNotes && <p className="text-gray-600 whitespace-pre-wrap">{nc.effectivenessNotes}</p>}
            <p className="text-xs text-gray-500">
              Par {nc.effectivenessReviewer?.name ?? nc.effectivenessReviewer?.email ?? "—"}
              {nc.effectivenessReviewedAt ? ` le ${formatDate(new Date(nc.effectivenessReviewedAt))}` : ""}
            </p>
            {!canClose && isOpen && (
              <p className="text-xs text-red-600">
                Verdict défavorable : ajoutez de nouvelles actions CAPA et soumettez une nouvelle revue avant de pouvoir clôturer.
              </p>
            )}
          </div>
        ) : (
          <p className="text-sm text-gray-600">
            Obligatoire et favorable avant de pouvoir clôturer cette non-conformité (PRE-F02). Nécessite que toutes les
            actions CAPA ci-dessus soient terminées.
          </p>
        )}

        {isOpen && !showReviewForm && (!hasReview || !canClose) && (
          <button
            onClick={() => setShowReviewForm(true)}
            className="text-sm text-[#145B8C] font-medium hover:underline"
          >
            Soumettre une revue d&apos;efficacité
          </button>
        )}

        {showReviewForm && (
          <form onSubmit={submitEffectivenessReview} className="space-y-3 pt-2 border-t border-gray-200">
            <div className="flex gap-4">
              <label className="flex items-center gap-2 text-sm">
                <input type="radio" name="verdict" checked={reviewVerdict === "EFFECTIVE"} onChange={() => setReviewVerdict("EFFECTIVE")} />
                Efficace
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="radio" name="verdict" checked={reviewVerdict === "NOT_EFFECTIVE"} onChange={() => setReviewVerdict("NOT_EFFECTIVE")} />
                Non efficace
              </label>
            </div>
            <textarea
              value={reviewNotes}
              onChange={(e) => setReviewNotes(e.target.value)}
              placeholder="Constat de la revue (optionnel)"
              rows={3}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C] resize-none"
            />
            <div className="flex gap-2">
              <button type="submit" disabled={updating} className="bg-[#145B8C] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-[#0B1F33] disabled:opacity-60">
                Soumettre
              </button>
              <button type="button" onClick={() => setShowReviewForm(false)} className="text-sm text-gray-500 hover:underline">
                Annuler
              </button>
            </div>
          </form>
        )}
      </div>

      {isOpen && (
        <div className="flex gap-3 flex-wrap">
          {nc.status === "TODO" && (
            <button
              onClick={() => updateStatus("IN_PROGRESS")}
              disabled={updating}
              className="flex items-center gap-2 bg-yellow-500 text-white px-4 py-2.5 rounded-lg text-sm font-medium hover:bg-yellow-600 transition-colors disabled:opacity-60"
            >
              <Clock className="w-4 h-4" /> Démarrer
            </button>
          )}
          <button
            onClick={() => updateStatus("DONE")}
            disabled={updating || !canClose}
            title={!canClose ? "Revue d'efficacité favorable requise" : undefined}
            className="flex items-center gap-2 bg-green-600 text-white px-4 py-2.5 rounded-lg text-sm font-medium hover:bg-green-700 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <CheckCircle className="w-4 h-4" /> Marquer terminée
          </button>
          <button
            onClick={() => { if (confirm("Annuler cette non-conformité ?")) updateStatus("CANCELED"); }}
            disabled={updating}
            className="flex items-center gap-2 border border-gray-300 text-gray-600 px-4 py-2.5 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors disabled:opacity-60"
          >
            <AlertTriangle className="w-4 h-4" /> Annuler
          </button>
        </div>
      )}

      {nc.status === "DONE" && (
        <div className="bg-green-50 border border-green-200 rounded-xl p-4 flex items-center gap-2">
          <CheckCircle className="w-5 h-5 text-green-600" />
          <p className="text-sm text-green-800 font-medium">Non-conformité traitée.</p>
        </div>
      )}
    </div>
  );
}
