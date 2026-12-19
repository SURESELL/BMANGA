"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";

const LEGAL_BASIS_OPTIONS = [
  { value: "", label: "Non renseignée" },
  { value: "CONSENT", label: "Consentement" },
  { value: "CONTRACT", label: "Exécution d'un contrat" },
  { value: "LEGAL_OBLIGATION", label: "Obligation légale" },
  { value: "VITAL_INTEREST", label: "Sauvegarde des intérêts vitaux" },
  { value: "PUBLIC_INTEREST", label: "Mission d'intérêt public" },
  { value: "LEGITIMATE_INTEREST", label: "Intérêt légitime" },
];

export default function NewProcessingActivityPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [crossBorderTransfer, setCrossBorderTransfer] = useState(false);

  function splitList(value: string): string[] {
    return value
      .split(/[,;\n]/)
      .map((v) => v.trim())
      .filter(Boolean);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const fd = new FormData(e.currentTarget);
    const body = {
      name: fd.get("name"),
      purpose: (fd.get("purpose") as string) || undefined,
      legalBasis: (fd.get("legalBasis") as string) || undefined,
      dataSubjectCategories: (fd.get("dataSubjectCategories") as string) || undefined,
      dataCategories: splitList((fd.get("dataCategories") as string) || ""),
      recipients: splitList((fd.get("recipients") as string) || ""),
      retentionPeriod: (fd.get("retentionPeriod") as string) || undefined,
      securityMeasures: (fd.get("securityMeasures") as string) || undefined,
      crossBorderTransfer,
      transferCountries: crossBorderTransfer ? splitList((fd.get("transferCountries") as string) || "") : [],
      transferSafeguards: crossBorderTransfer ? (fd.get("transferSafeguards") as string) || undefined : undefined,
    };

    try {
      const res = await fetch("/api/gdpr/processing-activities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = await res.json();
        setError(data.error?.message ?? data.error ?? "Erreur lors de la création");
      } else {
        const created = await res.json();
        router.push(`/gdpr/register/${created.id}`);
        router.refresh();
      }
    } catch {
      setError("Erreur réseau");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/gdpr/register" className="text-gray-500 hover:text-gray-700 transition-colors">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Nouveau traitement</h1>
          <p className="text-sm text-gray-500 mt-0.5">Création en brouillon — à compléter avant publication</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="bg-white border border-gray-200 rounded-xl p-6 space-y-5">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Nom du traitement <span className="text-red-500">*</span></label>
          <input name="name" required placeholder="Ex : Gestion de la paie" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]" />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Finalité</label>
          <textarea name="purpose" rows={2} placeholder="Pourquoi ce traitement est-il réalisé ?" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]" />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Base légale</label>
          <select name="legalBasis" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]">
            {LEGAL_BASIS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Catégories de personnes concernées</label>
          <input name="dataSubjectCategories" placeholder="Ex : salariés, intérimaires" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]" />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Catégories de données personnelles</label>
          <input name="dataCategories" placeholder="Séparées par des virgules : identité, coordonnées, santé..." className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]" />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Destinataires</label>
          <input name="recipients" placeholder="Séparés par des virgules : service RH, prestataire paie..." className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]" />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Durée de conservation</label>
          <input name="retentionPeriod" placeholder="Ex : 5 ans après la fin du contrat" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]" />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Mesures de sécurité</label>
          <textarea name="securityMeasures" rows={2} placeholder="Chiffrement, contrôle d'accès, sauvegardes..." className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]" />
        </div>

        <div className="border-t border-gray-100 pt-4">
          <label className="flex items-center gap-2 text-sm font-medium text-gray-700 mb-3">
            <input type="checkbox" checked={crossBorderTransfer} onChange={(e) => setCrossBorderTransfer(e.target.checked)} className="rounded border-gray-300" />
            Ce traitement implique un transfert de données hors Union européenne
          </label>
          {crossBorderTransfer && (
            <div className="space-y-3 pl-6">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Pays destinataires <span className="text-red-500">*</span></label>
                <input name="transferCountries" placeholder="Séparés par des virgules" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Garanties encadrant le transfert <span className="text-red-500">*</span></label>
                <textarea name="transferSafeguards" rows={2} placeholder="Ex : clauses contractuelles types de la Commission européenne" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]" />
              </div>
            </div>
          )}
        </div>

        {error && <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-red-700">{error}</div>}

        <div className="flex gap-3 pt-2">
          <button type="submit" disabled={loading} className="flex-1 bg-[#145B8C] text-white py-2.5 rounded-lg text-sm font-medium hover:bg-[#0B1F33] transition-colors disabled:opacity-60">
            {loading ? "Enregistrement..." : "Créer le traitement"}
          </button>
          <Link href="/gdpr/register" className="px-6 py-2.5 border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors">
            Annuler
          </Link>
        </div>
      </form>
    </div>
  );
}
