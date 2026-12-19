"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatDate } from "@/lib/utils";

type AipdStatus = "DRAFT" | "VALIDATED";
type ResidualRisk = "LOW" | "MEDIUM" | "HIGH" | null;

const RISK_OPTIONS: { value: ResidualRisk; label: string }[] = [
  { value: null, label: "Non statué" },
  { value: "LOW", label: "Faible" },
  { value: "MEDIUM", label: "Moyen" },
  { value: "HIGH", label: "Élevé" },
];

interface AipdDTO {
  id: string;
  status: AipdStatus;
  necessity: string | null;
  proportionality: string | null;
  risksDescription: string | null;
  mitigationMeasures: string | null;
  residualRisk: ResidualRisk;
  validatedAt: string | null;
}

export function AipdEditor({
  processingActivityId,
  requiresAipd,
  aipd,
  canManage,
}: {
  processingActivityId: string;
  requiresAipd: boolean;
  aipd: AipdDTO | null;
  canManage: boolean;
}) {
  const router = useRouter();
  const [current, setCurrent] = useState(aipd);
  const [draft, setDraft] = useState({
    necessity: aipd?.necessity ?? "",
    proportionality: aipd?.proportionality ?? "",
    risksDescription: aipd?.risksDescription ?? "",
    mitigationMeasures: aipd?.mitigationMeasures ?? "",
    residualRisk: aipd?.residualRisk ?? "",
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  function buildPayload() {
    return {
      necessity: draft.necessity,
      proportionality: draft.proportionality,
      risksDescription: draft.risksDescription,
      mitigationMeasures: draft.mitigationMeasures,
      residualRisk: draft.residualRisk || undefined,
    };
  }

  async function createAipd() {
    setError("");
    setSaving(true);
    try {
      const res = await fetch(`/api/gdpr/processing-activities/${processingActivityId}/aipd`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Erreur à la création.");
      setCurrent(data);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur inconnue.");
    } finally {
      setSaving(false);
    }
  }

  async function save(extra?: { status?: AipdStatus }) {
    setError("");
    setSaving(true);
    try {
      const res = await fetch(`/api/gdpr/processing-activities/${processingActivityId}/aipd`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...buildPayload(), ...extra }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Erreur à l'enregistrement.");
      setCurrent(data);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur inconnue.");
    } finally {
      setSaving(false);
    }
  }

  if (!current) {
    return (
      <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-3">
        {!requiresAipd && (
          <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
            Ce traitement n&apos;est pas marqué comme nécessitant une AIPD. Vous pouvez tout de même en
            créer une par précaution, depuis la fiche du traitement.
          </p>
        )}
        <p className="text-sm text-gray-500">Aucune analyse d&apos;impact n&apos;a encore été créée pour ce traitement.</p>
        {error && <p className="text-sm text-red-600">{error}</p>}
        {canManage && (
          <button
            onClick={createAipd}
            disabled={saving}
            className="text-sm bg-gray-700 text-white px-3 py-1.5 rounded-md font-medium disabled:opacity-50"
          >
            Créer l&apos;AIPD
          </button>
        )}
      </div>
    );
  }

  const editable = canManage && current.status !== "VALIDATED";

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <span
          className={`text-xs font-medium px-2 py-0.5 rounded-full ${
            current.status === "VALIDATED" ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-600"
          }`}
        >
          {current.status === "VALIDATED" ? "Validée" : "Brouillon"}
        </span>
        {current.validatedAt && (
          <span className="text-xs text-gray-400">Validée le {formatDate(current.validatedAt)}</span>
        )}
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="space-y-3">
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Nécessité et proportionnalité des opérations</label>
          <textarea
            name="necessity"
            value={draft.necessity}
            disabled={!editable}
            onChange={(e) => setDraft((d) => ({ ...d, necessity: e.target.value }))}
            rows={3}
            className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5 disabled:bg-gray-50 disabled:text-gray-500"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Proportionnalité au regard de la finalité</label>
          <textarea
            name="proportionality"
            value={draft.proportionality}
            disabled={!editable}
            onChange={(e) => setDraft((d) => ({ ...d, proportionality: e.target.value }))}
            rows={3}
            className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5 disabled:bg-gray-50 disabled:text-gray-500"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Risques pour les personnes concernées</label>
          <textarea
            name="risksDescription"
            value={draft.risksDescription}
            disabled={!editable}
            onChange={(e) => setDraft((d) => ({ ...d, risksDescription: e.target.value }))}
            rows={3}
            className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5 disabled:bg-gray-50 disabled:text-gray-500"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Mesures envisagées pour réduire les risques</label>
          <textarea
            name="mitigationMeasures"
            value={draft.mitigationMeasures}
            disabled={!editable}
            onChange={(e) => setDraft((d) => ({ ...d, mitigationMeasures: e.target.value }))}
            rows={3}
            className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5 disabled:bg-gray-50 disabled:text-gray-500"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Risque résiduel</label>
          <select
            name="residualRisk"
            value={draft.residualRisk}
            disabled={!editable}
            onChange={(e) => setDraft((d) => ({ ...d, residualRisk: e.target.value }))}
            className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5 disabled:bg-gray-50 disabled:text-gray-500"
          >
            {RISK_OPTIONS.map((o) => (
              <option key={o.label} value={o.value ?? ""}>{o.label}</option>
            ))}
          </select>
        </div>
      </div>

      {editable && (
        <div className="flex gap-2 flex-wrap pt-2 border-t border-gray-100">
          <button
            onClick={() => save()}
            disabled={saving}
            className="text-sm bg-gray-700 text-white px-3 py-1.5 rounded-md font-medium disabled:opacity-50"
          >
            Enregistrer
          </button>
          <button
            onClick={() => save({ status: "VALIDATED" })}
            disabled={saving}
            className="text-sm bg-blue-600 text-white px-3 py-1.5 rounded-md font-medium disabled:opacity-50"
          >
            Valider l&apos;AIPD
          </button>
        </div>
      )}
    </div>
  );
}
