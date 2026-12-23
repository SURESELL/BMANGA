"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  DUE_DATE_TYPE_LABELS,
  MEASURE_STATUS_LABELS,
  canBulkReview,
  effectiveRiskLevel,
  isUrgentMeasure,
  type DueDateType,
  type MeasureReviewStatusLike,
} from "@/lib/risk-measures";
import { RISK_LEVELS } from "@/types";
import { MeasureStatusBadges } from "./MeasureStatusBadges";
import {
  callApi,
  inputClass,
  labelClass,
  primaryButton,
  secondaryButton,
  toDueDateType,
  type MeasureDTO,
  type UserOption,
} from "./shared";

interface BulkPreview {
  eligible: { id: string; description: string; riskDescription: string; from: MeasureReviewStatusLike; losesVerifiedEfficacy: boolean }[];
  unchanged: string[];
  excluded: { id: string; description: string | null; reason: string }[];
}

const EMPTY_FORM = {
  completionJustification: "",
  verificationRequired: false,
  naJustification: "",
  naReviewDate: "",
  ownerId: "",
  dueDate: "",
  dueDateType: "RECOMMENDED" as DueDateType,
};

/** Liste des mesures filtrées, avec sélection multiple et traitement groupé. */
export function MeasuresReview({
  measures,
  users,
  canUpdate,
}: {
  measures: MeasureDTO[];
  users: UserOption[];
  canUpdate: boolean;
}) {
  const router = useRouter();
  const [selection, setSelection] = useState<string[]>([]);
  const [target, setTarget] = useState<MeasureReviewStatusLike | "">("");
  const [form, setForm] = useState(EMPTY_FORM);
  const [preview, setPreview] = useState<BulkPreview | null>(null);
  const [message, setMessage] = useState<{ kind: "error" | "info"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Une mesure masquée par un filtre ne doit jamais être traitée à l'insu de
  // l'utilisateur : seules les lignes visibles comptent.
  const selected = measures.filter((m) => selection.includes(m.id));

  // Tout changement invalide l'aperçu : on ne confirme que ce qu'on a vu.
  function changeSelection(ids: string[]) {
    setSelection(ids);
    setPreview(null);
    setMessage(null);
  }
  function changeForm(patch: Partial<typeof EMPTY_FORM>) {
    setForm((f) => ({ ...f, ...patch }));
    setPreview(null);
  }

  function payload(ids: string[], dryRun: boolean) {
    return {
      ids,
      dryRun,
      reviewStatus: target,
      ...(target === "DONE"
        ? { completionJustification: form.completionJustification, verificationRequired: form.verificationRequired }
        : {}),
      ...(target === "NOT_APPLICABLE"
        ? { naJustification: form.naJustification, naReviewDate: form.naReviewDate || undefined }
        : {}),
      ...(target === "TODO"
        ? { actionPlan: { ownerId: form.ownerId, dueDate: form.dueDate || null, dueDateType: form.dueDateType } }
        : {}),
    };
  }

  async function requestPreview() {
    setBusy(true);
    setMessage(null);
    const res = await callApi<BulkPreview>("/api/risk-measures/bulk", "POST", payload(selected.map((m) => m.id), true));
    setBusy(false);
    if (res.ok) setPreview(res.data);
    else {
      setPreview(null);
      setMessage({ kind: "error", text: res.error });
    }
  }

  async function confirm() {
    if (!preview) return;
    setBusy(true);
    const res = await callApi<{ updated: string[] }>(
      "/api/risk-measures/bulk",
      "POST",
      payload(preview.eligible.map((m) => m.id), false),
    );
    setBusy(false);
    setPreview(null);
    if (!res.ok) {
      setMessage({ kind: "error", text: res.error });
      return;
    }
    setSelection([]);
    setTarget("");
    setForm(EMPTY_FORM);
    setMessage({ kind: "info", text: `${res.data.updated.length} mesure(s) mise(s) à jour.` });
    router.refresh();
  }

  const blocked = target ? selected.filter((m) => !canBulkReview(effectiveRiskLevel(m.risk), target).allowed) : [];

  return (
    <div className="space-y-4">
      {canUpdate && (
        <section aria-label="Traitement groupé" className="space-y-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-end gap-4">
            <p className="text-sm font-semibold text-gray-700">{selected.length} mesure(s) sélectionnée(s)</p>
            <label className={labelClass}>
              État à appliquer
              <select
                className={inputClass}
                value={target}
                onChange={(e) => {
                  setTarget(e.target.value as MeasureReviewStatusLike | "");
                  setPreview(null);
                  setMessage(null);
                }}
              >
                <option value="">— Choisir —</option>
                {Object.entries(MEASURE_STATUS_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className={primaryButton}
              disabled={busy || !target || selected.length === 0}
              onClick={() => void requestPreview()}
            >
              Aperçu
            </button>
          </div>

          {target === "DONE" && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <label className={labelClass}>
                Justificatif commun *
                <textarea
                  rows={2}
                  className={inputClass}
                  value={form.completionJustification}
                  onChange={(e) => changeForm({ completionJustification: e.target.value })}
                />
              </label>
              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  checked={form.verificationRequired}
                  onChange={(e) => changeForm({ verificationRequired: e.target.checked })}
                />
                Une vérification reste nécessaire
              </label>
            </div>
          )}
          {target === "NOT_APPLICABLE" && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <label className={labelClass}>
                Justification commune *
                <textarea
                  rows={2}
                  className={inputClass}
                  value={form.naJustification}
                  onChange={(e) => changeForm({ naJustification: e.target.value })}
                />
              </label>
              <label className={labelClass}>
                Date de réexamen *
                <input
                  type="date"
                  className={inputClass}
                  value={form.naReviewDate}
                  onChange={(e) => changeForm({ naReviewDate: e.target.value })}
                />
              </label>
            </div>
          )}
          {target === "TODO" && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <label className={labelClass}>
                Pilote commun
                <select className={inputClass} value={form.ownerId} onChange={(e) => changeForm({ ownerId: e.target.value })}>
                  <option value="">— Non affecté —</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name ?? "Utilisateur sans nom"}
                    </option>
                  ))}
                </select>
              </label>
              <label className={labelClass}>
                Échéance commune
                <input
                  type="date"
                  className={inputClass}
                  value={form.dueDate}
                  onChange={(e) => changeForm({ dueDate: e.target.value })}
                />
              </label>
              <label className={labelClass}>
                Nature de l&apos;échéance
                <select
                  className={inputClass}
                  value={form.dueDateType}
                  onChange={(e) => changeForm({ dueDateType: toDueDateType(e.target.value) })}
                >
                  {Object.entries(DUE_DATE_TYPE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <p className="text-xs text-gray-500 md:col-span-3">
                Une action est créée par mesure ; sa priorité est proposée selon le niveau du risque.
              </p>
            </div>
          )}

          {blocked.length > 0 && !preview && (
            <p className="text-sm text-red-700">
              {blocked.length} mesure(s) sur risque critique seront refusées : elles se décident individuellement.
            </p>
          )}

          {preview && (
            <div role="region" aria-label="Aperçu du traitement groupé" className="space-y-3 rounded-lg bg-gray-50 p-4 text-sm">
              {preview.excluded.length > 0 && (
                <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-red-800">
                  <p className="font-semibold">{preview.excluded.length} mesure(s) refusée(s)</p>
                  <ul className="mt-1 list-disc pl-5">
                    {preview.excluded.map((m) => (
                      <li key={m.id}>
                        {m.description ?? m.id} — {m.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div>
                <p className="font-semibold text-gray-700">{preview.eligible.length} mesure(s) seront modifiées</p>
                <ul className="mt-1 list-disc pl-5 text-gray-700">
                  {preview.eligible.map((m) => (
                    <li key={m.id}>
                      {m.description} ({m.riskDescription}) : {MEASURE_STATUS_LABELS[m.from]} →{" "}
                      {target && MEASURE_STATUS_LABELS[target]}
                      {m.losesVerifiedEfficacy && (
                        <strong className="text-red-700"> — l&apos;efficacité vérifiée sera perdue</strong>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
              {preview.unchanged.length > 0 && (
                <p className="text-gray-500">{preview.unchanged.length} mesure(s) déjà dans cet état, laissées telles quelles.</p>
              )}
              <div className="flex gap-3">
                {preview.eligible.length > 0 && (
                  <button type="button" disabled={busy} className={primaryButton} onClick={() => void confirm()}>
                    Confirmer pour {preview.eligible.length} mesure(s)
                  </button>
                )}
                <button type="button" className={secondaryButton} onClick={() => setPreview(null)}>
                  Fermer l&apos;aperçu
                </button>
              </div>
            </div>
          )}
          {message && (
            <p
              role={message.kind === "error" ? "alert" : "status"}
              className={`text-sm ${message.kind === "error" ? "text-red-700" : "text-green-700"}`}
            >
              {message.text}
            </p>
          )}
        </section>
      )}

      <div className="overflow-x-auto rounded-xl border border-gray-100 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="border-b border-gray-100 bg-gray-50 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
            <tr>
              {canUpdate && (
                <th className="px-4 py-3">
                  <input
                    type="checkbox"
                    aria-label="Tout sélectionner"
                    checked={measures.length > 0 && selected.length === measures.length}
                    onChange={(e) => changeSelection(e.target.checked ? measures.map((m) => m.id) : [])}
                  />
                </th>
              )}
              <th className="px-4 py-3">Risque</th>
              <th className="px-4 py-3">Niveau</th>
              <th className="px-4 py-3">Mesure</th>
              <th className="px-4 py-3">État</th>
              <th className="px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {measures.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-12 text-center text-gray-400">
                  Aucune mesure ne correspond à ces filtres.
                </td>
              </tr>
            )}
            {measures.map((m) => {
              const level = RISK_LEVELS[effectiveRiskLevel(m.risk)];
              return (
                <tr key={m.id} className={isUrgentMeasure(m) ? "bg-red-50" : ""}>
                  {canUpdate && (
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        aria-label={`Sélectionner : ${m.description}`}
                        checked={selection.includes(m.id)}
                        onChange={(e) =>
                          changeSelection(e.target.checked ? [...selection, m.id] : selection.filter((id) => id !== m.id))
                        }
                      />
                    </td>
                  )}
                  <td className="px-4 py-3 text-gray-700">
                    {m.risk.hazardDescription}
                    {m.risk.workUnit && <span className="block text-xs text-gray-400">{m.risk.workUnit.name}</span>}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${level.bg} ${level.color}`}>
                      {level.label}
                    </span>
                  </td>
                  <td className="max-w-md px-4 py-3 text-gray-800">{m.description}</td>
                  <td className="px-4 py-3">
                    <MeasureStatusBadges measure={m} />
                  </td>
                  <td className="px-4 py-3">
                    <Link href={`/risks/${m.riskId}`} className="font-medium text-[#145B8C] hover:underline">
                      Examiner
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
