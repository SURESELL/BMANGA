"use client";

import { useEffect, useState } from "react";

interface ToggleProps {
  checked: boolean;
  onChange: (val: boolean) => void;
  disabled?: boolean;
}

function Toggle({ checked, onChange, disabled }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-[#145B8C]/30 disabled:cursor-not-allowed disabled:opacity-50 ${
        checked ? "bg-[#145B8C]" : "bg-gray-200"
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ${
          checked ? "translate-x-4" : "translate-x-0"
        }`}
      />
    </button>
  );
}

const NOTIFICATION_CATEGORIES = [
  { key: "incidents", label: "Incidents critiques" },
  { key: "risks", label: "Risques élevés" },
  { key: "deadlines", label: "Rappels d'échéances" },
  { key: "reports", label: "Rapports hebdomadaires" },
] as const;

type NotifKey = "incidents" | "risks" | "deadlines" | "reports";

interface NotifState {
  email: Record<NotifKey, boolean>;
  inapp: Record<NotifKey, boolean>;
}

const defaultState: NotifState = {
  email: { incidents: true, risks: true, deadlines: true, reports: false },
  inapp: { incidents: true, risks: false, deadlines: true, reports: false },
};

export default function NotificationsSettingsPage() {
  const [settings, setSettings] = useState<NotifState>(defaultState);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<"saved" | "error" | null>(null);

  useEffect(() => {
    fetch("/api/users/me/notification-preferences")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: NotifState | null) => {
        if (data) setSettings(data);
      })
      .finally(() => setLoading(false));
  }, []);

  function handleToggle(channel: "email" | "inapp", key: NotifKey, val: boolean) {
    setSettings((prev) => ({
      ...prev,
      [channel]: { ...prev[channel], [key]: val },
    }));
  }

  async function handleSave() {
    setSaving(true);
    setToast(null);
    try {
      const res = await fetch("/api/users/me/notification-preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      setToast(res.ok ? "saved" : "error");
    } catch {
      setToast("error");
    } finally {
      setSaving(false);
      setTimeout(() => setToast(null), 3000);
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-bold text-gray-900">Notifications</h1>
        <p className="text-sm text-gray-500 mt-1">
          Configurez vos préférences de notification pour PREUVIA DUERP.
        </p>
        <p className="text-xs text-gray-400 mt-2">
          Seule la catégorie « Incidents critiques » déclenche aujourd&apos;hui une alerte réelle
          (email et/ou notification in-app) à la déclaration d&apos;un incident grave. Les autres
          catégories sont enregistrées en vue d&apos;une utilisation future.
        </p>
      </div>

      {toast === "saved" && (
        <div className="bg-green-50 border border-green-200 text-green-800 text-sm rounded-lg px-4 py-3">
          Préférences enregistrées.
        </div>
      )}
      {toast === "error" && (
        <div className="bg-red-50 border border-red-200 text-red-800 text-sm rounded-lg px-4 py-3">
          Échec de l&apos;enregistrement. Réessayez.
        </div>
      )}

      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900">Notifications par email</h2>
          <p className="text-xs text-gray-500 mt-0.5">Recevez des alertes directement dans votre boîte mail.</p>
        </div>
        <ul className="divide-y divide-gray-100">
          {NOTIFICATION_CATEGORIES.map((cat) => (
            <li key={cat.key} className="flex items-center justify-between px-5 py-4">
              <span className="text-sm text-gray-700">{cat.label}</span>
              <Toggle
                checked={settings.email[cat.key]}
                disabled={loading}
                onChange={(val) => handleToggle("email", cat.key, val)}
              />
            </li>
          ))}
        </ul>
      </div>

      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900">Notifications in-app</h2>
          <p className="text-xs text-gray-500 mt-0.5">Affichez des alertes dans l&apos;interface PREUVIA DUERP.</p>
        </div>
        <ul className="divide-y divide-gray-100">
          {NOTIFICATION_CATEGORIES.map((cat) => (
            <li key={cat.key} className="flex items-center justify-between px-5 py-4">
              <span className="text-sm text-gray-700">{cat.label}</span>
              <Toggle
                checked={settings.inapp[cat.key]}
                disabled={loading}
                onChange={(val) => handleToggle("inapp", cat.key, val)}
              />
            </li>
          ))}
        </ul>
      </div>

      <div className="flex items-center gap-3">
        <button
          onClick={handleSave}
          disabled={loading || saving}
          className="bg-[#145B8C] text-white text-sm font-medium px-5 py-2 rounded-lg hover:bg-[#0B1F33] transition-colors disabled:opacity-60"
        >
          {saving ? "Enregistrement..." : "Enregistrer les préférences"}
        </button>
      </div>
    </div>
  );
}
