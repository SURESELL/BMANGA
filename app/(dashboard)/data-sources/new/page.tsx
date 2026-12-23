"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Database } from "lucide-react";
import Link from "next/link";

const ORIGINS = [
  { value: "INTERNAL", label: "Interne (document déjà détenu)" },
  { value: "EXTERNAL", label: "Externe (déposé par un tiers habilité)" },
  { value: "WEB", label: "Web (référence publiée)" },
];

export default function DataSourceNewPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const fd = new FormData(e.currentTarget);
    const file = fd.get("file");
    const body = {
      origin: fd.get("origin"),
      reference: fd.get("reference"),
      url: (fd.get("url") as string) || undefined,
      licence: (fd.get("licence") as string) || undefined,
      perimeter: (fd.get("perimeter") as string) || undefined,
    };

    try {
      const res = await fetch("/api/data-sources", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(typeof data?.error === "string" ? data.error : "Erreur lors du dépôt");
        setLoading(false);
        return;
      }

      if (file instanceof File && file.size > 0) {
        const fileFd = new FormData();
        fileFd.set("file", file);
        const fileRes = await fetch(`/api/data-sources/${data.id}/file`, { method: "POST", body: fileFd });
        if (!fileRes.ok) {
          const fileData = await fileRes.json().catch(() => null);
          // La source existe déjà : on continue vers sa page, où le dépôt du
          // fichier peut être retenté, plutôt que de perdre la saisie.
          setError(typeof fileData?.error === "string" ? `Source créée, mais ${fileData.error.toLowerCase()}` : "Source créée, mais le dépôt du fichier a échoué.");
        }
      }

      router.push(`/data-sources/${data.id}`);
      router.refresh();
    } catch {
      setError("Erreur réseau");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/data-sources" className="text-gray-500 hover:text-gray-700 transition-colors">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Déposer une source</h1>
          <p className="text-sm text-gray-500 mt-0.5">La source est mise en quarantaine jusqu&apos;à levée explicite</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="bg-white border border-gray-200 rounded-xl p-6 space-y-5">
        <div className="flex items-center gap-2 mb-2">
          <Database className="w-5 h-5 text-sky-600" />
          <span className="font-medium text-gray-900">Identification de la source</span>
        </div>

        {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg p-3">{error}</div>}

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Origine</label>
          <select name="origin" required className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm">
            {ORIGINS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Référence</label>
          <input
            name="reference"
            required
            placeholder="Ex: Code du travail - Art. L.4121-1"
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">URL (facultatif)</label>
          <input name="url" type="url" placeholder="https://..." className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Fichier (facultatif)</label>
          <input
            name="file"
            type="file"
            accept=".pdf,.doc,.docx,.txt,.md,.csv,.html,.jpg,.jpeg,.png,.webp,.gif"
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm file:mr-3 file:py-1 file:px-2 file:rounded-md file:border-0 file:bg-gray-100 file:text-sm"
          />
          <p className="text-xs text-gray-500 mt-1">PDF, Word (.docx), image, texte — 20 Mo maximum.</p>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Licence</label>
            <input name="licence" placeholder="Ex: Licence ouverte" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Périmètre</label>
            <input name="perimeter" placeholder="Ex: France" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full bg-[#145B8C] text-white py-2.5 rounded-lg text-sm font-medium hover:bg-[#0B1F33] transition-colors disabled:opacity-50"
        >
          {loading ? "Dépôt en cours..." : "Déposer la source"}
        </button>
      </form>
    </div>
  );
}
