"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatDate } from "@/lib/utils";

interface ConsentVersionDTO {
  id: string;
  version: number;
  title: string;
  content: string;
  publishedAt: string;
  supersededAt: string | null;
  recordCount: number;
  myConsent: string | null;
}

export function ConsentVersionsPanel({
  processingActivityId,
  canManage,
  versions,
}: {
  processingActivityId: string;
  canManage: boolean;
  versions: ConsentVersionDTO[];
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const current = versions.find((v) => v.supersededAt === null) ?? null;

  async function publish() {
    setError("");
    setSaving(true);
    try {
      const res = await fetch(`/api/gdpr/processing-activities/${processingActivityId}/consent-versions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, content }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Erreur à la publication.");
      setTitle("");
      setContent("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur inconnue.");
    } finally {
      setSaving(false);
    }
  }

  async function giveConsent(versionId: string) {
    setError("");
    setSaving(true);
    try {
      const res = await fetch(`/api/consent-versions/${versionId}/consent`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Erreur.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur inconnue.");
    } finally {
      setSaving(false);
    }
  }

  async function revokeConsent(versionId: string) {
    setError("");
    setSaving(true);
    try {
      const res = await fetch(`/api/consent-versions/${versionId}/consent`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Erreur.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur inconnue.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      {error && <p className="text-sm text-red-600">{error}</p>}

      {canManage && (
        <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-gray-900">Publier une nouvelle version</h2>
          <p className="text-xs text-gray-400">
            Publier une nouvelle version remplace la version actuelle : les consentements déjà
            donnés à l&apos;ancienne version restent conservés comme preuve, mais ne valent plus
            pour la nouvelle.
          </p>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Titre</label>
            <input
              name="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Texte de la notice de consentement</label>
            <textarea
              name="content"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={4}
              className="w-full text-sm border border-gray-300 rounded-md px-2 py-1.5"
            />
          </div>
          <button
            onClick={publish}
            disabled={saving}
            className="text-sm bg-blue-600 text-white px-3 py-1.5 rounded-md font-medium disabled:opacity-50"
          >
            Publier la version {current ? current.version + 1 : 1}
          </button>
        </div>
      )}

      <div className="bg-white border border-gray-200 rounded-xl divide-y divide-gray-100">
        {versions.length === 0 && (
          <p className="text-sm text-gray-500 p-5">Aucune version de consentement publiée pour ce traitement.</p>
        )}
        {versions.map((v) => (
          <div key={v.id} className="p-5 space-y-2">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-gray-900">Version {v.version} — {v.title}</span>
                {v.supersededAt === null ? (
                  <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-green-100 text-green-700">
                    En vigueur
                  </span>
                ) : (
                  <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-gray-100 text-gray-500">
                    Remplacée
                  </span>
                )}
              </div>
              <span className="text-xs text-gray-400">
                Publiée le {formatDate(v.publishedAt)} · {v.recordCount} consentement(s)
              </span>
            </div>
            <p className="text-sm text-gray-600 whitespace-pre-wrap">{v.content}</p>
            {v.supersededAt === null && (
              <div className="pt-1">
                {v.myConsent ? (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-green-700">Vous avez consenti le {formatDate(v.myConsent)}.</span>
                    <button
                      onClick={() => revokeConsent(v.id)}
                      disabled={saving}
                      className="text-xs text-red-600 font-medium disabled:opacity-50"
                    >
                      Révoquer mon consentement
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => giveConsent(v.id)}
                    disabled={saving}
                    className="text-xs bg-gray-700 text-white px-2.5 py-1 rounded-md font-medium disabled:opacity-50"
                  >
                    Donner mon consentement
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
