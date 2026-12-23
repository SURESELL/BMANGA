"use client";

import { useState, useEffect } from "react";
import { UserPlus, Shield, Mail, ArrowLeft, Trash2 } from "lucide-react";

const ROLES = [
  { value: "VIEWER",       label: "Lecteur",           description: "Accès lecture seule" },
  { value: "EMPLOYEE",     label: "Employé",           description: "Déclare incidents et risques" },
  { value: "LEARNER",      label: "Apprenant",         description: "Accès aux formations" },
  { value: "TRAINER",      label: "Formateur",         description: "Crée et gère les formations" },
  { value: "AUDITOR",      label: "Auditeur",          description: "Conduit les audits" },
  { value: "CONSULTANT",   label: "Consultant QHSE",   description: "Accès multi-modules" },
  { value: "SITE_MANAGER", label: "Responsable site",  description: "Gère un site" },
  { value: "ORG_ADMIN",    label: "Administrateur",    description: "Accès complet" },
];

const ROLE_COLORS: Record<string, string> = {
  VIEWER: "bg-gray-100 text-gray-600",
  LEARNER: "bg-blue-100 text-blue-700",
  EMPLOYEE: "bg-green-100 text-green-700",
  TRAINER: "bg-purple-100 text-purple-700",
  AUDITOR: "bg-orange-100 text-orange-700",
  CONSULTANT: "bg-teal-100 text-teal-700",
  SITE_MANAGER: "bg-yellow-100 text-yellow-700",
  ORG_ADMIN: "bg-red-100 text-red-700",
  SUPER_ADMIN: "bg-gray-900 text-white",
};

interface OrgUser {
  id: string;
  name: string | null;
  email: string;
  role: string;
}

interface InviteResult {
  email: string;
  role: string;
  invitationSent: boolean;
  invitationSimulated: boolean;
}

export default function SettingsUsersPage() {
  const [users, setUsers] = useState<OrgUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [inviting, setInviting] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [formError, setFormError] = useState("");
  const [inviteResult, setInviteResult] = useState<InviteResult | null>(null);
  const [pendingInvite, setPendingInvite] = useState<FormData | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<OrgUser | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  useEffect(() => {
    fetch("/api/users/org")
      .then((r) => r.json())
      .then(setUsers)
      .finally(() => setLoading(false));
  }, []);

  function handlePrepare(e: React.FormEvent<HTMLFormElement>) {
    // "Préparer les accès" (§2) : récapitulatif avant toute confirmation explicite.
    e.preventDefault();
    setFormError("");
    setPendingInvite(new FormData(e.currentTarget));
  }

  async function handleConfirmInvite() {
    if (!pendingInvite) return;
    setInviting(true);
    setFormError("");
    setInviteResult(null);

    const fd = pendingInvite;
    try {
      const res = await fetch("/api/users/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: fd.get("email"),
          name: fd.get("name") || undefined,
          role: fd.get("role"),
          confirmed: true,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error ?? "Erreur lors de l'invitation");
      } else {
        setInviteResult(data);
        setUsers((prev) => [...prev, { id: data.id, name: null, email: data.email, role: data.role }]);
        setPendingInvite(null);
      }
    } catch {
      setFormError("Erreur réseau");
    } finally {
      setInviting(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError("");

    try {
      const res = await fetch(`/api/users/${deleteTarget.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        setDeleteError(data.error ?? "Erreur lors de la suppression");
      } else {
        setUsers((prev) => prev.filter((u) => u.id !== deleteTarget.id));
        setDeleteTarget(null);
      }
    } catch {
      setDeleteError("Erreur réseau");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <a href="/settings" className="text-gray-500 hover:text-gray-700 transition-colors">
          <ArrowLeft className="w-5 h-5" />
        </a>
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-gray-900">Gestion des utilisateurs</h1>
          <p className="text-sm text-gray-500 mt-0.5">Invitez et gérez les membres de votre organisation</p>
        </div>
        <button
          onClick={() => setShowForm(!showForm)}
          className="flex items-center gap-2 bg-[#145B8C] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-[#0B1F33] transition-colors"
        >
          <UserPlus className="w-4 h-4" /> Inviter
        </button>
      </div>

      {/* Invitation envoyée — plus aucun mot de passe affiché (§2) */}
      {inviteResult && (
        <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-5 space-y-1">
          <p className="text-sm font-semibold text-emerald-900">
            Compte créé pour {inviteResult.email} — lien d&apos;activation envoyé
          </p>
          <p className="text-xs text-emerald-800">
            {inviteResult.invitationSimulated
              ? "Environnement de test : l'envoi a été journalisé côté serveur, aucun e-mail réel n'a été expédié."
              : "L'utilisateur doit cliquer sur le lien reçu par e-mail pour définir lui-même son mot de passe. Aucun mot de passe n'a été généré ni affiché ici."}
          </p>
          <button
            type="button"
            onClick={() => { setInviteResult(null); setShowForm(false); }}
            className="text-xs text-emerald-900 underline hover:no-underline"
          >
            Fermer
          </button>
        </div>
      )}

      {/* Récapitulatif + confirmation explicite avant envoi (§2) */}
      {pendingInvite && (
        <div className="bg-white border border-amber-400 rounded-xl p-5 space-y-3">
          <p className="text-sm font-semibold text-gray-900">Confirmer l&apos;envoi</p>
          <p className="text-sm text-gray-700">
            Vous allez envoyer un lien d&apos;activation à <strong>{pendingInvite.get("email") as string}</strong>{" "}
            avec le rôle <strong>{ROLES.find((r) => r.value === pendingInvite.get("role"))?.label ?? (pendingInvite.get("role") as string)}</strong>.
            Aucun mot de passe ne sera transmis.
          </p>
          {formError && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded p-2">{formError}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleConfirmInvite}
              disabled={inviting}
              className="bg-[#145B8C] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-[#0B1F33] transition-colors disabled:opacity-60"
            >
              {inviting ? "Envoi..." : "Confirmer et envoyer"}
            </button>
            <button
              type="button"
              onClick={() => setPendingInvite(null)}
              className="px-4 py-2 border border-gray-300 text-gray-600 rounded-lg text-sm hover:bg-gray-50 transition-colors"
            >
              Retour
            </button>
          </div>
        </div>
      )}

      {/* Confirmation de suppression — action destructive, jamais sans confirmation explicite */}
      {deleteTarget && (
        <div className="bg-white border border-red-400 rounded-xl p-5 space-y-3">
          <p className="text-sm font-semibold text-gray-900">Confirmer la suppression</p>
          <p className="text-sm text-gray-700">
            Vous allez supprimer <strong>{deleteTarget.name ?? deleteTarget.email}</strong>. Son adresse e-mail
            (<strong>{deleteTarget.email}</strong>) sera libérée et pourra être réutilisée pour une nouvelle
            invitation plus tard. Ses contributions passées (incidents, audits...) restent conservées pour la
            traçabilité.
          </p>
          {deleteError && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded p-2">{deleteError}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleConfirmDelete}
              disabled={deleting}
              className="bg-red-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-red-700 transition-colors disabled:opacity-60"
            >
              {deleting ? "Suppression..." : "Confirmer la suppression"}
            </button>
            <button
              type="button"
              onClick={() => { setDeleteTarget(null); setDeleteError(""); }}
              className="px-4 py-2 border border-gray-300 text-gray-600 rounded-lg text-sm hover:bg-gray-50 transition-colors"
            >
              Annuler
            </button>
          </div>
        </div>
      )}

      {/* Invite form */}
      {showForm && !pendingInvite && (
        <form onSubmit={handlePrepare} className="bg-white border border-[#145B8C] rounded-xl p-5 space-y-4">
          <p className="text-sm font-semibold text-gray-800">Inviter un utilisateur</p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="md:col-span-1">
              <label className="block text-xs font-medium text-gray-600 mb-1">Prénom / Nom</label>
              <input
                name="name"
                placeholder="Jean Dupont"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]"
              />
            </div>
            <div className="md:col-span-1">
              <label className="block text-xs font-medium text-gray-600 mb-1">Email <span className="text-red-500">*</span></label>
              <input
                name="email"
                type="email"
                required
                placeholder="jean.dupont@exemple.fr"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Rôle <span className="text-red-500">*</span></label>
              <select
                name="role"
                required
                defaultValue="EMPLOYEE"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C] bg-white"
              >
                {ROLES.map((r) => (
                  <option key={r.value} value={r.value}>{r.label}</option>
                ))}
              </select>
            </div>
          </div>

          {formError && <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded p-2">{formError}</p>}

          <div className="flex gap-2">
            <button
              type="submit"
              className="bg-[#145B8C] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-[#0B1F33] transition-colors"
            >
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

      {/* Users list */}
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900">Membres</h2>
          <span className="text-xs text-gray-500">{users.length} utilisateur{users.length > 1 ? "s" : ""}</span>
        </div>

        {loading ? (
          <div className="px-5 py-8 text-center text-sm text-gray-400">Chargement...</div>
        ) : users.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-gray-400 text-sm">Aucun utilisateur</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {users.map((user) => (
              <div key={user.id} className="flex items-center gap-4 px-5 py-3 hover:bg-gray-50 transition-colors">
                <div className="w-9 h-9 rounded-full bg-[#145B8C] flex items-center justify-center text-white text-sm font-semibold shrink-0">
                  {(user.name ?? user.email).charAt(0).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900">{user.name ?? "—"}</p>
                  <div className="flex items-center gap-1 text-xs text-gray-400">
                    <Mail className="w-3 h-3" />
                    {user.email}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${ROLE_COLORS[user.role] ?? "bg-gray-100 text-gray-600"}`}>
                    {ROLES.find((r) => r.value === user.role)?.label ?? user.role}
                  </span>
                  <button
                    type="button"
                    onClick={() => { setDeleteTarget(user); setDeleteError(""); }}
                    className="text-gray-400 hover:text-red-600 transition-colors p-1"
                    aria-label={`Supprimer ${user.name ?? user.email}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Roles reference */}
      <div className="bg-gray-50 border border-gray-200 rounded-xl p-5">
        <div className="flex items-center gap-2 mb-3">
          <Shield className="w-4 h-4 text-gray-500" />
          <p className="text-sm font-medium text-gray-700">Référentiel des rôles</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {ROLES.map((role) => (
            <div key={role.value} className="flex items-center gap-2">
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium shrink-0 ${ROLE_COLORS[role.value]}`}>
                {role.label}
              </span>
              <span className="text-xs text-gray-500">{role.description}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
