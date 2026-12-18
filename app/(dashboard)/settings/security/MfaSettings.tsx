"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import { ShieldCheck, ShieldOff, KeyRound, Loader2, Copy } from "lucide-react";

type Step = "idle" | "enrolling" | "backupCodesReveal";

export function MfaSettings({ initialMfaEnabled }: { initialMfaEnabled: boolean }) {
  const router = useRouter();
  const [mfaEnabled, setMfaEnabled] = useState(initialMfaEnabled);
  const [step, setStep] = useState<Step>("idle");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [setupData, setSetupData] = useState<{ secret: string; qrCodeDataUrl: string } | null>(null);
  const [confirmCode, setConfirmCode] = useState("");
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [backupCodesContext, setBackupCodesContext] = useState<"enable" | "regenerate">("enable");

  const [showDisableForm, setShowDisableForm] = useState(false);
  const [showRegenForm, setShowRegenForm] = useState(false);

  async function startEnrollment() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/users/me/mfa/setup", { method: "POST" });
      const data = await res.json();
      if (res.status === 409) {
        // Le serveur dit que la MFA est déjà active, mais la session en
        // cours (jeton émis avant l'activation) affiche encore "Désactivée" :
        // même situation que pour mustChangePassword, seule une reconnexion
        // rafraîchit le jeton. On corrige l'affichage local plutôt que de
        // laisser un badge "Désactivée" contredire ce message.
        setMfaEnabled(true);
        setError("Déjà activée sur une connexion précédente : déconnectez-vous puis reconnectez-vous pour continuer.");
      } else if (!res.ok) {
        setError(data.error ?? "Erreur lors du démarrage.");
      } else {
        setSetupData(data);
        setStep("enrolling");
      }
    } catch {
      setError("Erreur réseau.");
    } finally {
      setLoading(false);
    }
  }

  async function confirmEnrollment(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/users/me/mfa/enable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: confirmCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Code incorrect.");
      } else {
        setBackupCodes(data.backupCodes);
        setBackupCodesContext("enable");
        setMfaEnabled(true);
        setStep("backupCodesReveal");
      }
    } catch {
      setError("Erreur réseau.");
    } finally {
      setLoading(false);
    }
  }

  async function finishAfterEnable() {
    // La session en cours porte encore l'ancien état (mfaEnabled=false) dans
    // son jeton : comme pour le changement de mot de passe, une reconnexion
    // est nécessaire pour que le reste de l'application le prenne en compte.
    await signOut({ redirect: false });
    router.push("/login");
  }

  async function disableMfa(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");
    const fd = new FormData(e.currentTarget);
    try {
      const res = await fetch("/api/users/me/mfa/disable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: fd.get("password"), code: fd.get("code") }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Erreur lors de la désactivation.");
      } else {
        setMfaEnabled(false);
        setShowDisableForm(false);
        setStep("idle");
        router.refresh();
      }
    } catch {
      setError("Erreur réseau.");
    } finally {
      setLoading(false);
    }
  }

  async function regenerateBackupCodes(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setError("");
    const fd = new FormData(e.currentTarget);
    try {
      const res = await fetch("/api/users/me/mfa/backup-codes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: fd.get("password"), code: fd.get("code") }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Erreur lors de la régénération.");
      } else {
        setBackupCodes(data.backupCodes);
        setBackupCodesContext("regenerate");
        setShowRegenForm(false);
        setStep("backupCodesReveal");
      }
    } catch {
      setError("Erreur réseau.");
    } finally {
      setLoading(false);
    }
  }

  if (step === "backupCodesReveal" && backupCodes) {
    return (
      <div className="bg-amber-50 border border-amber-300 rounded-xl p-5 space-y-3">
        <p className="text-sm font-semibold text-amber-900">
          Codes de secours — affichés une seule fois
        </p>
        <p className="text-xs text-amber-800">
          Conservez-les dans un endroit sûr (gestionnaire de mots de passe, coffre). Chacun permet une seule
          connexion si vous perdez l&apos;accès à votre application d&apos;authentification.
          {backupCodesContext === "regenerate" && " Les anciens codes ne fonctionnent plus."}
        </p>
        <div className="grid grid-cols-2 gap-2 bg-white border border-amber-300 rounded-lg p-3 font-mono text-sm text-gray-900">
          {backupCodes.map((code) => (
            <span key={code} className="select-all">{code}</span>
          ))}
        </div>
        <button
          type="button"
          onClick={() => navigator.clipboard.writeText(backupCodes.join("\n"))}
          className="flex items-center gap-1.5 text-xs text-amber-900 underline hover:no-underline"
        >
          <Copy className="w-3 h-3" /> Copier tous les codes
        </button>
        {backupCodesContext === "enable" ? (
          <button
            type="button"
            onClick={finishAfterEnable}
            className="w-full bg-[#145B8C] text-white py-2 rounded-lg text-sm font-medium hover:bg-[#0B1F33] transition-colors"
          >
            J&apos;ai noté mes codes, me reconnecter
          </button>
        ) : (
          <button
            type="button"
            onClick={() => { setBackupCodes(null); setStep("idle"); }}
            className="text-xs text-amber-900 underline hover:no-underline"
          >
            J&apos;ai noté mes codes, fermer
          </button>
        )}
      </div>
    );
  }

  if (step === "enrolling" && setupData) {
    return (
      <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4">
        <p className="text-sm font-semibold text-gray-800">1. Scannez ce code avec votre application d&apos;authentification</p>
        <p className="text-xs text-gray-500">Google Authenticator, Microsoft Authenticator, 1Password, etc.</p>
        {/* eslint-disable-next-line @next/next/no-img-element -- QR code en data URL, pas une image distante */}
        <img src={setupData.qrCodeDataUrl} alt="Code QR de configuration MFA" className="w-44 h-44" />
        <div>
          <p className="text-xs font-medium text-gray-600 mb-1">Impossible de scanner ? Saisissez cette clé manuellement :</p>
          <code className="block bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-sm font-mono select-all">
            {setupData.secret}
          </code>
        </div>

        <form onSubmit={confirmEnrollment} className="space-y-3 pt-2 border-t border-gray-100">
          <p className="text-sm font-semibold text-gray-800">2. Saisissez le code à 6 chiffres affiché</p>
          <input
            value={confirmCode}
            onChange={(e) => setConfirmCode(e.target.value)}
            inputMode="numeric"
            maxLength={6}
            placeholder="000000"
            className="w-40 border border-gray-300 rounded-lg px-3 py-2 text-sm text-center tracking-widest font-mono focus:outline-none focus:ring-2 focus:ring-[#145B8C]"
          />
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={loading || confirmCode.length !== 6}
              className="bg-[#145B8C] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-[#0B1F33] transition-colors disabled:opacity-60"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Confirmer et activer"}
            </button>
            <button
              type="button"
              onClick={() => { setStep("idle"); setError(""); }}
              className="px-4 py-2 border border-gray-300 text-gray-600 rounded-lg text-sm hover:bg-gray-50 transition-colors"
            >
              Annuler
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4">
      <div className="flex items-center gap-3">
        <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${mfaEnabled ? "bg-green-100" : "bg-gray-100"}`}>
          {mfaEnabled ? <ShieldCheck className="w-4 h-4 text-green-600" /> : <ShieldOff className="w-4 h-4 text-gray-500" />}
        </div>
        <div>
          <p className="text-sm font-medium text-gray-900">Double authentification (MFA)</p>
          <p className="text-xs text-gray-500">{mfaEnabled ? "Activée" : "Désactivée"}</p>
        </div>
      </div>

      {error && <p className="text-xs text-red-600">{error}</p>}

      {!mfaEnabled ? (
        <button
          onClick={startEnrollment}
          disabled={loading}
          className="flex items-center gap-2 bg-[#145B8C] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-[#0B1F33] transition-colors disabled:opacity-60"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
          Activer la double authentification
        </button>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => { setShowRegenForm((v) => !v); setShowDisableForm(false); setError(""); }}
            className="flex items-center gap-2 border border-gray-300 text-gray-700 px-3 py-2 rounded-lg text-sm hover:bg-gray-50 transition-colors"
          >
            <KeyRound className="w-4 h-4" /> Régénérer les codes de secours
          </button>
          <button
            onClick={() => { setShowDisableForm((v) => !v); setShowRegenForm(false); setError(""); }}
            className="flex items-center gap-2 border border-red-300 text-red-700 px-3 py-2 rounded-lg text-sm hover:bg-red-50 transition-colors"
          >
            <ShieldOff className="w-4 h-4" /> Désactiver
          </button>
        </div>
      )}

      {showRegenForm && (
        <form onSubmit={regenerateBackupCodes} className="space-y-3 pt-3 border-t border-gray-100">
          <p className="text-xs text-gray-500">Confirmez votre identité pour régénérer les codes de secours (les anciens seront invalidés).</p>
          <ProofFields />
          <button type="submit" disabled={loading} className="bg-[#145B8C] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-[#0B1F33] transition-colors disabled:opacity-60">
            Régénérer
          </button>
        </form>
      )}

      {showDisableForm && (
        <form onSubmit={disableMfa} className="space-y-3 pt-3 border-t border-gray-100">
          <p className="text-xs text-gray-500">Confirmez votre identité pour désactiver la double authentification.</p>
          <ProofFields />
          <button type="submit" disabled={loading} className="bg-red-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-red-700 transition-colors disabled:opacity-60">
            Désactiver la MFA
          </button>
        </form>
      )}
    </div>
  );
}

function ProofFields() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      <div>
        <label className="block text-xs font-medium text-gray-600 mb-1">Mot de passe</label>
        <input name="password" type="password" required className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]" />
      </div>
      <div>
        <label className="block text-xs font-medium text-gray-600 mb-1">Code TOTP ou de secours</label>
        <input name="code" required className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#145B8C]" />
      </div>
    </div>
  );
}
