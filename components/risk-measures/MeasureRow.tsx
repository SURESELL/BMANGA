"use client";

import { useRef, useState } from "react";
import { compressImage } from "@/lib/image-compression-client";
import Link from "next/link";
import {
  DUE_DATE_TYPE_LABELS,
  MEASURE_STATUS_LABELS,
  suggestPriority,
  validateMeasureUpdate,
  type DueDateType,
} from "@/lib/risk-measures";
import { ACTION_STATUS_LABELS } from "@/types";
import { formatDate } from "@/lib/utils";
import { MeasureStatusBadges } from "./MeasureStatusBadges";
import {
  DECISIONS,
  PRIORITY_LABELS,
  callApi,
  inputClass,
  labelClass,
  primaryButton,
  secondaryButton,
  toDateInput,
  toDueDateType,
  type ActionPlanDTO,
  type Decision,
  type MeasureDTO,
  type UserOption,
} from "./shared";

interface Permissions {
  canUpdate: boolean;
  canValidate: boolean;
  canDelete: boolean;
}

type SavedMeasure = MeasureDTO & { residualRiskReset: boolean };

interface PlanForm {
  id: string;
  priority: number;
  priorityReason: string;
  ownerId: string;
  dueDate: string;
  dueDateType: DueDateType;
  budget: string;
  resources: string;
  successCriteria: string;
}

function planToForm(plan: ActionPlanDTO | null, suggestion: { priority: number; reason: string }): PlanForm {
  return {
    id: plan?.id ?? "",
    priority: plan?.priority ?? suggestion.priority,
    priorityReason: plan ? (plan.priorityReason ?? "") : suggestion.reason,
    ownerId: plan?.ownerId ?? "",
    dueDate: toDateInput(plan?.dueDate ?? null),
    dueDateType: toDueDateType(plan?.dueDateType),
    budget: plan?.budget?.toString() ?? "",
    resources: plan?.resources ?? "",
    successCriteria: plan?.successCriteria ?? "",
  };
}

function planPayload(form: Partial<PlanForm>) {
  const { id, budget, dueDate, ...rest } = form;
  return {
    ...rest,
    ...(id ? { id } : {}),
    ...(budget === undefined ? {} : { budget: budget === "" ? null : Number(budget) }),
    ...(dueDate === undefined ? {} : { dueDate: dueDate || null }),
  };
}

function initialForm(m: MeasureDTO) {
  return {
    completedAt: toDateInput(m.completedAt) || new Date().toISOString().slice(0, 10),
    completionJustification: m.completionJustification ?? "",
    verificationRequired: m.verificationRequired,
    efficacyVerified: m.efficacyVerified,
    naJustification: m.naJustification ?? "",
    naReviewDate: toDateInput(m.naReviewDate),
  };
}

export function MeasureRow({
  measure,
  users,
  availablePlans,
  permissions,
  onSaved,
  onDeleted,
}: {
  measure: MeasureDTO;
  users: UserOption[];
  availablePlans: ActionPlanDTO[];
  permissions: Permissions;
  onSaved: (patch: Partial<MeasureDTO> & { id: string }) => void;
  onDeleted: (id: string) => void;
}) {
  const saved = measure.reviewStatus;
  const suggestion = suggestPriority(measure.risk);
  // Aucun choix présélectionné tant que la mesure est "À examiner".
  const [selected, setSelected] = useState<Decision | null>(saved === "TO_REVIEW" ? null : saved);
  const [form, setForm] = useState(() => initialForm(measure));
  const [plan, setPlan] = useState(() => planToForm(measure.actionPlan, suggestion));
  const [comment, setComment] = useState(measure.comment ?? "");
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<{ kind: "error" | "info"; text: string } | null>(null);
  // Enregistrements en file : deux champs modifiés coup sur coup ne doivent
  // pas voir leurs réponses arriver dans le désordre.
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const editingSaved = selected === saved;

  function save(body: Record<string, unknown>): Promise<boolean> {
    const run = async () => {
      const res = await callApi<SavedMeasure>(`/api/risk-measures/${measure.id}`, "PATCH", body);
      if (!res.ok) {
        setMessage({ kind: "error", text: res.error });
        return false;
      }
      setMessage({
        kind: "info",
        text: res.data.residualRiskReset
          ? "Enregistré. Plus aucune efficacité vérifiée : la cotation résiduelle est revenue à la cotation brute."
          : "Enregistré.",
      });
      onSaved(res.data);
      return true;
    };
    const result = queue.current.then(run);
    queue.current = result;
    return result;
  }

  /** Correction d'un champ de l'état déjà enregistré : sauvegarde immédiate. */
  function autosave(body: Record<string, unknown>) {
    if (editingSaved) void save(body);
  }

  function autosavePlan(patch: Partial<PlanForm>) {
    setPlan((p) => ({ ...p, ...patch }));
    autosave({ actionPlan: planPayload(patch) });
  }

  async function submitDecision() {
    if (!selected) return;
    const body =
      selected === "DONE"
        ? {
            completedAt: form.completedAt || undefined,
            completionJustification: form.completionJustification,
            verificationRequired: form.verificationRequired,
            efficacyVerified: form.efficacyVerified,
          }
        : selected === "NOT_APPLICABLE"
          ? { naJustification: form.naJustification, naReviewDate: form.naReviewDate || undefined }
          : {};
    const check = validateMeasureUpdate(saved, {
      reviewStatus: selected,
      completionJustification: form.completionJustification && selected === "DONE" ? form.completionJustification : undefined,
      ...(selected === "NOT_APPLICABLE"
        ? {
            naJustification: form.naJustification,
            naReviewDate: form.naReviewDate ? new Date(form.naReviewDate) : undefined,
          }
        : {}),
    });
    if (!check.allowed) {
      setMessage({ kind: "error", text: check.reason ?? "Champs obligatoires manquants." });
      return;
    }
    await save({
      reviewStatus: selected,
      ...body,
      ...(selected === "TODO" ? { actionPlan: planPayload(plan) } : {}),
    });
  }

  async function cancelDecision() {
    if (await save({ reviewStatus: "TO_REVIEW" })) {
      setSelected(null);
      setForm(initialForm({ ...measure, completedAt: null, completionJustification: null, verificationRequired: false, efficacyVerified: false, naJustification: null, naReviewDate: null }));
    }
  }

  async function addPhoto(file: File) {
    setUploading(true);
    setMessage(null);
    try {
      const compressed = await compressImage(file);
      const body = new FormData();
      body.append("file", compressed);
      const res = await fetch(`/api/risk-measures/${measure.id}/evidences/upload`, { method: "POST", body });
      const data = (await res.json().catch(() => null)) as
        | (MeasureDTO["evidences"][number] & { simulated?: boolean; error?: string })
        | null;
      if (!res.ok || !data) {
        setMessage({ kind: "error", text: data?.error ?? "L'envoi de la photo a échoué." });
        return;
      }
      setMessage({
        kind: "info",
        text: data.simulated
          ? "Photo ajoutée (environnement de test : dépôt simulé, aucun fichier réel stocké)."
          : "Photo ajoutée.",
      });
      onSaved({ id: measure.id, evidences: [...measure.evidences, data] });
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function remove() {
    if (!window.confirm("Supprimer définitivement cette mesure ? Son contenu restera consigné au journal d'audit.")) return;
    const res = await callApi<{ ok: true }>(`/api/risk-measures/${measure.id}`, "DELETE");
    if (res.ok) onDeleted(measure.id);
    else setMessage({ kind: "error", text: res.error });
  }

  return (
    <article aria-label={measure.description} className="rounded-xl border border-gray-200 p-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div className="space-y-1.5">
          <p className="whitespace-pre-wrap text-sm font-medium text-gray-800">{measure.description}</p>
          <MeasureStatusBadges measure={measure} />
        </div>
        <div role="group" aria-label="Décision" className="flex shrink-0 gap-2">
          {DECISIONS.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={selected === d}
              disabled={!permissions.canUpdate}
              onClick={() => {
                setSelected(d);
                setMessage(null);
              }}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                selected === d
                  ? "border-[#145B8C] bg-[#145B8C] text-white"
                  : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
              }`}
            >
              {MEASURE_STATUS_LABELS[d]}
            </button>
          ))}
        </div>
      </div>

      <fieldset disabled={!permissions.canUpdate} className="mt-4 space-y-4">
        {selected === "DONE" && (
          <div className="grid grid-cols-1 gap-4 rounded-lg bg-gray-50 p-4 md:grid-cols-2">
            <label className={labelClass}>
              Date de réalisation
              <input
                type="date"
                className={inputClass}
                value={form.completedAt}
                onChange={(e) => setForm({ ...form, completedAt: e.target.value })}
                onBlur={(e) => {
                  if (e.target.value && e.target.value !== toDateInput(measure.completedAt)) {
                    autosave({ completedAt: e.target.value });
                  }
                }}
              />
            </label>
            <div className="text-xs text-gray-600">
              <p className="font-medium">Auteur</p>
              <p className="mt-2 text-sm text-gray-800">
                {saved === "DONE" ? (measure.completedByUser?.name ?? "—") : "Vous (enregistré à la validation)"}
              </p>
            </div>
            <label className={`${labelClass} md:col-span-2`}>
              Justificatif de réalisation *
              <textarea
                rows={2}
                className={inputClass}
                value={form.completionJustification}
                onChange={(e) => setForm({ ...form, completionJustification: e.target.value })}
                onBlur={(e) => {
                  if (e.target.value !== (measure.completionJustification ?? "")) {
                    autosave({ completionJustification: e.target.value });
                  }
                }}
              />
            </label>
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input
                type="checkbox"
                checked={form.verificationRequired}
                onChange={(e) => {
                  setForm({ ...form, verificationRequired: e.target.checked });
                  autosave({ verificationRequired: e.target.checked });
                }}
              />
              Une vérification reste nécessaire
            </label>
            <div>
              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  checked={form.efficacyVerified}
                  disabled={!permissions.canValidate}
                  onChange={(e) => {
                    setForm({ ...form, efficacyVerified: e.target.checked });
                    autosave({ efficacyVerified: e.target.checked });
                  }}
                />
                Efficacité vérifiée
              </label>
              <p className="mt-1 text-xs text-gray-500">
                {measure.efficacyVerified
                  ? `Vérifiée le ${formatDate(measure.efficacyVerifiedAt)} par ${measure.efficacyVerifiedByUser?.name ?? "—"}.`
                  : permissions.canValidate
                    ? "Condition obligatoire pour abaisser le risque résiduel."
                    : "Réservé au responsable de site ou à l'administrateur."}
              </p>
            </div>
          </div>
        )}

        {selected === "TODO" && (
          <div className="grid grid-cols-1 gap-4 rounded-lg bg-gray-50 p-4 md:grid-cols-2">
            {!measure.actionPlan && availablePlans.length > 0 && (
              <label className={`${labelClass} md:col-span-2`}>
                Action liée
                <select
                  className={inputClass}
                  value={plan.id}
                  onChange={(e) => {
                    const chosen = availablePlans.find((p) => p.id === e.target.value) ?? null;
                    setPlan(planToForm(chosen, suggestion));
                  }}
                >
                  <option value="">Créer une nouvelle action</option>
                  {availablePlans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {measure.actionPlan && (
              <p className="text-sm text-gray-700 md:col-span-2">
                Action liée :{" "}
                <Link href={`/action-plans/${measure.actionPlan.id}`} className="font-medium text-[#145B8C] hover:underline">
                  {measure.actionPlan.title}
                </Link>{" "}
                ({ACTION_STATUS_LABELS[measure.actionPlan.status].label})
              </p>
            )}
            <label className={labelClass}>
              Priorité
              <select
                className={inputClass}
                value={plan.priority}
                onChange={(e) => autosavePlan({ priority: Number(e.target.value) })}
              >
                {Object.entries(PRIORITY_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <PlanText
              label="Motif de la priorité"
              value={plan.priorityReason}
              onCommit={(priorityReason) => autosavePlan({ priorityReason })}
            />
            <label className={labelClass}>
              Pilote
              <select
                className={inputClass}
                value={plan.ownerId}
                onChange={(e) => autosavePlan({ ownerId: e.target.value })}
              >
                <option value="">— Non affecté —</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name ?? "Utilisateur sans nom"}
                  </option>
                ))}
              </select>
              {!plan.ownerId && (
                <span className="mt-1 block text-xs text-red-600">Sans pilote, l&apos;affectation sera signalée manquante.</span>
              )}
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className={labelClass}>
                Échéance
                <input
                  type="date"
                  className={inputClass}
                  value={plan.dueDate}
                  onChange={(e) => setPlan({ ...plan, dueDate: e.target.value })}
                  onBlur={(e) => {
                    if (e.target.value !== toDateInput(measure.actionPlan?.dueDate ?? null)) {
                      // Le type accompagne la date : une date imposée choisie
                      // avant l'échéance n'a pas encore pu être enregistrée.
                      autosavePlan({ dueDate: e.target.value, dueDateType: plan.dueDateType });
                    }
                  }}
                />
              </label>
              <label className={labelClass}>
                Nature de l&apos;échéance
                <select
                  className={inputClass}
                  value={plan.dueDateType}
                  onChange={(e) => autosavePlan({ dueDateType: toDueDateType(e.target.value) })}
                >
                  {Object.entries(DUE_DATE_TYPE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className={labelClass}>
              Coût éventuel (€)
              <input
                type="number"
                min={0}
                step="0.01"
                className={inputClass}
                value={plan.budget}
                onChange={(e) => setPlan({ ...plan, budget: e.target.value })}
                onBlur={(e) => {
                  if (e.target.value !== (measure.actionPlan?.budget?.toString() ?? "")) {
                    autosavePlan({ budget: e.target.value });
                  }
                }}
              />
            </label>
            <PlanText label="Ressources" value={plan.resources} onCommit={(resources) => autosavePlan({ resources })} />
            <PlanText
              label="Critère de réussite"
              value={plan.successCriteria}
              onCommit={(successCriteria) => autosavePlan({ successCriteria })}
            />
          </div>
        )}

        {selected === "NOT_APPLICABLE" && (
          <div className="grid grid-cols-1 gap-4 rounded-lg bg-gray-50 p-4 md:grid-cols-2">
            <label className={`${labelClass} md:col-span-2`}>
              Justification de la non-applicabilité *
              <textarea
                rows={2}
                className={inputClass}
                value={form.naJustification}
                onChange={(e) => setForm({ ...form, naJustification: e.target.value })}
                onBlur={(e) => {
                  if (e.target.value !== (measure.naJustification ?? "")) autosave({ naJustification: e.target.value });
                }}
              />
            </label>
            <label className={labelClass}>
              Date de réexamen *
              <input
                type="date"
                className={inputClass}
                value={form.naReviewDate}
                onChange={(e) => setForm({ ...form, naReviewDate: e.target.value })}
                onBlur={(e) => {
                  if (e.target.value && e.target.value !== toDateInput(measure.naReviewDate)) {
                    autosave({ naReviewDate: e.target.value });
                  }
                }}
              />
            </label>
            {saved === "NOT_APPLICABLE" && (
              <p className="self-end text-xs text-gray-500">
                Décidé le {formatDate(measure.naDecidedAt)} par {measure.naDecidedByUser?.name ?? "—"}.
              </p>
            )}
          </div>
        )}

        {permissions.canUpdate && (
          <div className="flex flex-wrap items-center gap-3">
            {selected && !editingSaved && (
              <button type="button" onClick={() => void submitDecision()} className={primaryButton}>
                Enregistrer « {MEASURE_STATUS_LABELS[selected]} »
              </button>
            )}
            {saved !== "TO_REVIEW" && (
              <button type="button" onClick={() => void cancelDecision()} className={secondaryButton}>
                Annuler la décision (à réexaminer)
              </button>
            )}
            {editingSaved && <span className="text-xs text-gray-500">Corrections enregistrées automatiquement.</span>}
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

        <div className="grid grid-cols-1 gap-4 border-t border-gray-100 pt-4 md:grid-cols-3">
          <label className={labelClass}>
            Présence du danger
            <select
              className={inputClass}
              value={measure.hazardPresent === null ? "" : String(measure.hazardPresent)}
              onChange={(e) => void save({ hazardPresent: e.target.value === "" ? null : e.target.value === "true" })}
            >
              <option value="">Non évaluée</option>
              <option value="true">Danger présent</option>
              <option value="false">Danger absent</option>
            </select>
          </label>
          <label className={labelClass}>
            Commentaire
            <textarea
              rows={1}
              className={inputClass}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              onBlur={(e) => {
                if (e.target.value !== (measure.comment ?? "")) void save({ comment: e.target.value });
              }}
            />
          </label>
          <div>
            <label className={labelClass}>
              Photo
              <span className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={uploading}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void addPhoto(file);
                  }}
                  className={inputClass}
                />
                {uploading && <span className="text-xs text-gray-500">Envoi…</span>}
              </span>
            </label>
            <ul className="mt-1 space-y-0.5 text-xs">
              {measure.evidences.map((ev) => (
                <li key={ev.id} className="truncate">
                  <a
                    href={`/api/risk-measures/${measure.id}/evidences/${ev.id}/view`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#145B8C] hover:underline"
                  >
                    {ev.title}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
        {permissions.canDelete && (
          <button type="button" onClick={() => void remove()} className="text-xs text-red-600 hover:underline">
            Supprimer la mesure
          </button>
        )}
      </fieldset>
    </article>
  );
}

/** Champ texte du plan d'action, validé à la sortie du champ. */
function PlanText({ label, value, onCommit }: { label: string; value: string; onCommit: (value: string) => void }) {
  const [draft, setDraft] = useState(value);
  const [committed, setCommitted] = useState(value);
  // Valeur remplacée de l'extérieur (choix d'une action existante).
  if (value !== committed) {
    setCommitted(value);
    setDraft(value);
  }
  return (
    <label className={labelClass}>
      {label}
      <input
        type="text"
        className={inputClass}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          if (draft !== value) onCommit(draft);
        }}
      />
    </label>
  );
}
