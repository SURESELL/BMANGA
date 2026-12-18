"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";

export function ValidateWorkerSkillButton({
  workerSkillId,
  disabled,
  disabledReason,
}: {
  workerSkillId: string;
  disabled?: boolean;
  disabledReason?: string;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function validate() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/worker-skills/${workerSkillId}/validate`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) setError(data.error ?? "Échec de la validation.");
      else router.refresh();
    } catch {
      setError("Erreur réseau.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="inline-flex flex-col items-end gap-1">
      <button
        onClick={validate}
        disabled={disabled || loading}
        title={disabled ? disabledReason : undefined}
        className="flex items-center gap-1.5 border border-[#145B8C] text-[#145B8C] px-3 py-1.5 rounded-lg text-xs font-medium hover:bg-[#145B8C]/5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
      >
        <ShieldCheck className="w-3.5 h-3.5" /> Valider
      </button>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
