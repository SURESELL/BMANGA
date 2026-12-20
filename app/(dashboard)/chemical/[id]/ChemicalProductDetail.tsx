"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatDate } from "@/lib/utils";

interface SafetyDataSheetDTO {
  id: string;
  version: number;
  fileUrl: string;
  issueDate: string | null;
  language: string;
  publishedAt: string;
  supersededAt: string | null;
}

interface ExposureAssessmentDTO {
  id: string;
  assessmentDate: string;
  exposureRoute: string;
  exposedWorkersCount: number | null;
  controlMeasures: string | null;
  riskLevel: string;
  notes: string | null;
  assessedByName: string | null;
}

interface SubstitutionReviewDTO {
  id: string;
  reviewDate: string;
  alternativesConsidered: string | null;
  conclusion: string;
  substituteProduct: string | null;
  justification: string | null;
  reviewedByName: string | null;
}

interface ChemicalProductDTO {
  id: string;
  name: string;
  casNumber: string | null;
  supplier: string | null;
  physicalState: string;
  hazardStatements: string[];
  quantity: number | null;
  quantityUnit: string | null;
  storageLocation: string | null;
  status: string;
  siteName: string | null;
  safetyDataSheets: SafetyDataSheetDTO[];
  exposureAssessments: ExposureAssessmentDTO[];
  substitutionReviews: SubstitutionReviewDTO[];
}

const STATUS_LABELS: Record<string, { label: string; bg: string; color: string }> = {
  ACTIVE: { label: "En usage", bg: "bg-green-100", color: "text-green-700" },
  SUBSTITUTED: { label: "Substitué", bg: "bg-blue-100", color: "text-blue-700" },
  WITHDRAWN: { label: "Retiré", bg: "bg-gray-100", color: "text-gray-500" },
};

const EXPOSURE_ROUTE_LABELS: Record<string, string> = {
  INHALATION: "Inhalation",
  SKIN_CONTACT: "Contact cutané",
  INGESTION: "Ingestion",
  EYE_CONTACT: "Contact oculaire",
  OTHER: "Autre",
};

const RISK_LEVEL_LABELS: Record<string, { label: string; color: string }> = {
  LOW: { label: "Faible", color: "text-green-700 bg-green-100" },
  MEDIUM: { label: "Moyen", color: "text-orange-700 bg-orange-100" },
  HIGH: { label: "Élevé", color: "text-red-700 bg-red-100" },
};

const CONCLUSION_LABELS: Record<string, { label: string; color: string }> = {
  NOT_POSSIBLE: { label: "Substitution impossible", color: "text-gray-600 bg-gray-100" },
  PLANNED: { label: "Substitution planifiée", color: "text-orange-700 bg-orange-100" },
  SUBSTITUTED: { label: "Substitué", color: "text-green-700 bg-green-100" },
};

export function ChemicalProductDetail({
  product,
  canManage,
  canValidate,
}: {
  product: ChemicalProductDTO;
  canManage: boolean;
  canValidate: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const [fdsUrl, setFdsUrl] = useState("");
  const [fdsIssueDate, setFdsIssueDate] = useState("");

  const [assessmentRoute, setAssessmentRoute] = useState("OTHER");
  const [assessmentRisk, setAssessmentRisk] = useState("MEDIUM");
  const [assessmentWorkers, setAssessmentWorkers] = useState("");
  const [assessmentMeasures, setAssessmentMeasures] = useState("");

  const [reviewConclusion, setReviewConclusion] = useState("NOT_POSSIBLE");
  const [reviewAlternatives, setReviewAlternatives] = useState("");
  const [reviewSubstitute, setReviewSubstitute] = useState("");
  const [reviewJustification, setReviewJustification] = useState("");

  const status = STATUS_LABELS[product.status] ?? STATUS_LABELS.ACTIVE;
  const currentFds = product.safetyDataSheets.find((s) => s.supersededAt === null) ?? null;
  const hasConfirmedSubstitution = product.substitutionReviews.some((r) => r.conclusion === "SUBSTITUTED");

  async function publishFds() {
    setError("");
    setSaving(true);
    try {
      const res = await fetch(`/api/chemical-products/${product.id}/safety-data-sheets`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileUrl: fdsUrl,
          issueDate: fdsIssueDate ? new Date(fdsIssueDate).toISOString() : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Erreur au dépôt de la FDS.");
      setFdsUrl("");
      setFdsIssueDate("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur inconnue.");
    } finally {
      setSaving(false);
    }
  }

  async function addAssessment() {
    setError("");
    setSaving(true);
    try {
      const res = await fetch(`/api/chemical-products/${product.id}/exposure-assessments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          exposureRoute: assessmentRoute,
          riskLevel: assessmentRisk,
          exposedWorkersCount: assessmentWorkers ? Number(assessmentWorkers) : undefined,
          controlMeasures: assessmentMeasures || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Erreur à l'ajout de l'évaluation.");
      setAssessmentWorkers("");
      setAssessmentMeasures("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur inconnue.");
    } finally {
      setSaving(false);
    }
  }

  async function addReview() {
    setError("");
    setSaving(true);
    try {
      const res = await fetch(`/api/chemical-products/${product.id}/substitution-reviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conclusion: reviewConclusion,
          alternativesConsidered: reviewAlternatives || undefined,
          substituteProduct: reviewSubstitute || undefined,
          justification: reviewJustification || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Erreur à l'ajout de la revue.");
      setReviewConclusion("NOT_POSSIBLE");
      setReviewAlternatives("");
      setReviewSubstitute("");
      setReviewJustification("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur inconnue.");
    } finally {
      setSaving(false);
    }
  }

  async function setStatus(nextStatus: string) {
    setError("");
    setSaving(true);
    try {
      const res = await fetch(`/api/chemical-products/${product.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Erreur lors du changement de statut.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur inconnue.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2 flex-wrap">
          <h1 className="text-2xl font-bold text-gray-900">{product.name}</h1>
          <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${status.bg} ${status.color}`}>{status.label}</span>
        </div>
        <p className="text-sm text-gray-500 mt-1">
          {product.casNumber ? `N° CAS ${product.casNumber}` : "N° CAS non renseigné"}
          {product.supplier ? ` · ${product.supplier}` : ""}
          {product.siteName ? ` · ${product.siteName}` : ""}
        </p>
        {product.hazardStatements.length > 0 && (
          <p className="text-xs text-gray-400 mt-1">Mentions de danger : {product.hazardStatements.join(", ")}</p>
        )}
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {canManage && product.status === "ACTIVE" && (
        <div className="flex gap-2">
          {canValidate && (
            <button
              onClick={() => setStatus("SUBSTITUTED")}
              disabled={saving || !hasConfirmedSubstitution}
              title={!hasConfirmedSubstitution ? "Nécessite une revue de substitution ayant conclu à une substitution effective." : undefined}
              className="text-sm bg-blue-600 text-white px-3 py-1.5 rounded-md font-medium disabled:opacity-50"
            >
              Marquer substitué
            </button>
          )}
          <button
            onClick={() => setStatus("WITHDRAWN")}
            disabled={saving}
            className="text-sm border border-gray-300 text-gray-700 px-3 py-1.5 rounded-md font-medium disabled:opacity-50"
          >
            Retirer le produit
          </button>
        </div>
      )}

      {/* FDS */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-gray-900">Fiches de données de sécurité (FDS)</h2>
        {canManage && (
          <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-3">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">URL du fichier FDS</label>
              <input
                value={fdsUrl}
                onChange={(e) => setFdsUrl(e.target.value)}
                placeholder="https://..."
                className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Date d&apos;émission de la fiche</label>
              <input
                type="date"
                value={fdsIssueDate}
                onChange={(e) => setFdsIssueDate(e.target.value)}
                className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5"
              />
            </div>
            <button
              onClick={publishFds}
              disabled={saving || !fdsUrl}
              className="text-sm bg-blue-600 text-white px-3 py-1.5 rounded-md font-medium disabled:opacity-50"
            >
              Déposer la version {currentFds ? currentFds.version + 1 : 1}
            </button>
          </div>
        )}
        <div className="bg-white border border-gray-200 rounded-xl divide-y divide-gray-100">
          {product.safetyDataSheets.length === 0 && (
            <p className="text-sm text-gray-500 p-5">Aucune FDS déposée pour ce produit.</p>
          )}
          {product.safetyDataSheets.map((sheet) => (
            <div key={sheet.id} className="p-4 flex items-center justify-between flex-wrap gap-2">
              <div>
                <a href={sheet.fileUrl} target="_blank" rel="noreferrer" className="text-sm font-medium text-blue-700 hover:underline">
                  Version {sheet.version}
                </a>
                <p className="text-xs text-gray-400">
                  Déposée le {formatDate(sheet.publishedAt)}
                  {sheet.issueDate ? ` · émise le ${formatDate(sheet.issueDate)}` : ""}
                </p>
              </div>
              {sheet.supersededAt === null ? (
                <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-green-100 text-green-700">En vigueur</span>
              ) : (
                <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-gray-100 text-gray-500">Remplacée</span>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Exposure assessments */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-gray-900">Évaluations d&apos;exposition</h2>
        {canManage && (
          <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Voie d&apos;exposition</label>
                <select value={assessmentRoute} onChange={(e) => setAssessmentRoute(e.target.value)} className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5 bg-white">
                  {Object.entries(EXPOSURE_ROUTE_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Niveau de risque</label>
                <select value={assessmentRisk} onChange={(e) => setAssessmentRisk(e.target.value)} className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5 bg-white">
                  {Object.entries(RISK_LEVEL_LABELS).map(([value, meta]) => (
                    <option key={value} value={value}>{meta.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-500 mb-1">Salariés exposés</label>
                <input
                  type="number"
                  min="0"
                  value={assessmentWorkers}
                  onChange={(e) => setAssessmentWorkers(e.target.value)}
                  className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Mesures de maîtrise</label>
              <textarea
                value={assessmentMeasures}
                onChange={(e) => setAssessmentMeasures(e.target.value)}
                rows={2}
                className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5"
              />
            </div>
            <button
              onClick={addAssessment}
              disabled={saving}
              className="text-sm bg-blue-600 text-white px-3 py-1.5 rounded-md font-medium disabled:opacity-50"
            >
              Ajouter l&apos;évaluation
            </button>
          </div>
        )}
        <div className="bg-white border border-gray-200 rounded-xl divide-y divide-gray-100">
          {product.exposureAssessments.length === 0 && (
            <p className="text-sm text-gray-500 p-5">Aucune évaluation d&apos;exposition enregistrée.</p>
          )}
          {product.exposureAssessments.map((a) => {
            const risk = RISK_LEVEL_LABELS[a.riskLevel] ?? RISK_LEVEL_LABELS.MEDIUM;
            return (
              <div key={a.id} className="p-4 space-y-1">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="text-sm font-medium text-gray-900">{EXPOSURE_ROUTE_LABELS[a.exposureRoute] ?? a.exposureRoute}</span>
                  <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${risk.color}`}>{risk.label}</span>
                </div>
                <p className="text-xs text-gray-400">
                  {formatDate(a.assessmentDate)}
                  {a.assessedByName ? ` · ${a.assessedByName}` : ""}
                  {a.exposedWorkersCount !== null ? ` · ${a.exposedWorkersCount} salarié(s) exposé(s)` : ""}
                </p>
                {a.controlMeasures && <p className="text-sm text-gray-600">{a.controlMeasures}</p>}
              </div>
            );
          })}
        </div>
      </section>

      {/* Substitution reviews */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-gray-900">Revues de substitution</h2>
        {canManage && (
          <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-3">
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Conclusion</label>
              <select
                value={reviewConclusion}
                onChange={(e) => setReviewConclusion(e.target.value)}
                className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5 bg-white"
              >
                {Object.entries(CONCLUSION_LABELS).map(([value, meta]) => (
                  <option key={value} value={value} disabled={value === "SUBSTITUTED" && !canValidate}>
                    {meta.label}{value === "SUBSTITUTED" && !canValidate ? " (réservé)" : ""}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Alternatives envisagées</label>
              <textarea
                value={reviewAlternatives}
                onChange={(e) => setReviewAlternatives(e.target.value)}
                rows={2}
                className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Produit de substitution</label>
              <input
                value={reviewSubstitute}
                onChange={(e) => setReviewSubstitute(e.target.value)}
                className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">Justification</label>
              <textarea
                value={reviewJustification}
                onChange={(e) => setReviewJustification(e.target.value)}
                rows={2}
                className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5"
              />
            </div>
            <button
              onClick={addReview}
              disabled={saving}
              className="text-sm bg-blue-600 text-white px-3 py-1.5 rounded-md font-medium disabled:opacity-50"
            >
              Ajouter la revue
            </button>
          </div>
        )}
        <div className="bg-white border border-gray-200 rounded-xl divide-y divide-gray-100">
          {product.substitutionReviews.length === 0 && (
            <p className="text-sm text-gray-500 p-5">Aucune revue de substitution enregistrée.</p>
          )}
          {product.substitutionReviews.map((r) => {
            const conclusion = CONCLUSION_LABELS[r.conclusion] ?? CONCLUSION_LABELS.NOT_POSSIBLE;
            return (
              <div key={r.id} className="p-4 space-y-1">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${conclusion.color}`}>{conclusion.label}</span>
                  <span className="text-xs text-gray-400">
                    {formatDate(r.reviewDate)}{r.reviewedByName ? ` · ${r.reviewedByName}` : ""}
                  </span>
                </div>
                {r.substituteProduct && <p className="text-sm text-gray-700">Produit envisagé : {r.substituteProduct}</p>}
                {r.alternativesConsidered && <p className="text-sm text-gray-600">{r.alternativesConsidered}</p>}
                {r.justification && <p className="text-xs text-gray-500">{r.justification}</p>}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
