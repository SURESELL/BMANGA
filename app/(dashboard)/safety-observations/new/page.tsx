"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";

const CATEGORY_OPTIONS = [
  { value: "UNSAFE_CONDITION", label: "Condition dangereuse" },
  { value: "UNSAFE_BEHAVIOR", label: "Comportement à risque" },
  { value: "NEAR_MISS", label: "Presque-accident" },
  { value: "SUGGESTION", label: "Suggestion d'amélioration" },
  { value: "OTHER", label: "Autre" },
];

export default function NewSafetyObservationPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [anonymous, setAnonymous] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const fd = new FormData(e.currentTarget);
    const body = {
      description: fd.get("description"),
      category: fd.get("category"),
      location: (fd.get("location") as string) || undefined,
      anonymous,
    };

    try {
      const res = await fetch("/api/safety-observations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = await res.json();
        setError(data.error?.message ?? data.error ?? "Erreur lors de l'envoi");
      } else {
        router.push("/safety-observations");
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
        <Link href="/safety-observations" className="text-gray-500 hover:text-gray-700 transition-colors">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Signaler une situation</h1>
          <p className="text-sm text-gray-500 mt-0.5">Pas besoin d&apos;un accident ou d&apos;un presque-accident pour signaler un risque</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="bg-white border border-gray-200 rounded-xl p-6 space-y-5">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Que se passe-t-il ? <span className="text-red-500">*</span></label>
          <textarea name="description" required rows={3} minLength={5} placeholder="Décrivez la situation observée" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]" />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Catégorie</label>
          <select name="category" defaultValue="OTHER" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]">
            {CATEGORY_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Lieu</label>
          <input name="location" placeholder="Ex : entrepôt, quai 3..." className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]" />
        </div>

        <label className="flex items-start gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} className="mt-0.5 rounded border-gray-300" />
          <span>
            Signaler anonymement
            <span className="block text-xs text-gray-400 mt-0.5">Votre identité ne sera enregistrée nulle part, y compris pour le responsable qui traite ce signalement.</span>
          </span>
        </label>

        {error && <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-red-700">{error}</div>}

        <div className="flex gap-3 pt-2">
          <button type="submit" disabled={loading} className="flex-1 bg-[#145B8C] text-white py-2.5 rounded-lg text-sm font-medium hover:bg-[#0B1F33] transition-colors disabled:opacity-60">
            {loading ? "Envoi..." : "Envoyer le signalement"}
          </button>
          <Link href="/safety-observations" className="px-6 py-2.5 border border-gray-300 text-gray-700 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors">
            Annuler
          </Link>
        </div>
      </form>
    </div>
  );
}
