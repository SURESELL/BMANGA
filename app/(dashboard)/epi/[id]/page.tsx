"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { formatDate } from "@/lib/utils";

interface EPIResource {
  resourceType: "epi" | "verification";
  id: string;
  name: string;
  category?: string;
  equipment?: string;
  standard?: string;
  quantity?: number;
  assignedTo?: string | null;
  assignedDate?: string | null;
  expiryDate?: string | null;
  nextControlDate?: string | null;
  frequency?: string;
  lastVerifiedAt?: string | null;
  nextVerificationAt?: string | null;
  result?: string | null;
  status?: string;
  verifiedBy?: string | null;
  notes?: string | null;
}

const EPI_CATEGORIES = [
  "Protection de la tête (casque)", "Protection des yeux et du visage",
  "Protection de l'ouïe", "Protection des voies respiratoires",
  "Protection des mains et des bras", "Protection des pieds",
  "Protection du corps (vêtements)", "Protection contre les chutes",
  "Gilets de haute visibilité", "Autre",
];

const FREQUENCIES = [
  "Mensuelle", "Trimestrielle", "Semestrielle", "Annuelle",
  "Tous les 2 ans", "Tous les 3 ans", "Tous les 5 ans", "Autre",
];

const STATUSES = ["DRAFT", "TODO", "IN_PROGRESS", "DONE", "OVERDUE", "CANCELED"];

function toDateInputValue(date: string | null | undefined): string {
  return date ? date.slice(0, 10) : "";
}

function isExpired(date: string | null | undefined): boolean {
  if (!date) return false;
  return new Date(date) < new Date();
}

function StatusBadge({ label, color }: { label: string; color: string }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${color}`}>
      {label}
    </span>
  );
}

export default function EPIDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [resource, setResource] = useState<EPIResource | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [form, setForm] = useState<Record<string, string>>({});

  useEffect(() => {
    fetch(`/api/epi/${id}`)
      .then((r) => r.json())
      .then((data) => {
        if (data.error) { setError(data.error); return; }
        setResource(data);
      })
      .catch(() => setError("Erreur réseau"))
      .finally(() => setLoading(false));
  }, [id]);

  function startEditing() {
    if (!resource) return;
    setForm(
      resource.resourceType === "epi"
        ? {
            name: resource.name ?? "",
            category: resource.category ?? "",
            standard: resource.standard ?? "",
            quantity: String(resource.quantity ?? 0),
            assignedTo: resource.assignedTo ?? "",
            expiryDate: toDateInputValue(resource.expiryDate),
            nextControlDate: toDateInputValue(resource.nextControlDate),
            notes: resource.notes ?? "",
          }
        : {
            name: resource.name ?? "",
            equipment: resource.equipment ?? "",
            frequency: resource.frequency ?? "",
            status: resource.status ?? "TODO",
            verifiedBy: resource.verifiedBy ?? "",
            result: resource.result ?? "",
            lastVerifiedAt: toDateInputValue(resource.lastVerifiedAt),
            nextVerificationAt: toDateInputValue(resource.nextVerificationAt),
            notes: resource.notes ?? "",
          }
    );
    setSaveError("");
    setEditing(true);
  }

  async function handleSave() {
    if (!resource) return;
    setSaving(true);
    setSaveError("");

    const isEPIResource = resource.resourceType === "epi";
    const body: Record<string, unknown> = { resourceType: resource.resourceType, name: form.name, notes: form.notes || null };

    if (isEPIResource) {
      body.category = form.category;
      body.standard = form.standard || null;
      body.quantity = Number(form.quantity || 0);
      body.assignedTo = form.assignedTo || null;
      body.expiryDate = form.expiryDate ? new Date(form.expiryDate).toISOString() : null;
      body.nextControlDate = form.nextControlDate ? new Date(form.nextControlDate).toISOString() : null;
    } else {
      body.equipment = form.equipment;
      body.frequency = form.frequency;
      body.status = form.status;
      body.verifiedBy = form.verifiedBy || null;
      body.result = form.result || null;
      body.lastVerifiedAt = form.lastVerifiedAt ? new Date(form.lastVerifiedAt).toISOString() : null;
      body.nextVerificationAt = form.nextVerificationAt ? new Date(form.nextVerificationAt).toISOString() : null;
    }

    try {
      const res = await fetch(`/api/epi/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setSaveError(data.error?.message ?? data.error ?? "Erreur lors de la sauvegarde");
        return;
      }
      setResource(data);
      setEditing(false);
    } catch {
      setSaveError("Erreur réseau");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <div className="max-w-3xl mx-auto py-10 px-4 text-gray-400">Chargement…</div>;
  if (error) return <div className="max-w-3xl mx-auto py-10 px-4 text-red-500">{error}</div>;
  if (!resource) return null;

  const isEPI = resource.resourceType === "epi";
  const expired = isExpired(isEPI ? resource.expiryDate : resource.nextVerificationAt);

  return (
    <div className="max-w-3xl mx-auto py-10 px-4">
      <div className="mb-6 flex items-center justify-between">
        <Link href="/epi" className="text-sm text-[#145B8C] hover:underline">← Retour</Link>
        {!editing && (
          <button
            onClick={startEditing}
            className="rounded-lg bg-[#145B8C] text-white px-4 py-2 text-sm font-semibold hover:bg-[#162d4a] transition"
          >
            Modifier
          </button>
        )}
      </div>

      <div className="bg-white rounded-xl shadow border border-gray-200 p-6">
        <div className="flex items-start justify-between mb-6">
          <div>
            <p className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-1">
              {isEPI ? "Équipement de Protection Individuelle" : "Vérification Périodique"}
            </p>
            <h1 className="text-2xl font-bold text-[#145B8C]">{resource.name}</h1>
          </div>
          <div className="flex flex-col items-end gap-2">
            {isEPI && resource.category && (
              <StatusBadge label={resource.category} color="bg-blue-100 text-blue-700" />
            )}
            {expired && (
              <StatusBadge label="Expiré" color="bg-red-100 text-red-700" />
            )}
            {resource.status && !expired && (
              <StatusBadge
                label={resource.status}
                color={
                  resource.status === "DONE"
                    ? "bg-green-100 text-green-700"
                    : resource.status === "IN_PROGRESS"
                    ? "bg-yellow-100 text-yellow-700"
                    : "bg-gray-100 text-gray-600"
                }
              />
            )}
          </div>
        </div>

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

            {isEPI ? (
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Catégorie</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C] bg-white"
                  >
                    {!EPI_CATEGORIES.includes(form.category) && form.category && (
                      <option value={form.category}>{form.category}</option>
                    )}
                    {EPI_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Norme applicable</label>
                  <input
                    value={form.standard}
                    onChange={(e) => setForm((f) => ({ ...f, standard: e.target.value }))}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Quantité</label>
                  <input
                    type="number"
                    min="0"
                    value={form.quantity}
                    onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Attribué à</label>
                  <input
                    value={form.assignedTo}
                    onChange={(e) => setForm((f) => ({ ...f, assignedTo: e.target.value }))}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Date d&apos;expiration</label>
                  <input
                    type="date"
                    value={form.expiryDate}
                    onChange={(e) => setForm((f) => ({ ...f, expiryDate: e.target.value }))}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Prochain contrôle</label>
                  <input
                    type="date"
                    value={form.nextControlDate}
                    onChange={(e) => setForm((f) => ({ ...f, nextControlDate: e.target.value }))}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2">
                  <label className="block text-sm font-medium text-gray-700 mb-1">Équipement / Installation</label>
                  <input
                    value={form.equipment}
                    onChange={(e) => setForm((f) => ({ ...f, equipment: e.target.value }))}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Fréquence</label>
                  <select
                    value={form.frequency}
                    onChange={(e) => setForm((f) => ({ ...f, frequency: e.target.value }))}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C] bg-white"
                  >
                    {!FREQUENCIES.includes(form.frequency) && form.frequency && (
                      <option value={form.frequency}>{form.frequency}</option>
                    )}
                    {FREQUENCIES.map((f) => (
                      <option key={f} value={f}>{f}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Statut</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C] bg-white"
                  >
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Organisme / Vérificateur</label>
                  <input
                    value={form.verifiedBy}
                    onChange={(e) => setForm((f) => ({ ...f, verifiedBy: e.target.value }))}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Résultat</label>
                  <input
                    value={form.result}
                    onChange={(e) => setForm((f) => ({ ...f, result: e.target.value }))}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Dernière vérification</label>
                  <input
                    type="date"
                    value={form.lastVerifiedAt}
                    onChange={(e) => setForm((f) => ({ ...f, lastVerifiedAt: e.target.value }))}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Prochaine vérification</label>
                  <input
                    type="date"
                    value={form.nextVerificationAt}
                    onChange={(e) => setForm((f) => ({ ...f, nextVerificationAt: e.target.value }))}
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Notes</label>
              <textarea
                rows={3}
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C] resize-none"
              />
            </div>

            {saveError && (
              <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-red-700">{saveError}</div>
            )}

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
        ) : isEPI ? (
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm">
            <div>
              <dt className="text-gray-500">Norme</dt>
              <dd className="font-medium text-gray-800">{resource.standard ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-gray-500">Quantité</dt>
              <dd className="font-medium text-gray-800">{resource.quantity ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-gray-500">Attribué à</dt>
              <dd className="font-medium text-gray-800">{resource.assignedTo ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-gray-500">Date d&apos;attribution</dt>
              <dd className="font-medium text-gray-800">{formatDate(resource.assignedDate)}</dd>
            </div>
            <div>
              <dt className="text-gray-500">Date d&apos;expiration</dt>
              <dd className={`font-medium ${expired ? "text-red-600" : "text-gray-800"}`}>
                {formatDate(resource.expiryDate)}
              </dd>
            </div>
            <div>
              <dt className="text-gray-500">Prochain contrôle</dt>
              <dd className="font-medium text-gray-800">{formatDate(resource.nextControlDate)}</dd>
            </div>
          </dl>
        ) : (
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm">
            <div>
              <dt className="text-gray-500">Équipement</dt>
              <dd className="font-medium text-gray-800">{resource.equipment ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-gray-500">Fréquence</dt>
              <dd className="font-medium text-gray-800">{resource.frequency ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-gray-500">Dernière vérification</dt>
              <dd className="font-medium text-gray-800">{formatDate(resource.lastVerifiedAt)}</dd>
            </div>
            <div>
              <dt className="text-gray-500">Prochaine vérification</dt>
              <dd className={`font-medium ${expired ? "text-red-600" : "text-gray-800"}`}>
                {formatDate(resource.nextVerificationAt)}
              </dd>
            </div>
            <div>
              <dt className="text-gray-500">Résultat</dt>
              <dd className="font-medium text-gray-800">{resource.result ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-gray-500">Vérifié par</dt>
              <dd className="font-medium text-gray-800">{resource.verifiedBy ?? "—"}</dd>
            </div>
          </dl>
        )}

        {!editing && resource.notes && (
          <div className="mt-6 border-t border-gray-100 pt-4">
            <dt className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-1">Notes</dt>
            <dd className="text-sm text-gray-700 whitespace-pre-wrap">{resource.notes}</dd>
          </div>
        )}
      </div>
    </div>
  );
}
