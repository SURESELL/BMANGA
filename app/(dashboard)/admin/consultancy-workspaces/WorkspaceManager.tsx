"use client";

import { useState } from "react";
import { Briefcase, PlusCircle, Users, Send } from "lucide-react";

interface Workspace {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
  memberCount: number;
  clientCount: number;
  members: { id: string; email: string; name: string | null; pendingActivation: boolean }[];
}

interface CreateResult {
  name: string;
  owner: {
    email: string;
    invitationSent: boolean;
    invitationSimulated: boolean;
  };
}

export function WorkspaceManager({ initialWorkspaces }: { initialWorkspaces: Workspace[] }) {
  const [workspaces, setWorkspaces] = useState(initialWorkspaces);
  const [showForm, setShowForm] = useState(false);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState("");
  const [createResult, setCreateResult] = useState<CreateResult | null>(null);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [resendFeedback, setResendFeedback] = useState<{ id: string; ok: boolean; message: string } | null>(null);

  async function handleResendActivation(member: { id: string; email: string; name: string | null }) {
    setResendingId(member.id);
    setResendFeedback(null);

    try {
      const res = await fetch(`/api/users/${member.id}/activation`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setResendFeedback({ id: member.id, ok: false, message: data.error ?? "Erreur lors du renvoi" });
      } else if (data.invitationSent || data.invitationSimulated) {
        setResendFeedback({
          id: member.id,
          ok: true,
          message: data.invitationSimulated
            ? "Environnement de test : envoi journalisé, aucun e-mail réel expédié."
            : "Nouveau lien d'activation envoyé.",
        });
      } else {
        setResendFeedback({ id: member.id, ok: false, message: "L'envoi a échoué (problème réseau ou service d'e-mail). Réessayez." });
      }
    } catch {
      setResendFeedback({ id: member.id, ok: false, message: "Erreur réseau" });
    } finally {
      setResendingId(null);
    }
  }

  async function handleCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCreating(true);
    setFormError("");
    setCreateResult(null);

    const fd = new FormData(e.currentTarget);

    try {
      const res = await fetch("/api/admin/consultancy-workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: fd.get("name"),
          ownerEmail: fd.get("ownerEmail"),
          ownerName: (fd.get("ownerName") as string) || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error ?? "Erreur lors de la création du cabinet");
      } else {
        setCreateResult(data);
        setWorkspaces((prev) => [
          {
            id: data.id,
            name: data.name,
            slug: data.slug,
            createdAt: data.createdAt,
            memberCount: 1,
            clientCount: 0,
            members: [{ id: data.owner.id, email: data.owner.email, name: null, pendingActivation: true }],
          },
          ...prev,
        ]);
        (e.target as HTMLFormElement).reset();
      }
    } catch {
      setFormError("Erreur réseau");
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <button
          onClick={() => setShowForm(!showForm)}
          className="flex items-center gap-2 bg-[#145B8C] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-[#0B1F33] transition-colors"
        >
          <PlusCircle className="w-4 h-4" /> Nouveau cabinet
        </button>
      </div>

      {createResult && (
        <div className={`border rounded-xl p-5 space-y-1 ${createResult.owner.invitationSent || createResult.owner.invitationSimulated ? "bg-emerald-50 border-emerald-300" : "bg-amber-50 border-amber-300"}`}>
          <p className={`text-sm font-semibold ${createResult.owner.invitationSent || createResult.owner.invitationSimulated ? "text-emerald-900" : "text-amber-900"}`}>
            Cabinet {createResult.name} créé
            {createResult.owner.invitationSent || createResult.owner.invitationSimulated
              ? ` — lien d'activation envoyé à ${createResult.owner.email}`
              : ` — l'e-mail d'activation n'a pas pu être envoyé à ${createResult.owner.email}`}
          </p>
          <p className={`text-xs ${createResult.owner.invitationSent || createResult.owner.invitationSimulated ? "text-emerald-800" : "text-amber-800"}`}>
            {createResult.owner.invitationSimulated
              ? "Environnement de test : l'envoi a été journalisé côté serveur, aucun e-mail réel n'a été expédié."
              : createResult.owner.invitationSent
              ? "Le consultant doit cliquer sur le lien reçu par e-mail pour définir lui-même son mot de passe. Aucun mot de passe n'a été généré ni affiché ici."
              : "Le cabinet est bien créé, mais l'envoi a échoué (problème réseau ou service d'e-mail). Utilisez le bouton de renvoi sur sa ligne ci-dessous pour réessayer."}
          </p>
          <button
            type="button"
            onClick={() => { setCreateResult(null); setShowForm(false); }}
            className={`text-xs underline hover:no-underline ${createResult.owner.invitationSent || createResult.owner.invitationSimulated ? "text-emerald-900" : "text-amber-900"}`}
          >
            Fermer
          </button>
        </div>
      )}

      {showForm && (
        <form onSubmit={handleCreate} className="bg-white border border-[#145B8C] rounded-xl p-5 space-y-4">
          <p className="text-sm font-semibold text-gray-800">Nouveau cabinet consultant</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-gray-600 mb-1">Nom du cabinet <span className="text-red-500">*</span></label>
              <input name="name" required placeholder="Ex: Cabinet QHSE Conseil" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]" />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Nom du consultant principal</label>
              <input name="ownerName" placeholder="Marie Martin" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]" />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">E-mail du consultant principal <span className="text-red-500">*</span></label>
              <input name="ownerEmail" type="email" required placeholder="marie.martin@cabinet.fr" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]" />
            </div>
          </div>

          {formError && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded p-2">{formError}</p>}

          <div className="flex gap-2">
            <button
              type="submit"
              disabled={creating}
              className="bg-[#145B8C] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-[#0B1F33] transition-colors disabled:opacity-60"
            >
              {creating ? "Création..." : "Créer le cabinet"}
            </button>
            <button
              type="button"
              onClick={() => { setShowForm(false); setFormError(""); }}
              className="px-4 py-2 border border-gray-300 text-gray-600 rounded-lg text-sm hover:bg-gray-50 transition-colors"
            >
              Annuler
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900">Cabinets</h2>
          <span className="text-xs text-gray-500">{workspaces.length} cabinet{workspaces.length > 1 ? "s" : ""}</span>
        </div>

        {workspaces.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <Briefcase className="w-8 h-8 text-gray-300 mx-auto mb-2" />
            <p className="text-gray-400 text-sm">Aucun cabinet consultant provisionné</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {workspaces.map((w) => {
              const owner = w.members[0];
              return (
                <div key={w.id} className="px-5 py-3 hover:bg-gray-50 transition-colors">
                  <div className="flex items-center gap-4">
                    <div className="w-9 h-9 rounded-lg bg-[#145B8C]/10 flex items-center justify-center shrink-0">
                      <Briefcase className="w-4 h-4 text-[#145B8C]" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900">{w.name}</p>
                      <div className="flex items-center gap-1 text-xs text-gray-400">
                        {owner?.email ?? "—"}
                        {owner?.pendingActivation && (
                          <span className="ml-1 text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-1.5 py-0 font-medium">
                            Invitation en attente
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-gray-500 shrink-0">
                      <Users className="w-3.5 h-3.5" /> {w.memberCount} · {w.clientCount} client{w.clientCount > 1 ? "s" : ""}
                    </div>
                    {owner?.pendingActivation && (
                      <button
                        type="button"
                        onClick={() => handleResendActivation(owner)}
                        disabled={resendingId === owner.id}
                        className="text-gray-400 hover:text-[#145B8C] transition-colors p-1 disabled:opacity-50 shrink-0"
                        aria-label={`Renvoyer l'invitation à ${owner.email}`}
                        title="Renvoyer l'invitation"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  {resendFeedback && owner && resendFeedback.id === owner.id && (
                    <p className={`text-xs mt-1 ml-13 ${resendFeedback.ok ? "text-emerald-700" : "text-amber-700"}`}>
                      {resendFeedback.message}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
