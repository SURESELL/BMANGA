"use client";

import { AlertTriangle, RotateCw } from "lucide-react";
import { useEffect } from "react";

export default function DashboardError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex flex-col items-center justify-center h-full min-h-[50vh] text-center px-4">
      <div className="w-14 h-14 rounded-full bg-red-50 flex items-center justify-center mb-4">
        <AlertTriangle className="w-7 h-7 text-red-500" />
      </div>
      <h2 className="text-lg font-semibold text-gray-900">Une erreur est survenue</h2>
      <p className="text-sm text-gray-500 mt-1 max-w-md">
        Cette page n&apos;a pas pu s&apos;afficher correctement. Vous pouvez réessayer, ou revenir au tableau de bord
        si le problème persiste.
      </p>
      <div className="flex items-center gap-3 mt-6">
        <button
          type="button"
          onClick={reset}
          className="flex items-center gap-2 bg-[#145B8C] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-[#0B1F33] transition-colors"
        >
          <RotateCw className="w-4 h-4" /> Réessayer
        </button>
        <a
          href="/dashboard"
          className="px-4 py-2 rounded-lg text-sm font-medium text-gray-700 border border-gray-300 hover:bg-gray-50 transition-colors"
        >
          Retour au tableau de bord
        </a>
      </div>
    </div>
  );
}
