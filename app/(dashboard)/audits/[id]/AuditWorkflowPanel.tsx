"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, Play } from "lucide-react";

/**
 * Démarrage d'un audit : impose la déclaration d'absence de conflit
 * d'intérêt de l'auditeur avant d'autoriser la transition PLANNED →
 * IN_PROGRESS (voir app/api/audits/[id]/route.ts, PATCH, qui refuse sinon
 * avec 409) — PRE-F07 du cahier des charges PREUVIA 360. La déclaration est
 * une attestation personnelle : seul l'auditeur désigné peut la faire (voir
 * app/api/audits/[id]/declare-no-conflict/route.ts, qui le vérifie aussi
 * côté serveur).
 */
export function AuditWorkflowPanel({
  auditId,
  status,
  conflictOfInterestDeclared,
  hasAssignedAuditor,
  isAssignedAuditor,
}: {
  auditId: string;
  status: string;
  conflictOfInterestDeclared: boolean;
  hasAssignedAuditor: boolean;
  isAssignedAuditor: boolean;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function declareNoConflict() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/audits/${auditId}/declare-no-conflict`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) setError(data.error ?? "Échec de la déclaration.");
      else router.refresh();
    } catch {
      setError("Erreur réseau.");
    } finally {
      setLoading(false);
    }
  }

  async function startAudit() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/audits/${auditId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "IN_PROGRESS", startedAt: new Date().toISOString() }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error ?? "Échec du démarrage.");
      else router.refresh();
    } catch {
      setError("Erreur réseau.");
    } finally {
      setLoading(false);
    }
  }

  if (status !== "PLANNED") return null;

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-3">
      <div className="flex items-start gap-2">
        <ShieldCheck className={`w-4 h-4 shrink-0 mt-0.5 ${conflictOfInterestDeclared ? "text-green-600" : "text-gray-400"}`} />
        <p className="text-sm text-gray-700">
          {conflictOfInterestDeclared
            ? "L'auditeur a déclaré n'avoir aucun conflit d'intérêt sur cet audit."
            : !hasAssignedAuditor
            ? "Aucun auditeur n'est assigné à cet audit — assignez-en un avant de pouvoir démarrer."
            : isAssignedAuditor
            ? "Avant de démarrer, déclarez l'absence de conflit d'intérêt (ex : ne pas auditer votre propre périmètre de responsabilité)."
            : "Seul l'auditeur désigné pour cet audit peut déclarer l'absence de conflit d'intérêt."}
        </p>
      </div>
      <div className="flex gap-3 flex-wrap">
        {!conflictOfInterestDeclared && hasAssignedAuditor && isAssignedAuditor && (
          <button
            onClick={declareNoConflict}
            disabled={loading}
            className="flex items-center gap-2 border border-[#145B8C] text-[#145B8C] px-4 py-2.5 rounded-lg text-sm font-medium hover:bg-[#145B8C]/5 transition-colors disabled:opacity-60"
          >
            <ShieldCheck className="w-4 h-4" /> Déclarer l&apos;absence de conflit d&apos;intérêt
          </button>
        )}
        <button
          onClick={startAudit}
          disabled={loading || !conflictOfInterestDeclared}
          title={!conflictOfInterestDeclared ? "Déclaration requise avant de démarrer" : undefined}
          className="flex items-center gap-2 bg-[#145B8C] text-white px-4 py-2.5 rounded-lg text-sm font-medium hover:bg-[#16304f] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Play className="w-4 h-4" /> Démarrer l&apos;audit
        </button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
