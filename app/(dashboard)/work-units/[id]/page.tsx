"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";

interface WorkUnitDetail {
  id: string;
  name: string;
  description: string | null;
  employeeCount: number | null;
  siteId: string | null;
  site: { id: string; name: string } | null;
  createdAt: string;
  _count: { risks: number };
}

export default function WorkUnitDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [workUnit, setWorkUnit] = useState<WorkUnitDetail | null>(null);
  const [sites, setSites] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: "", siteId: "", employeeCount: "", description: "" });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch(`/api/work-units/${id}`)
      .then((r) => r.json())
      .then((data) => {
        if (data.error) { setError(data.error); return; }
        setWorkUnit(data);
        setForm({
          name: data.name ?? "",
          siteId: data.siteId ?? "",
          employeeCount: data.employeeCount != null ? String(data.employeeCount) : "",
          description: data.description ?? "",
        });
      })
      .catch(() => setError("Erreur réseau"))
      .finally(() => setLoading(false));

    fetch("/api/sites")
      .then((r) => r.json())
      .then((data) => setSites(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, [id]);

  async function handleSave() {
    setSaving(true);
    const res = await fetch(`/api/work-units/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: form.name,
        siteId: form.siteId || null,
        employeeCount: form.employeeCount === "" ? null : Number(form.employeeCount),
        description: form.description,
      }),
    });
    const data = await res.json();
    if (!res.ok) { alert(data.error ?? "Erreur lors de la sauvegarde"); }
    else {
      setWorkUnit((w) => (w ? { ...w, ...data, site: sites.find((s) => s.id === data.siteId) ?? null } : w));
      setEditing(false);
    }
    setSaving(false);
  }

  async function handleDelete() {
    if (!confirm("Supprimer cette unité de travail ?")) return;
    const res = await fetch(`/api/work-units/${id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) { alert(data.error ?? "Erreur lors de la suppression"); return; }
    router.push("/work-units");
  }

  if (loading) return <div className="max-w-3xl mx-auto py-10 px-4 text-gray-400">Chargement…</div>;
  if (error) return <div className="max-w-3xl mx-auto py-10 px-4 text-red-500">{error}</div>;
  if (!workUnit) return null;

  return (
    <div className="max-w-3xl mx-auto py-10 px-4">
      <div className="mb-6 flex items-center justify-between">
        <Link href="/work-units" className="text-sm text-[#145B8C] hover:underline">← Retour aux unités de travail</Link>
        <div className="flex gap-2">
          {!editing && (
            <button
              onClick={() => setEditing(true)}
              className="rounded-lg bg-[#145B8C] text-white px-4 py-2 text-sm font-semibold hover:bg-[#162d4a] transition"
            >
              Modifier
            </button>
          )}
          <button
            onClick={handleDelete}
            className="rounded-lg border border-red-300 text-red-600 px-4 py-2 text-sm font-semibold hover:bg-red-50 transition"
          >
            Supprimer
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow border border-gray-200 p-6 mb-6">
        <h1 className="text-2xl font-bold text-[#145B8C] mb-4">{workUnit.name}</h1>

        {editing ? (
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Nom</label>
              <input
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Site</label>
              <select
                value={form.siteId}
                onChange={(e) => setForm((f) => ({ ...f, siteId: e.target.value }))}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]"
              >
                <option value="">Aucun site</option>
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Effectif</label>
              <input
                type="number"
                min="0"
                value={form.employeeCount}
                onChange={(e) => setForm((f) => ({ ...f, employeeCount: e.target.value }))}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
              <textarea
                rows={3}
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]"
              />
            </div>
            <div className="flex gap-2 pt-2">
              <button
                onClick={handleSave}
                disabled={saving}
                className="rounded-lg bg-[#145B8C] text-white px-4 py-2 text-sm font-semibold hover:bg-[#162d4a] transition disabled:opacity-50"
              >
                {saving ? "Enregistrement…" : "Enregistrer"}
              </button>
              <button
                onClick={() => setEditing(false)}
                className="rounded-lg border border-gray-300 text-gray-600 px-4 py-2 text-sm font-semibold hover:bg-gray-50 transition"
              >
                Annuler
              </button>
            </div>
          </div>
        ) : (
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
            <div>
              <dt className="text-gray-500">Site</dt>
              <dd className="font-medium text-gray-800">{workUnit.site?.name ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-gray-500">Effectif</dt>
              <dd className="font-medium text-gray-800">{workUnit.employeeCount ?? "—"}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-gray-500">Description</dt>
              <dd className="font-medium text-gray-800">{workUnit.description ?? "—"}</dd>
            </div>
          </dl>
        )}
      </div>

      <div className="bg-white rounded-xl shadow border border-gray-200 p-5 text-center max-w-xs">
        <div className="text-3xl font-bold text-[#145B8C]">{workUnit._count.risks}</div>
        <div className="text-sm text-gray-500 mt-1">Risque{workUnit._count.risks !== 1 ? "s" : ""} lié{workUnit._count.risks !== 1 ? "s" : ""}</div>
      </div>
    </div>
  );
}
