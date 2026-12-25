"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Building2, PlusCircle, Trash2, AlertTriangle, Clock, Mail, FolderX } from "lucide-react";

interface Client {
  id: string;
  name: string;
  siret: string | null;
  sector: string | null;
  accessGrantedAt: string;
  validUntil: string | null;
  allowedModules: string[];
  openIncidentCount: number;
  upcomingRenewalCount: number;
  pendingInvitationCount: number;
  incomplete: boolean;
  lastReviewAt: string | null;
}

interface CreateResult {
  name: string;
  admin: {
    id: string;
    email: string;
    invitationSent: boolean;
    invitationSimulated: boolean;
  };
}

// Sous-ensemble de lib/rbac.ts#Module pertinent pour un mandat consultant —
// vide = tous les modules autorisés (comportement par défaut).
const MANDATE_MODULES: { key: string; label: string }[] = [
  { key: "duerp", label: "DUERP" },
  { key: "risks", label: "Risques" },
  { key: "incidents", label: "Incidents" },
  { key: "action_plans", label: "Plan d'action" },
  { key: "audits", label: "Audits" },
  { key: "non_conformities", label: "Non-conformités / CAPA" },
  { key: "training", label: "Formations" },
  { key: "epi", label: "EPI" },
  { key: "environment", label: "Environnement" },
  { key: "chemical", label: "Risques chimiques" },
  { key: "gdpr", label: "RGPD" },
  { key: "regulation", label: "Obligations réglementaires" },
  { key: "analytics", label: "Analytics" },
];

type FilterKey = "urgent" | "renewal" | "invitation" | "incomplete";

export function ConsultantPortfolio({ initialClients }: { initialClients: Client[] }) {
  const [clients, setClients] = useState(initialClients);
  const [showForm, setShowForm] = useState(false);
  const [pendingSubmit, setPendingSubmit] = useState<{ fd: FormData } | null>(null);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState("");
  const [createResult, setCreateResult] = useState<CreateResult | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [activeFilters, setActiveFilters] = useState<Set<FilterKey>>(new Set());
  const [resending, setResending] = useState(false);
  const [resendFeedback, setResendFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  async function handleResendActivation(userId: string) {
    setResending(true);
    setResendFeedback(null);

    try {
      const res = await fetch(`/api/users/${userId}/activation`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setResendFeedback({ ok: false, message: data.error ?? "Erreur lors du renvoi" });
      } else if (data.invitationSent || data.invitationSimulated) {
        setResendFeedback({
          ok: true,
          message: data.invitationSimulated
            ? "Environnement de test : envoi journalisé, aucun e-mail réel expédié."
            : "Nouveau lien d'activation envoyé.",
        });
      } else {
        setResendFeedback({ ok: false, message: "L'envoi a échoué (problème réseau ou service d'e-mail). Réessayez." });
      }
    } catch {
      setResendFeedback({ ok: false, message: "Erreur réseau" });
    } finally {
      setResending(false);
    }
  }

  const filteredClients = useMemo(() => {
    if (activeFilters.size === 0) return clients;
    return clients.filter((c) => {
      if (activeFilters.has("urgent") && c.openIncidentCount > 0) return true;
      if (activeFilters.has("renewal") && c.upcomingRenewalCount > 0) return true;
      if (activeFilters.has("invitation") && c.pendingInvitationCount > 0) return true;
      if (activeFilters.has("incomplete") && c.incomplete) return true;
      return false;
    });
  }, [clients, activeFilters]);

  function toggleFilter(key: FilterKey) {
    setActiveFilters((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function handlePrepare(e: React.FormEvent<HTMLFormElement>) {
    // "Préparer les accès" (§2) : on ne crée rien tant que la confirmation
    // explicite ci-dessous n'a pas été donnée.
    e.preventDefault();
    setFormError("");
    setPendingSubmit({ fd: new FormData(e.currentTarget) });
  }

  async function handleConfirm() {
    if (!pendingSubmit) return;
    setCreating(true);
    setFormError("");
    setCreateResult(null);

    const fd = pendingSubmit.fd;
    const siret = (fd.get("siret") as string)?.trim();
    const validUntil = (fd.get("validUntil") as string)?.trim();
    const allowedModules = fd.getAll("allowedModules") as string[];

    try {
      const res = await fetch("/api/consultant/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: fd.get("name"),
          siret: siret || undefined,
          sector: (fd.get("sector") as string) || undefined,
          adminEmail: fd.get("adminEmail"),
          adminName: (fd.get("adminName") as string) || undefined,
          validUntil: validUntil ? new Date(validUntil).toISOString() : undefined,
          allowedModules: allowedModules.length > 0 ? allowedModules : undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error ?? "Erreur lors de la création du client");
      } else {
        setCreateResult(data);
        setClients((prev) => [
          {
            id: data.id,
            name: data.name,
            siret: data.siret,
            sector: data.sector,
            accessGrantedAt: new Date().toISOString(),
            validUntil: validUntil ? new Date(validUntil).toISOString() : null,
            allowedModules: allowedModules.length > 0 ? allowedModules : [],
            openIncidentCount: 0,
            upcomingRenewalCount: 0,
            pendingInvitationCount: 1,
            incomplete: true,
            lastReviewAt: null,
          },
          ...prev,
        ]);
        setPendingSubmit(null);
      }
    } catch {
      setFormError("Erreur réseau");
    } finally {
      setCreating(false);
    }
  }

  async function handleRevoke(organizationId: string) {
    if (!confirm("Révoquer l'accès de votre cabinet à ce client ? Cette action est réversible uniquement en recréant un accès.")) return;
    setRevoking(organizationId);
    try {
      const res = await fetch(`/api/consultant/clients/${organizationId}`, { method: "DELETE" });
      if (res.ok) {
        setClients((prev) => prev.filter((c) => c.id !== organizationId));
      }
    } finally {
      setRevoking(null);
    }
  }

  const recapEmail = pendingSubmit?.fd.get("adminEmail") as string | undefined;
  const recapName = pendingSubmit?.fd.get("name") as string | undefined;

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <button
          onClick={() => setShowForm(!showForm)}
          className="flex items-center gap-2 bg-[#145B8C] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-[#0B1F33] transition-colors"
        >
          <PlusCircle className="w-4 h-4" /> Nouveau client
        </button>
      </div>

      {/* Filtres cabinet (§2) */}
      <div className="flex flex-wrap gap-2">
        <FilterChip active={activeFilters.has("urgent")} onClick={() => toggleFilter("urgent")} icon={AlertTriangle} label="Actions échues" />
        <FilterChip active={activeFilters.has("renewal")} onClick={() => toggleFilter("renewal")} icon={Clock} label="Renouvellements ≤ 30j" />
        <FilterChip active={activeFilters.has("invitation")} onClick={() => toggleFilter("invitation")} icon={Mail} label="Invitations en attente" />
        <FilterChip active={activeFilters.has("incomplete")} onClick={() => toggleFilter("incomplete")} icon={FolderX} label="Dossiers incomplets" />
      </div>

      {/* Invitation envoyée — plus aucun mot de passe affiché (§2) */}
      {createResult && (
        <div className={`border rounded-xl p-5 space-y-1 ${createResult.admin.invitationSent || createResult.admin.invitationSimulated ? "bg-emerald-50 border-emerald-300" : "bg-amber-50 border-amber-300"}`}>
          <p className={`text-sm font-semibold ${createResult.admin.invitationSent || createResult.admin.invitationSimulated ? "text-emerald-900" : "text-amber-900"}`}>
            Client {createResult.name} créé
            {createResult.admin.invitationSent || createResult.admin.invitationSimulated
              ? ` — lien d'activation envoyé à ${createResult.admin.email}`
              : ` — l'e-mail d'activation n'a pas pu être envoyé à ${createResult.admin.email}`}
          </p>
          <p className={`text-xs ${createResult.admin.invitationSent || createResult.admin.invitationSimulated ? "text-emerald-800" : "text-amber-800"}`}>
            {createResult.admin.invitationSimulated
              ? "Environnement de test : l'envoi a été journalisé côté serveur, aucun e-mail réel n'a été expédié."
              : createResult.admin.invitationSent
              ? "Le client doit cliquer sur le lien reçu par e-mail pour définir lui-même son mot de passe. Aucun mot de passe n'a été généré ni affiché ici."
              : "Le client est bien créé, mais l'envoi a échoué (problème réseau ou service d'e-mail)."}
          </p>
          {resendFeedback && (
            <p className={`text-xs ${resendFeedback.ok ? "text-emerald-800" : "text-amber-800"}`}>{resendFeedback.message}</p>
          )}
          <div className="flex items-center gap-3 pt-1">
            {!createResult.admin.invitationSent && !createResult.admin.invitationSimulated && (
              <button
                type="button"
                onClick={() => handleResendActivation(createResult.admin.id)}
                disabled={resending}
                className="text-xs text-amber-900 underline hover:no-underline disabled:opacity-50"
              >
                {resending ? "Renvoi..." : "Renvoyer l'invitation"}
              </button>
            )}
            <button
              type="button"
              onClick={() => { setCreateResult(null); setShowForm(false); setResendFeedback(null); }}
              className={`text-xs underline hover:no-underline ${createResult.admin.invitationSent || createResult.admin.invitationSimulated ? "text-emerald-900" : "text-amber-900"}`}
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {/* Create form */}
      {showForm && !pendingSubmit && (
        <form onSubmit={handlePrepare} className="bg-white border border-[#145B8C] rounded-xl p-5 space-y-4">
          <p className="text-sm font-semibold text-gray-800">Nouveau client</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Raison sociale <span className="text-red-500">*</span></label>
              <input name="name" required placeholder="Ex: Boulangerie Dupont SAS" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]" />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">SIRET</label>
              <input name="siret" placeholder="14 chiffres" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]" />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Secteur</label>
              <input name="sector" placeholder="Ex: Restauration" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]" />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Mandat valable jusqu&apos;au (optionnel)</label>
              <input name="validUntil" type="date" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]" />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Nom du contact administrateur</label>
              <input name="adminName" placeholder="Jean Dupont" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]" />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">E-mail administrateur <span className="text-red-500">*</span></label>
              <input name="adminEmail" type="email" required placeholder="jean.dupont@client.fr" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]" />
            </div>
          </div>

          <div>
            <p className="text-xs font-medium text-gray-600 mb-1.5">Modules autorisés pour ce mandat (aucune case cochée = tous)</p>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-1.5">
              {MANDATE_MODULES.map((m) => (
                <label key={m.key} className="flex items-center gap-1.5 text-xs text-gray-700">
                  <input type="checkbox" name="allowedModules" value={m.key} className="rounded border-gray-300" />
                  {m.label}
                </label>
              ))}
            </div>
          </div>

          {formError && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded p-2">{formError}</p>}

          <div className="flex gap-2">
            <button type="submit" className="bg-[#145B8C] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-[#0B1F33] transition-colors">
              Préparer les accès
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

      {/* Récapitulatif + confirmation explicite avant envoi (§2) */}
      {pendingSubmit && (
        <div className="bg-white border border-amber-400 rounded-xl p-5 space-y-3">
          <p className="text-sm font-semibold text-gray-900">Confirmer l&apos;envoi</p>
          <p className="text-sm text-gray-700">
            Vous allez créer le client <strong>{recapName}</strong> et envoyer un lien d&apos;activation à{" "}
            <strong>{recapEmail}</strong> (rôle administrateur de l&apos;organisation). Aucun mot de passe ne sera
            transmis.
          </p>
          {formError && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded p-2">{formError}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleConfirm}
              disabled={creating}
              className="bg-[#145B8C] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-[#0B1F33] transition-colors disabled:opacity-60"
            >
              {creating ? "Envoi..." : "Confirmer et envoyer"}
            </button>
            <button
              type="button"
              onClick={() => setPendingSubmit(null)}
              className="px-4 py-2 border border-gray-300 text-gray-600 rounded-lg text-sm hover:bg-gray-50 transition-colors"
            >
              Retour
            </button>
          </div>
        </div>
      )}

      {/* Clients list */}
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900">Clients actifs</h2>
          <span className="text-xs text-gray-500">{filteredClients.length} client{filteredClients.length > 1 ? "s" : ""}</span>
        </div>

        {filteredClients.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <Building2 className="w-8 h-8 text-gray-300 mx-auto mb-2" />
            <p className="text-gray-400 text-sm">Aucun client pour le moment</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {filteredClients.map((client) => (
              <div key={client.id} className="flex items-center gap-4 px-5 py-3 hover:bg-gray-50 transition-colors">
                <div className="w-9 h-9 rounded-lg bg-[#145B8C]/10 flex items-center justify-center shrink-0">
                  <Building2 className="w-4 h-4 text-[#145B8C]" />
                </div>
                <Link href={`/consultant/clients/${client.id}`} className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900 hover:text-[#145B8C] transition-colors">{client.name}</p>
                  <p className="text-xs text-gray-400">
                    {client.sector ?? "Secteur non renseigné"}{client.siret ? ` · SIRET ${client.siret}` : ""}
                    {client.validUntil ? ` · mandat jusqu'au ${new Date(client.validUntil).toLocaleDateString("fr-FR")}` : ""}
                  </p>
                  <div className="flex gap-1.5 mt-1">
                    {client.openIncidentCount > 0 && (
                      <Badge color="red">{client.openIncidentCount} action{client.openIncidentCount > 1 ? "s" : ""} échue{client.openIncidentCount > 1 ? "s" : ""}</Badge>
                    )}
                    {client.upcomingRenewalCount > 0 && <Badge color="amber">{client.upcomingRenewalCount} renouvellement(s)</Badge>}
                    {client.pendingInvitationCount > 0 && <Badge color="blue">Invitation en attente</Badge>}
                    {client.incomplete && <Badge color="gray">Dossier incomplet</Badge>}
                  </div>
                </Link>
                <button
                  onClick={() => handleRevoke(client.id)}
                  disabled={revoking === client.id}
                  className="flex items-center gap-1.5 text-xs text-red-600 hover:text-red-700 disabled:opacity-50 px-2 py-1"
                >
                  <Trash2 className="w-3.5 h-3.5" /> {revoking === client.id ? "..." : "Révoquer"}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function FilterChip({
  active,
  onClick,
  icon: Icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full border transition-colors ${
        active ? "bg-[#145B8C] text-white border-[#145B8C]" : "bg-white text-gray-600 border-gray-300 hover:bg-gray-50"
      }`}
    >
      <Icon className="w-3.5 h-3.5" /> {label}
    </button>
  );
}

function Badge({ color, children }: { color: "red" | "amber" | "blue" | "gray"; children: React.ReactNode }) {
  const colors = {
    red: "bg-red-100 text-red-700",
    amber: "bg-amber-100 text-amber-700",
    blue: "bg-blue-100 text-blue-700",
    gray: "bg-gray-100 text-gray-600",
  };
  return <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${colors[color]}`}>{children}</span>;
}
