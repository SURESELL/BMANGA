"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { cn } from "@/lib/utils";

interface WorkUnitFormData {
  name: string;
  siteId: string;
  employeeCount: string;
  description: string;
}

export default function NewWorkUnitPage() {
  const router = useRouter();

  const [sites, setSites] = useState<{ id: string; name: string }[]>([]);
  const [form, setForm] = useState<WorkUnitFormData>({
    name: "",
    siteId: "",
    employeeCount: "",
    description: "",
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/sites")
      .then((r) => r.json())
      .then((data) => setSites(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, []);

  function handleChange(e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const payload: Record<string, unknown> = { name: form.name };
      if (form.siteId) payload.siteId = form.siteId;
      if (form.employeeCount) payload.employeeCount = Number(form.employeeCount);
      if (form.description) payload.description = form.description;

      const res = await fetch("/api/work-units", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error ?? "Erreur lors de la création");
      }

      router.push("/work-units");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur inconnue");
    } finally {
      setLoading(false);
    }
  }

  const inputClass = cn(
    "w-full rounded-lg border border-gray-300 px-4 py-2.5 text-sm",
    "focus:outline-none focus:ring-2 focus:ring-[#145B8C] focus:border-transparent",
    "transition"
  );

  return (
    <div className="max-w-xl mx-auto py-10 px-4">
      <div className="mb-6">
        <Link href="/work-units" className="text-sm text-[#145B8C] hover:underline flex items-center gap-1">
          ← Retour aux unités de travail
        </Link>
      </div>

      <div className="bg-white rounded-xl shadow border border-gray-200 p-8">
        <h1 className="text-2xl font-bold text-[#145B8C] mb-2">Nouvelle unité de travail</h1>
        <p className="text-gray-500 text-sm mb-8">
          Une unité de travail regroupe les postes exposés à des risques similaires (atelier, service, équipe...).
        </p>

        {error && (
          <div className="mb-6 rounded-md bg-red-50 border border-red-200 text-red-700 px-4 py-3 text-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="name" className="block text-sm font-medium text-gray-700 mb-1">
              Nom de l&apos;unité <span className="text-red-500">*</span>
            </label>
            <input
              id="name"
              name="name"
              type="text"
              required
              value={form.name}
              onChange={handleChange}
              placeholder="Ex : Atelier production, Accueil, Logistique..."
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="siteId" className="block text-sm font-medium text-gray-700 mb-1">
              Site
            </label>
            <select id="siteId" name="siteId" value={form.siteId} onChange={handleChange} className={inputClass}>
              <option value="">Aucun site</option>
              {sites.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="employeeCount" className="block text-sm font-medium text-gray-700 mb-1">
              Effectif
            </label>
            <input
              id="employeeCount"
              name="employeeCount"
              type="number"
              min="0"
              value={form.employeeCount}
              onChange={handleChange}
              placeholder="12"
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="description" className="block text-sm font-medium text-gray-700 mb-1">
              Description
            </label>
            <textarea
              id="description"
              name="description"
              rows={3}
              value={form.description}
              onChange={handleChange}
              placeholder="Activités, horaires particuliers..."
              className={inputClass}
            />
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="submit"
              disabled={loading}
              className={cn(
                "flex-1 bg-[#145B8C] text-white rounded-lg px-6 py-2.5 text-sm font-semibold",
                "hover:bg-[#162d4a] transition",
                "disabled:opacity-60 disabled:cursor-not-allowed"
              )}
            >
              {loading ? "Création en cours..." : "Créer l'unité de travail"}
            </button>
            <Link
              href="/work-units"
              className={cn(
                "flex-1 text-center rounded-lg border border-gray-300 px-6 py-2.5 text-sm font-semibold text-gray-700",
                "hover:bg-gray-50 transition"
              )}
            >
              Annuler
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}
