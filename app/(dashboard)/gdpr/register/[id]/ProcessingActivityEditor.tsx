"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatDate } from "@/lib/utils";

type Status = "DRAFT" | "ACTIVE" | "ARCHIVED";
type LegalBasis = "CONSENT" | "CONTRACT" | "LEGAL_OBLIGATION" | "VITAL_INTEREST" | "PUBLIC_INTEREST" | "LEGITIMATE_INTEREST" | null;

const STATUS_LABELS: Record<Status, string> = { DRAFT: "Brouillon", ACTIVE: "Publié", ARCHIVED: "Archivé" };
const STATUS_COLORS: Record<Status, string> = {
  DRAFT: "bg-gray-100 text-gray-600",
  ACTIVE: "bg-green-100 text-green-700",
  ARCHIVED: "bg-gray-100 text-gray-500",
};
const LEGAL_BASIS_OPTIONS: { value: LegalBasis; label: string }[] = [
  { value: null, label: "Non renseignée" },
  { value: "CONSENT", label: "Consentement" },
  { value: "CONTRACT", label: "Exécution d'un contrat" },
  { value: "LEGAL_OBLIGATION", label: "Obligation légale" },
  { value: "VITAL_INTEREST", label: "Sauvegarde des intérêts vitaux" },
  { value: "PUBLIC_INTEREST", label: "Mission d'intérêt public" },
  { value: "LEGITIMATE_INTEREST", label: "Intérêt légitime" },
];

interface ProcessingActivityDTO {
  id: string;
  name: string;
  purpose: string | null;
  legalBasis: LegalBasis;
  dataSubjectCategories: string | null;
  dataCategories: string[];
  recipients: string[];
  retentionPeriod: string | null;
  securityMeasures: string | null;
  crossBorderTransfer: boolean;
  transferCountries: string[];
  transferSafeguards: string | null;
  requiresAipd: boolean;
  status: Status;
  activatedAt: string | null;
  archivedAt: string | null;
  reviewedAt: string | null;
}

function joinList(list: string[]): string {
  return list.join(", ");
}

function splitList(value: string): string[] {
  return value.split(/[,;\n]/).map((v) => v.trim()).filter(Boolean);
}

export function ProcessingActivityEditor({
  activity,
  canManage,
}: {
  activity: ProcessingActivityDTO;
  canManage: boolean;
}) {
  const router = useRouter();
  const [current, setCurrent] = useState(activity);
  const [draft, setDraft] = useState({
    name: activity.name,
    purpose: activity.purpose ?? "",
    legalBasis: activity.legalBasis ?? "",
    dataSubjectCategories: activity.dataSubjectCategories ?? "",
    dataCategories: joinList(activity.dataCategories),
    recipients: joinList(activity.recipients),
    retentionPeriod: activity.retentionPeriod ?? "",
    securityMeasures: activity.securityMeasures ?? "",
    crossBorderTransfer: activity.crossBorderTransfer,
    transferCountries: joinList(activity.transferCountries),
    transferSafeguards: activity.transferSafeguards ?? "",
    requiresAipd: activity.requiresAipd,
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  function buildPayload() {
    return {
      name: draft.name,
      purpose: draft.purpose,
      legalBasis: draft.legalBasis || undefined,
      dataSubjectCategories: draft.dataSubjectCategories,
      dataCategories: splitList(draft.dataCategories),
      recipients: splitList(draft.recipients),
      retentionPeriod: draft.retentionPeriod,
      securityMeasures: draft.securityMeasures,
      crossBorderTransfer: draft.crossBorderTransfer,
      transferCountries: draft.crossBorderTransfer ? splitList(draft.transferCountries) : [],
      transferSafeguards: draft.crossBorderTransfer ? draft.transferSafeguards : undefined,
      requiresAipd: draft.requiresAipd,
    };
  }

  async function save(extra?: { status?: Status }) {
    setError("");
    setSaving(true);
    try {
      const res = await fetch(`/api/gdpr/processing-activities/${current.id}`, {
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

  async function remove() {
    if (!confirm("Supprimer définitivement ce brouillon de traitement ?")) return;
    setError("");
    setSaving(true);
    try {
      const res = await fetch(`/api/gdpr/processing-activities/${current.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Erreur à la suppression.");
      router.push("/gdpr/register");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur inconnue.");
      setSaving(false);
    }
  }

  const editable = canManage && current.status !== "ARCHIVED";

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_COLORS[current.status]}`}>
          {STATUS_LABELS[current.status]}
        </span>
        {current.reviewedAt && (
          <span className="text-xs text-gray-400">Dernière mise à jour le {formatDate(current.reviewedAt)}</span>
        )}
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="space-y-3">
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Nom du traitement</label>
          <input
            name="name"
            value={draft.name}
            disabled={!editable}
            onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
            className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5 disabled:bg-gray-50 disabled:text-gray-500"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Finalité</label>
          <textarea
            name="purpose"
            value={draft.purpose}
            disabled={!editable}
            onChange={(e) => setDraft((d) => ({ ...d, purpose: e.target.value }))}
            rows={2}
            className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5 disabled:bg-gray-50 disabled:text-gray-500"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Base légale</label>
          <select
            name="legalBasis"
            value={draft.legalBasis}
            disabled={!editable}
            onChange={(e) => setDraft((d) => ({ ...d, legalBasis: e.target.value }))}
            className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5 disabled:bg-gray-50 disabled:text-gray-500"
          >
            {LEGAL_BASIS_OPTIONS.map((o) => (
              <option key={o.label} value={o.value ?? ""}>{o.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Catégories de personnes concernées</label>
          <input
            name="dataSubjectCategories"
            value={draft.dataSubjectCategories}
            disabled={!editable}
            onChange={(e) => setDraft((d) => ({ ...d, dataSubjectCategories: e.target.value }))}
            className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5 disabled:bg-gray-50 disabled:text-gray-500"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Catégories de données personnelles (séparées par des virgules)</label>
          <input
            name="dataCategories"
            value={draft.dataCategories}
            disabled={!editable}
            onChange={(e) => setDraft((d) => ({ ...d, dataCategories: e.target.value }))}
            className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5 disabled:bg-gray-50 disabled:text-gray-500"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Destinataires (séparés par des virgules)</label>
          <input
            name="recipients"
            value={draft.recipients}
            disabled={!editable}
            onChange={(e) => setDraft((d) => ({ ...d, recipients: e.target.value }))}
            className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5 disabled:bg-gray-50 disabled:text-gray-500"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Durée de conservation</label>
          <input
            name="retentionPeriod"
            value={draft.retentionPeriod}
            disabled={!editable}
            onChange={(e) => setDraft((d) => ({ ...d, retentionPeriod: e.target.value }))}
            className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5 disabled:bg-gray-50 disabled:text-gray-500"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-500 mb-1">Mesures de sécurité</label>
          <textarea
            name="securityMeasures"
            value={draft.securityMeasures}
            disabled={!editable}
            onChange={(e) => setDraft((d) => ({ ...d, securityMeasures: e.target.value }))}
            rows={2}
            className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5 disabled:bg-gray-50 disabled:text-gray-500"
          />
        </div>

        <div className="border-t border-gray-100 pt-3">
          <label className="flex items-center gap-2 text-xs font-medium text-gray-500">
            <input
              name="requiresAipd"
              type="checkbox"
              checked={draft.requiresAipd}
              disabled={!editable}
              onChange={(e) => setDraft((d) => ({ ...d, requiresAipd: e.target.checked }))}
              className="rounded border-gray-300"
            />
            Ce traitement nécessite une analyse d&apos;impact (AIPD)
          </label>
          <p className="text-xs text-gray-400 pl-6 mt-1">
            Décision juridique du client — cochez si le traitement présente un risque élevé pour les
            personnes concernées (art. 35 RGPD). La publication sera bloquée tant que l&apos;AIPD
            n&apos;est pas validée.
          </p>
        </div>

        <div className="border-t border-gray-100 pt-3">
          <label className="flex items-center gap-2 text-xs font-medium text-gray-500 mb-2">
            <input
              name="crossBorderTransfer"
              type="checkbox"
              checked={draft.crossBorderTransfer}
              disabled={!editable}
              onChange={(e) => setDraft((d) => ({ ...d, crossBorderTransfer: e.target.checked }))}
              className="rounded border-gray-300"
            />
            Transfert de données hors Union européenne
          </label>
          {draft.crossBorderTransfer && (
            <div className="space-y-2 pl-6">
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Pays destinataires (séparés par des virgules)</label>
                <input
                  value={draft.transferCountries}
                  disabled={!editable}
                  onChange={(e) => setDraft((d) => ({ ...d, transferCountries: e.target.value }))}
                  className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5 disabled:bg-gray-50 disabled:text-gray-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Garanties encadrant le transfert</label>
                <textarea
                  value={draft.transferSafeguards}
                  disabled={!editable}
                  onChange={(e) => setDraft((d) => ({ ...d, transferSafeguards: e.target.value }))}
                  rows={2}
                  className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5 disabled:bg-gray-50 disabled:text-gray-500"
                />
              </div>
            </div>
          )}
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
          {current.status === "DRAFT" && (
            <button
              onClick={() => save({ status: "ACTIVE" })}
              disabled={saving}
              className="text-sm bg-blue-600 text-white px-3 py-1.5 rounded-md font-medium disabled:opacity-50"
            >
              Publier
            </button>
          )}
          {current.status === "ACTIVE" && (
            <button
              onClick={() => save({ status: "ARCHIVED" })}
              disabled={saving}
              className="text-sm bg-gray-500 text-white px-3 py-1.5 rounded-md font-medium disabled:opacity-50"
            >
              Archiver
            </button>
          )}
          {current.status === "DRAFT" && (
            <button
              onClick={remove}
              disabled={saving}
              className="text-sm text-red-600 px-3 py-1.5 font-medium disabled:opacity-50"
            >
              Supprimer le brouillon
            </button>
          )}
        </div>
      )}
    </div>
  );
}
