"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Camera } from "lucide-react";

export function ComputeSnapshotButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function compute() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/analytics/snapshot", { method: "POST" });
      const data = await res.json();
      if (!res.ok) setError(data.error ?? "Échec du calcul.");
      else router.refresh();
    } catch {
      setError("Erreur réseau.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        onClick={compute}
        disabled={loading}
        className="flex items-center gap-2 border border-[#145B8C] text-[#145B8C] px-3 py-2 rounded-lg text-sm font-medium hover:bg-[#145B8C]/5 transition-colors disabled:opacity-60"
      >
        <Camera className="w-4 h-4" /> {loading ? "Calcul..." : "Figer un instantané du mois"}
      </button>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
