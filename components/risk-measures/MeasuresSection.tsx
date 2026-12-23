"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { measureProgress } from "@/lib/risk-measures";
import { MeasureProgressBars } from "./MeasureProgressBars";
import { MeasureRow } from "./MeasureRow";
import { callApi, inputClass, primaryButton, type ActionPlanDTO, type MeasureDTO, type UserOption } from "./shared";

export function MeasuresSection({
  riskId,
  initialMeasures,
  users,
  availablePlans,
  canUpdate,
  canValidate,
  canDelete,
}: {
  riskId: string;
  initialMeasures: MeasureDTO[];
  users: UserOption[];
  availablePlans: ActionPlanDTO[];
  canUpdate: boolean;
  canValidate: boolean;
  canDelete: boolean;
}) {
  const router = useRouter();
  const [measures, setMeasures] = useState(initialMeasures);
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const res = await callApi<MeasureDTO>(`/api/risks/${riskId}/measures`, "POST", { description });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setError(null);
    setDescription("");
    setMeasures((list) => [...list, res.data]);
  }

  return (
    <section className="space-y-5 rounded-xl border border-gray-200 bg-white p-6 shadow">
      <h2 className="text-lg font-semibold text-[#145B8C]">Mesures de prévention</h2>
      <MeasureProgressBars progress={measureProgress(measures)} />

      {measures.length === 0 && <p className="text-sm text-gray-400">Aucune mesure de prévention structurée.</p>}
      <div className="space-y-4">
        {measures.map((m) => (
          <MeasureRow
            key={m.id}
            measure={m}
            users={users}
            availablePlans={availablePlans}
            permissions={{ canUpdate, canValidate, canDelete }}
            onSaved={(patch) => {
              setMeasures((list) => list.map((x) => (x.id === patch.id ? { ...x, ...patch } : x)));
              // Plans d'action et cotations affichés ailleurs sur la fiche.
              router.refresh();
            }}
            onDeleted={(id) => {
              setMeasures((list) => list.filter((x) => x.id !== id));
              router.refresh();
            }}
          />
        ))}
      </div>

      {canUpdate && (
        <form onSubmit={(e) => void add(e)} className="flex flex-col gap-3 border-t border-gray-100 pt-4 sm:flex-row sm:items-end">
          <label className="block flex-1 text-xs font-medium text-gray-600">
            Nouvelle mesure
            <input
              type="text"
              required
              minLength={2}
              maxLength={2000}
              placeholder="Ex : Installer un garde-corps sur la mezzanine"
              className={inputClass}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <button type="submit" className={primaryButton}>
            Ajouter la mesure
          </button>
        </form>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}
