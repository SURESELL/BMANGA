"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, GraduationCap } from "lucide-react";
import Link from "next/link";

export default function NewSkillPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const fd = new FormData(e.currentTarget);
    const validityMonths = fd.get("validityMonths") as string;

    const body: Record<string, unknown> = {
      name: fd.get("name"),
      category: fd.get("category") || undefined,
      description: fd.get("description") || undefined,
      requiresValidator: fd.get("requiresValidator") === "on",
      ...(validityMonths ? { validityMonths: Number(validityMonths) } : {}),
    };

    try {
      const res = await fetch("/api/skills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const data = await res.json();
        setError(data.error?.message ?? data.error ?? "Erreur lors de la création");
      } else {
        router.push("/skills");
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
        <Link href="/skills" className="text-gray-500 hover:text-gray-700 transition-colors">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Nouvelle compétence</h1>
          <p className="text-sm text-gray-500 mt-0.5">Ajouter une compétence ou une habilitation au catalogue</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="bg-white border border-gray-200 rounded-xl p-6 space-y-5">
        <div className="flex items-center gap-2 mb-2">
          <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center">
            <GraduationCap className="w-4 h-4 text-[#145B8C]" />
          </div>
          <p className="text-sm font-medium text-gray-700">Informations générales</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Nom <span className="text-red-500">*</span>
            </label>
            <input
              name="name"
              required
              placeholder="Ex: CACES R486 Catégorie B, Habilitation électrique B1V"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C] focus:border-transparent"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Catégorie</label>
            <input
              name="category"
              placeholder="Ex: Habilitation électrique, CACES"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Validité (mois)</label>
            <input
              name="validityMonths"
              type="number"
              min="1"
              placeholder="Ex: 60 (laisser vide si sans expiration)"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
            <textarea
              name="description"
              rows={3}
              placeholder="Précisions sur cette compétence ou habilitation"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]"
            />
          </div>

          <div className="md:col-span-2 flex items-start gap-2 bg-blue-50 border border-blue-200 rounded-lg p-3">
            <input name="requiresValidator" type="checkbox" id="requiresValidator" className="mt-0.5" />
            <label htmlFor="requiresValidator" className="text-sm text-blue-800">
              Nécessite une validation par une personne distincte du déclarant (ex : habilitation réglementaire).
              Tant que non validée, elle apparaît &quot;En attente&quot;.
            </label>
          </div>
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <div className="flex justify-end gap-3 pt-2">
          <Link href="/skills" className="px-4 py-2.5 rounded-lg text-sm font-medium text-gray-600 hover:bg-gray-50 transition-colors">
            Annuler
          </Link>
          <button
            type="submit"
            disabled={loading}
            className="bg-[#145B8C] text-white px-5 py-2.5 rounded-lg text-sm font-medium hover:bg-[#0B1F33] transition-colors disabled:opacity-60"
          >
            {loading ? "Création..." : "Créer la compétence"}
          </button>
        </div>
      </form>
    </div>
  );
}
