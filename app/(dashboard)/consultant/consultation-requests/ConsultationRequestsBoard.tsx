"use client";

import { useState } from "react";
import { Calendar, Clock, Video, Phone, MapPin } from "lucide-react";

interface ConsultationRequestRow {
  id: string;
  organizationName: string;
  status: "PENDING" | "CONFIRMED" | "DECLINED" | "CANCELLED";
  meetingMode: "VIDEO" | "PHONE" | "ON_SITE";
  proposedSlots: string[];
  durationMinutes: number;
  context: string | null;
  scheduledAt: string | null;
  declineReason: string | null;
  createdAt: string;
}

const MODE_ICONS = { VIDEO: Video, PHONE: Phone, ON_SITE: MapPin };
const MODE_LABELS = { VIDEO: "Visio", PHONE: "Téléphone", ON_SITE: "Évaluation sur place" };

const STATUS_BADGES: Record<string, string> = {
  PENDING: "bg-amber-100 text-amber-700",
  CONFIRMED: "bg-green-100 text-green-700",
  DECLINED: "bg-red-100 text-red-700",
  CANCELLED: "bg-gray-100 text-gray-600",
};

const STATUS_LABELS: Record<string, string> = {
  PENDING: "En attente",
  CONFIRMED: "Confirmé",
  DECLINED: "Décliné",
  CANCELLED: "Annulé",
};

export function ConsultationRequestsBoard({ initialRequests }: { initialRequests: ConsultationRequestRow[] }) {
  const [requests, setRequests] = useState(initialRequests);
  const [respondingId, setRespondingId] = useState<string | null>(null);
  const [scheduledAt, setScheduledAt] = useState<Record<string, string>>({});
  const [declineReason, setDeclineReason] = useState<Record<string, string>>({});
  const [error, setError] = useState("");

  async function respond(id: string, action: "confirm" | "decline") {
    setError("");
    const payload =
      action === "confirm"
        ? { action: "confirm", scheduledAt: scheduledAt[id] ? new Date(scheduledAt[id]).toISOString() : "" }
        : { action: "decline", reason: declineReason[id] || undefined };

    if (action === "confirm" && !scheduledAt[id]) {
      setError("Choisissez une date et heure avant de confirmer.");
      return;
    }

    setRespondingId(id);
    try {
      const res = await fetch(`/api/consultant/consultation-requests/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Erreur lors de la réponse.");
        return;
      }
      setRequests((prev) => prev.map((r) => (r.id === id ? { ...r, ...data } : r)));
    } catch {
      setError("Erreur réseau.");
    } finally {
      setRespondingId(null);
    }
  }

  if (requests.length === 0) {
    return (
      <div className="bg-white border border-gray-200 rounded-xl p-8 text-center text-sm text-gray-400">
        Aucune demande de rendez-vous pour le moment.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && <div className="bg-red-50 border border-red-300 rounded-lg p-3 text-sm text-red-700">{error}</div>}
      {requests.map((r) => {
        const ModeIcon = MODE_ICONS[r.meetingMode];
        return (
          <div key={r.id} className="bg-white border border-gray-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-gray-900">{r.organizationName}</h3>
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_BADGES[r.status]}`}>
                {STATUS_LABELS[r.status]}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-sm text-gray-600">
              <span className="flex items-center gap-1.5"><ModeIcon className="w-4 h-4" /> {MODE_LABELS[r.meetingMode]}</span>
              <span className="flex items-center gap-1.5"><Clock className="w-4 h-4" /> {r.durationMinutes} min minimum</span>
            </div>
            {r.context && <p className="text-sm text-gray-700 bg-gray-50 rounded-lg p-3">{r.context}</p>}
            <div>
              <p className="text-xs font-medium text-gray-500 mb-1">Créneaux proposés par le client :</p>
              <ul className="text-sm text-gray-700 space-y-0.5">
                {r.proposedSlots.map((slot, i) => (
                  <li key={i} className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-gray-400" />
                    {new Date(slot).toLocaleString("fr-FR")}
                  </li>
                ))}
              </ul>
            </div>

            {r.status === "PENDING" && (
              <div className="pt-2 border-t border-gray-100 space-y-3">
                <div className="flex flex-wrap items-end gap-2">
                  <div>
                    <label className="text-xs text-gray-500 block mb-1">Date et heure retenue</label>
                    <input
                      type="datetime-local"
                      className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm"
                      value={scheduledAt[r.id] ?? ""}
                      onChange={(e) => setScheduledAt((prev) => ({ ...prev, [r.id]: e.target.value }))}
                    />
                  </div>
                  <button
                    onClick={() => respond(r.id, "confirm")}
                    disabled={respondingId === r.id}
                    className="bg-[#145B8C] text-white text-sm px-4 py-1.5 rounded-lg disabled:opacity-50"
                  >
                    Confirmer
                  </button>
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <div className="flex-1 min-w-[200px]">
                    <label className="text-xs text-gray-500 block mb-1">Motif de refus (optionnel)</label>
                    <input
                      type="text"
                      className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm w-full"
                      value={declineReason[r.id] ?? ""}
                      onChange={(e) => setDeclineReason((prev) => ({ ...prev, [r.id]: e.target.value }))}
                    />
                  </div>
                  <button
                    onClick={() => respond(r.id, "decline")}
                    disabled={respondingId === r.id}
                    className="border border-red-300 text-red-700 text-sm px-4 py-1.5 rounded-lg disabled:opacity-50"
                  >
                    Décliner
                  </button>
                </div>
              </div>
            )}

            {r.status === "CONFIRMED" && r.scheduledAt && (
              <p className="text-sm text-green-700">Rendez-vous confirmé pour le {new Date(r.scheduledAt).toLocaleString("fr-FR")}.</p>
            )}
            {r.status === "DECLINED" && (
              <p className="text-sm text-red-700">Décliné{r.declineReason ? ` — ${r.declineReason}` : ""}.</p>
            )}
          </div>
        );
      })}
    </div>
  );
}
