"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Database, RefreshCw, Trash2, FileText, Upload, Sparkles, Paperclip } from "lucide-react";

type ContentOrigin = "HUMAN" | "AI";

interface Proposition {
  id: string;
  targetField: string;
  oldValue: string | null;
  newValue: string;
  justification: string | null;
  status: "PENDING" | "VALIDATED" | "REJECTED";
  origin: ContentOrigin;
}

interface Extract {
  id: string;
  page: string | null;
  article: string | null;
  language: string;
  unit: string | null;
  uncertainty: string | null;
  rawContent: string | null;
  readable: boolean;
  requiresReview: boolean;
  invalidatedAt: string | null;
  origin: ContentOrigin;
  propositions: Proposition[];
}

interface Source {
  id: string;
  origin: "INTERNAL" | "EXTERNAL" | "WEB";
  reference: string;
  url: string | null;
  licence: string | null;
  perimeter: string | null;
  filePathname: string | null;
  fileMimeType: string | null;
  fileSize: number | null;
  quarantineStatus: "PENDING" | "CLEARED" | "REJECTED";
  lastFetchedAt: string | null;
  lastSuccessAt: string | null;
  deletedAt: string | null;
  extracts: Extract[];
}

const ORIGIN_LABELS: Record<string, string> = { INTERNAL: "Interne", EXTERNAL: "Externe", WEB: "Web" };

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

function AiBadge({ origin }: { origin: ContentOrigin }) {
  if (origin !== "AI") return null;
  return (
    <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-violet-100 text-violet-700">
      <Sparkles className="w-3 h-3" /> Proposé par IA
    </span>
  );
}

export function DataSourceDetail({
  source,
  canManage,
  canCreate,
  canValidate,
  aiReadingEnabled,
}: {
  source: Source;
  canManage: boolean;
  canCreate: boolean;
  canValidate: boolean;
  aiReadingEnabled: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [refreshInfo, setRefreshInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function callApi(url: string, method: string, body?: unknown) {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(url, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(typeof data?.error === "string" ? data.error : "Erreur");
        return null;
      }
      return data;
    } catch {
      setError("Erreur réseau");
      return null;
    } finally {
      setLoading(false);
    }
  }

  async function decideQuarantine(decision: "CLEARED" | "REJECTED") {
    const data = await callApi(`/api/data-sources/${source.id}`, "PATCH", { quarantineStatus: decision });
    if (data) router.refresh();
  }

  async function invalidateSource() {
    const data = await callApi(`/api/data-sources/${source.id}`, "DELETE");
    if (data) router.refresh();
  }

  async function refreshSource() {
    const data = await callApi(`/api/data-sources/${source.id}/refresh`, "POST");
    if (data) {
      setRefreshInfo(data.message ?? null);
      router.refresh();
    }
  }

  async function addExtract(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // Capturé avant le `await` : après une attente, l'événement a fini de
    // se propager et `e.currentTarget` devient null (comportement natif du
    // DOM), même sans pooling de SyntheticEvent.
    const form = e.currentTarget;
    const fd = new FormData(form);
    const body = {
      page: (fd.get("page") as string) || undefined,
      article: (fd.get("article") as string) || undefined,
      unit: (fd.get("unit") as string) || undefined,
      uncertainty: (fd.get("uncertainty") as string) || undefined,
      rawContent: (fd.get("rawContent") as string) || undefined,
      readable: fd.get("readable") === "on",
    };
    const data = await callApi(`/api/data-sources/${source.id}/extracts`, "POST", body);
    if (data) {
      form.reset();
      router.refresh();
    }
  }

  async function addProposition(extractId: string, e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const body = {
      targetField: fd.get("targetField"),
      oldValue: (fd.get("oldValue") as string) || undefined,
      newValue: fd.get("newValue"),
      justification: (fd.get("justification") as string) || undefined,
    };
    const data = await callApi(`/api/data-extracts/${extractId}/propositions`, "POST", body);
    if (data) {
      form.reset();
      router.refresh();
    }
  }

  async function decideProposition(id: string, decision: "VALIDATED" | "REJECTED") {
    const data = await callApi(`/api/data-propositions/${id}`, "PATCH", { decision });
    if (data) router.refresh();
  }

  async function uploadFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.currentTarget.files?.[0];
    if (!file) return;
    setLoading(true);
    setError("");
    try {
      const fd = new FormData();
      fd.set("file", file);
      const res = await fetch(`/api/data-sources/${source.id}/file`, { method: "POST", body: fd });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setError(typeof data?.error === "string" ? data.error : "Erreur lors du dépôt du fichier");
      } else {
        router.refresh();
      }
    } catch {
      setError("Erreur réseau");
    } finally {
      setLoading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function readWithAi() {
    const data = await callApi(`/api/data-sources/${source.id}/ai-read`, "POST");
    if (data) router.refresh();
  }

  const canAddExtracts = canCreate && !source.deletedAt && source.quarantineStatus === "CLEARED";
  const canReadWithAi = aiReadingEnabled && canAddExtracts && (source.filePathname || source.url);

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/data-sources" className="text-gray-500 hover:text-gray-700 transition-colors">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-gray-900">{source.reference}</h1>
          <p className="text-sm text-gray-500 mt-0.5">{ORIGIN_LABELS[source.origin]}{source.perimeter ? ` · ${source.perimeter}` : ""}</p>
        </div>
        <div className="flex items-center gap-2">
          {source.deletedAt ? (
            <span className="text-xs px-2 py-1 rounded-full font-medium bg-gray-100 text-gray-500">Invalidée</span>
          ) : source.quarantineStatus === "PENDING" ? (
            <span className="text-xs px-2 py-1 rounded-full font-medium bg-amber-100 text-amber-700">Quarantaine</span>
          ) : source.quarantineStatus === "REJECTED" ? (
            <span className="text-xs px-2 py-1 rounded-full font-medium bg-red-100 text-red-700">Rejetée</span>
          ) : (
            <span className="text-xs px-2 py-1 rounded-full font-medium bg-green-100 text-green-700">Quarantaine levée</span>
          )}
        </div>
      </div>

      {error && <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg p-3">{error}</div>}

      {!source.deletedAt && source.quarantineStatus === "PENDING" && canValidate && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 flex items-center justify-between">
          <p className="text-sm text-amber-800">Cette source est en quarantaine : aucun extrait ne peut en être tiré tant qu&apos;elle n&apos;est pas levée.</p>
          <div className="flex gap-2 shrink-0 ml-4">
            <button onClick={() => decideQuarantine("REJECTED")} disabled={loading} className="px-3 py-1.5 text-sm rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50">
              Rejeter
            </button>
            <button onClick={() => decideQuarantine("CLEARED")} disabled={loading} className="px-3 py-1.5 text-sm rounded-lg bg-[#145B8C] text-white hover:bg-[#0B1F33]">
              Lever la quarantaine
            </button>
          </div>
        </div>
      )}

      <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-gray-900">Métadonnées</h2>
          <div className="flex gap-2">
            {!source.deletedAt && source.origin !== "INTERNAL" && (
              <button onClick={refreshSource} disabled={loading} className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50">
                <RefreshCw className="w-3.5 h-3.5" /> Rafraîchir
              </button>
            )}
            {!source.deletedAt && canManage && (
              <button onClick={invalidateSource} disabled={loading} className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg border border-red-300 text-red-700 hover:bg-red-50">
                <Trash2 className="w-3.5 h-3.5" /> Invalider la source
              </button>
            )}
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
          <dt className="text-gray-500">URL</dt><dd className="text-gray-900">{source.url ?? "—"}</dd>
          <dt className="text-gray-500">Licence</dt><dd className="text-gray-900">{source.licence ?? "—"}</dd>
          <dt className="text-gray-500">Dernière tentative</dt><dd className="text-gray-900">{source.lastFetchedAt ? new Date(source.lastFetchedAt).toLocaleString("fr-FR") : "—"}</dd>
          <dt className="text-gray-500">Dernière réussite (cache)</dt><dd className="text-gray-900">{source.lastSuccessAt ? new Date(source.lastSuccessAt).toLocaleString("fr-FR") : "Aucune"}</dd>
        </dl>
        {refreshInfo && <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2">{refreshInfo}</p>}

        <div className="pt-2 border-t border-gray-100 flex items-center justify-between flex-wrap gap-2">
          {source.filePathname ? (
            <a
              href={`/api/data-sources/${source.id}/file`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 text-sm text-[#145B8C] hover:underline"
            >
              <Paperclip className="w-4 h-4" />
              Fichier joint{source.fileSize ? ` (${formatFileSize(source.fileSize)})` : ""}
            </a>
          ) : (
            <span className="text-sm text-gray-400">Aucun fichier joint</span>
          )}
          <div className="flex items-center gap-2">
            {!source.deletedAt && canManage && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  className="hidden"
                  accept=".pdf,.doc,.docx,.txt,.md,.csv,.html,.jpg,.jpeg,.png,.webp,.gif"
                  onChange={uploadFile}
                />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={loading}
                  className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" /> {source.filePathname ? "Remplacer le fichier" : "Déposer un fichier"}
                </button>
              </>
            )}
            {canReadWithAi && (
              <button
                onClick={readWithAi}
                disabled={loading}
                className="flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg bg-violet-600 text-white hover:bg-violet-700 disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" /> Lire avec l&apos;IA
              </button>
            )}
          </div>
        </div>
      </div>

      {canAddExtracts && (
        <form onSubmit={addExtract} className="bg-white border border-gray-200 rounded-xl p-5 space-y-3">
          <h2 className="font-semibold text-gray-900">Ajouter un extrait</h2>
          <div className="grid grid-cols-3 gap-3">
            <input name="page" placeholder="Page" className="border border-gray-300 rounded-lg px-3 py-2 text-sm" />
            <input name="article" placeholder="Article" className="border border-gray-300 rounded-lg px-3 py-2 text-sm" />
            <input name="unit" placeholder="Unité" className="border border-gray-300 rounded-lg px-3 py-2 text-sm" />
          </div>
          <input name="uncertainty" placeholder="Incertitude (facultatif)" className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
          <textarea name="rawContent" placeholder="Contenu brut (jamais interprété comme instruction)" rows={2} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm" />
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" name="readable" defaultChecked className="rounded" />
            Document lisible (sinon : revue humaine obligatoire avant toute proposition)
          </label>
          <button type="submit" disabled={loading} className="bg-[#145B8C] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-[#0B1F33] disabled:opacity-50">
            Ajouter l&apos;extrait
          </button>
        </form>
      )}

      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900">Extraits ({source.extracts.length})</h2>
        </div>
        {source.extracts.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <Database className="w-8 h-8 text-gray-300 mx-auto mb-2" />
            <p className="text-gray-400 text-sm">Aucun extrait</p>
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {source.extracts.map((extract) => {
              const canPropose = canCreate && !extract.invalidatedAt && extract.readable && !extract.requiresReview;
              return (
                <div key={extract.id} className="p-5 space-y-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <FileText className="w-4 h-4 text-gray-400" />
                    <span className="text-sm font-medium text-gray-900">
                      {extract.page ? `Page ${extract.page}` : ""}{extract.article ? ` · Art. ${extract.article}` : ""}
                      {!extract.page && !extract.article ? "Extrait" : ""}
                    </span>
                    {extract.invalidatedAt && <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-500">Invalidé (source retirée)</span>}
                    {extract.requiresReview && !extract.invalidatedAt && <span className="text-xs px-2 py-0.5 rounded-full bg-orange-100 text-orange-700">Revue obligatoire</span>}
                    <AiBadge origin={extract.origin} />
                  </div>
                  {extract.rawContent && <p className="text-xs text-gray-500 bg-gray-50 rounded-lg p-2 whitespace-pre-wrap">{extract.rawContent}</p>}

                  <div className="pl-6 space-y-2">
                    {extract.propositions.map((p) => (
                      <div key={p.id} className="flex items-center justify-between text-sm bg-gray-50 rounded-lg p-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-gray-900">{p.targetField}</span>
                          <span className="text-gray-500"> : {p.oldValue ?? "—"} → {p.newValue}</span>
                          <AiBadge origin={p.origin} />
                        </div>
                        {p.status === "PENDING" && canValidate ? (
                          <div className="flex gap-1.5 shrink-0 ml-3">
                            <button onClick={() => decideProposition(p.id, "REJECTED")} disabled={loading} className="text-xs px-2 py-1 rounded border border-gray-300 text-gray-700 hover:bg-white">Rejeter</button>
                            <button onClick={() => decideProposition(p.id, "VALIDATED")} disabled={loading} className="text-xs px-2 py-1 rounded bg-[#145B8C] text-white hover:bg-[#0B1F33]">Valider</button>
                          </div>
                        ) : (
                          <span className={`text-xs px-2 py-0.5 rounded-full shrink-0 ml-3 ${p.status === "VALIDATED" ? "bg-green-100 text-green-700" : p.status === "REJECTED" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700"}`}>
                            {p.status === "VALIDATED" ? "Validée" : p.status === "REJECTED" ? "Rejetée" : "En attente"}
                          </span>
                        )}
                      </div>
                    ))}

                    {canPropose && (
                      <form onSubmit={(e) => addProposition(extract.id, e)} className="grid grid-cols-2 gap-2 pt-1">
                        <input name="targetField" required placeholder="Champ visé (ex: Obligation.description)" className="col-span-2 border border-gray-300 rounded-lg px-3 py-1.5 text-sm" />
                        <input name="oldValue" placeholder="Ancienne valeur" className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm" />
                        <input name="newValue" required placeholder="Nouvelle valeur" className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm" />
                        <input name="justification" placeholder="Justification" className="col-span-2 border border-gray-300 rounded-lg px-3 py-1.5 text-sm" />
                        <button type="submit" disabled={loading} className="col-span-2 text-sm border border-gray-300 rounded-lg px-3 py-1.5 hover:bg-gray-50">
                          Proposer
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
