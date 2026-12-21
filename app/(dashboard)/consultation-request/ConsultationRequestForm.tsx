"use client";

import { useState } from "react";

interface ExistingRequest {
  id: string;
  status: "PENDING" | "CONFIRMED" | "DECLINED" | "CANCELLED";
  meetingMode: "VIDEO" | "PHONE" | "ON_SITE";
  scheduledAt: string | null;
  declineReason: string | null;
  createdAt: string;
}

const MODE_LABELS: Record<string, string> = { VIDEO: "Visio", PHONE: "Téléphone", ON_SITE: "Évaluation sur place" };
const STATUS_LABELS: Record<string, string> = {
  PENDING: "En attente de confirmation",
  CONFIRMED: "Confirmé",
  DECLINED: "Décliné",
  CANCELLED: "Annulé",
};

const MIN_DURATION_MINUTES = 120;

export function ConsultationRequestForm({ existingRequests }: { existingRequests: ExistingRequest[] }) {
  const [meetingMode, setMeetingMode] = useState<"VIDEO" | "PHONE" | "ON_SITE">("VIDEO");
  const [slots, setSlots] = useState<string[]>([""]);
  const [durationMinutes, setDurationMinutes] = useState(MIN_DURATION_MINUTES);
  const [context, setContext] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  const hasOpenRequest = existingRequests.some((r) => r.status === "PENDING" || r.status === "CONFIRMED");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    const filledSlots = slots.map((s) => s.trim()).filter(Boolean);
    if (filledSlots.length === 0) {
      setError("Proposez au moins un créneau.");
      return;
    }
    if (durationMinutes < MIN_DURATION_MINUTES) {
      setError(`La durée minimale d'intervention est de ${MIN_DURATION_MINUTES} minutes (2h).`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/consultation-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          meetingMode,
          proposedSlots: filledSlots.map((s) => new Date(s).toISOString()),
          durationMinutes,
          context: context.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Erreur lors de l'envoi de la demande.");
        return;
      }
      setSent(true);
    } catch {
      setError("Erreur réseau.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {existingRequests.length > 0 && (
        <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-2">
          <p className="text-xs font-medium text-gray-500">Historique de vos demandes</p>
          {existingRequests.map((r) => (
            <div key={r.id} className="text-sm text-gray-700 flex items-center justify-between">
              <span>{MODE_LABELS[r.meetingMode]} — {new Date(r.createdAt).toLocaleDateString("fr-FR")}</span>
              <span className="text-xs text-gray-500">
                {STATUS_LABELS[r.status]}
                {r.status === "CONFIRMED" && r.scheduledAt ? ` (${new Date(r.scheduledAt).toLocaleString("fr-FR")})` : ""}
                {r.status === "DECLINED" && r.declineReason ? ` — ${r.declineReason}` : ""}
              </span>
            </div>
          ))}
        </div>
      )}

      {sent ? (
        <div className="bg-green-50 border border-green-300 rounded-xl p-5 text-sm text-green-800">
          Votre demande a été envoyée. Votre consultant confirmera la date définitive prochainement.
        </div>
      ) : hasOpenRequest ? (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-5 text-sm text-amber-800">
          Vous avez déjà une demande en attente ou confirmée — attendez sa réponse avant d&apos;en soumettre une nouvelle.
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="bg-white border border-gray-200 rounded-xl p-6 space-y-5">
          {error && <div className="bg-red-50 border border-red-300 rounded-lg p-3 text-sm text-red-700">{error}</div>}

          <div>
            <label className="text-sm font-medium text-gray-700 block mb-2">Mode de réunion</label>
            <div className="flex gap-2">
              {(["VIDEO", "PHONE", "ON_SITE"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setMeetingMode(mode)}
                  className={`text-sm px-4 py-2 rounded-lg border ${
                    meetingMode === mode ? "bg-[#145B8C] text-white border-[#145B8C]" : "border-gray-300 text-gray-700"
                  }`}
                >
                  {MODE_LABELS[mode]}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-sm font-medium text-gray-700 block mb-2">Créneaux proposés</label>
            <div className="space-y-2">
              {slots.map((slot, i) => (
                <input
                  key={i}
                  type="datetime-local"
                  value={slot}
                  onChange={(e) => setSlots((prev) => prev.map((s, idx) => (idx === i ? e.target.value : s)))}
                  className="border border-gray-300 rounded-lg px-3 py-2 text-sm w-full"
                />
              ))}
            </div>
            {slots.length < 3 && (
              <button
                type="button"
                onClick={() => setSlots((prev) => [...prev, ""])}
                className="text-xs text-[#145B8C] hover:underline mt-2"
              >
                + Ajouter un créneau de repli
              </button>
            )}
          </div>

          <div>
            <label className="text-sm font-medium text-gray-700 block mb-2">
              Durée (minutes, {MIN_DURATION_MINUTES} min minimum)
            </label>
            <input
              type="number"
              min={MIN_DURATION_MINUTES}
              step={30}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value))}
              className="border border-gray-300 rounded-lg px-3 py-2 text-sm w-40"
            />
          </div>

          <div>
            <label className="text-sm font-medium text-gray-700 block mb-2">Contexte / besoin (optionnel)</label>
            <textarea
              value={context}
              onChange={(e) => setContext(e.target.value)}
              rows={3}
              className="border border-gray-300 rounded-lg px-3 py-2 text-sm w-full"
            />
          </div>

          <p className="text-xs text-gray-500">
            Les frais varient selon le mode d&apos;intervention choisi et seront confirmés par le consultant lors de la validation de votre demande.
          </p>

          <button
            type="submit"
            disabled={submitting}
            className="bg-[#145B8C] text-white text-sm px-5 py-2.5 rounded-lg disabled:opacity-50"
          >
            {submitting ? "Envoi..." : "Envoyer la demande"}
          </button>
        </form>
      )}
    </div>
  );
}
