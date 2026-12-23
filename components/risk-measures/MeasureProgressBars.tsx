import type { MeasureProgress } from "@/lib/risk-measures";

/**
 * Deux indicateurs séparés : une revue terminée ne signifie pas que le risque
 * est maîtrisé, ils ne sont donc jamais fusionnés en un seul pourcentage.
 */
export function MeasureProgressBars({ progress }: { progress: MeasureProgress }) {
  const { total, reviewed, effective } = progress;
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Indicator
        title="Avancement de la revue"
        hint="Mesures sorties de « À examiner »"
        value={reviewed}
        total={total}
        bar="bg-[#145B8C]"
      />
      <Indicator
        title="Maîtrise effective"
        hint="Mesures dont l'efficacité est vérifiée"
        value={effective}
        total={total}
        bar="bg-green-600"
      />
    </div>
  );
}

function Indicator({
  title,
  hint,
  value,
  total,
  bar,
}: {
  title: string;
  hint: string;
  value: number;
  total: number;
  bar: string;
}) {
  return (
    <div role="group" aria-label={title} className="rounded-xl border border-gray-200 bg-gray-50 p-4">
      <div className="flex items-baseline justify-between">
        <p className="text-sm font-semibold text-gray-700">{title}</p>
        <p className="text-sm font-bold text-gray-800">
          {value} / {total}
        </p>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-gray-200">
        <div className={`h-full ${bar}`} style={{ width: `${total ? (value / total) * 100 : 0}%` }} />
      </div>
      <p className="mt-1.5 text-xs text-gray-500">{hint}</p>
    </div>
  );
}
