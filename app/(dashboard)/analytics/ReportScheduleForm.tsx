"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Mail, X } from "lucide-react";

interface ReportScheduleFormProps {
  initialRecipients: string[];
  initialIsActive: boolean;
  lastSentAtLabel: string | null;
}

export function ReportScheduleForm({ initialRecipients, initialIsActive, lastSentAtLabel }: ReportScheduleFormProps) {
  const router = useRouter();
  const [recipients, setRecipients] = useState<string[]>(initialRecipients);
  const [newEmail, setNewEmail] = useState("");
  const [isActive, setIsActive] = useState(initialIsActive);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  function addRecipient() {
    const email = newEmail.trim().toLowerCase();
    if (!email) return;
    if (recipients.includes(email)) {
      setError("Ce destinataire est déjà dans la liste.");
      return;
    }
    setRecipients([...recipients, email]);
    setNewEmail("");
    setError(null);
  }

  function removeRecipient(email: string) {
    setRecipients(recipients.filter((r) => r !== email));
  }

  async function save() {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const res = await fetch("/api/analytics/report-schedule", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recipientEmails: recipients, isActive }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(typeof data.error === "string" ? data.error : "Échec de l'enregistrement.");
      } else {
        setSaved(true);
        router.refresh();
      }
    } catch {
      setError("Erreur réseau.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4">
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h2 className="font-semibold text-gray-900 flex items-center gap-2">
            <Mail className="w-4 h-4 text-[#145B8C]" /> Envoi mensuel automatique
          </h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Un résumé des métriques ci-dessus sera envoyé par e-mail à chaque destinataire, une fois
            par mois.
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
            className="rounded border-gray-300 text-[#145B8C] focus:ring-[#145B8C]/30"
          />
          Activer l&apos;envoi mensuel
        </label>
      </div>

      <div className="flex flex-wrap gap-2">
        {recipients.length === 0 ? (
          <p className="text-sm text-gray-400">Aucun destinataire configuré.</p>
        ) : (
          recipients.map((email) => (
            <span
              key={email}
              className="flex items-center gap-1.5 bg-gray-100 text-gray-700 text-sm px-3 py-1 rounded-full"
            >
              {email}
              <button
                type="button"
                onClick={() => removeRecipient(email)}
                aria-label={`Retirer ${email}`}
                className="text-gray-400 hover:text-red-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </span>
          ))
        )}
      </div>

      <div className="flex items-center gap-2">
        <input
          type="email"
          name="newRecipientEmail"
          value={newEmail}
          onChange={(e) => setNewEmail(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addRecipient();
            }
          }}
          placeholder="nom@entreprise.fr"
          className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]/30"
        />
        <button
          type="button"
          onClick={addRecipient}
          className="border border-[#145B8C] text-[#145B8C] px-3 py-2 rounded-lg text-sm font-medium hover:bg-[#145B8C]/5 transition-colors"
        >
          Ajouter
        </button>
      </div>

      {error && <p className="text-xs text-red-600">{error}</p>}
      {saved && !error && <p className="text-xs text-green-700">Préférences enregistrées.</p>}

      <div className="flex items-center justify-between pt-2 border-t border-gray-100">
        <p className="text-xs text-gray-400">
          {lastSentAtLabel ? `Dernier envoi : ${lastSentAtLabel}` : "Aucun envoi effectué pour l'instant."}
        </p>
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="bg-[#145B8C] text-white text-sm font-medium px-4 py-2 rounded-lg hover:bg-[#0B1F33] transition-colors disabled:opacity-60"
        >
          {saving ? "Enregistrement..." : "Enregistrer"}
        </button>
      </div>
    </div>
  );
}
