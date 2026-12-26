"use client";

import { useState } from "react";
import { ExternalLink, Check } from "lucide-react";

export function ShareCertificateButton({ verifyUrl }: { verifyUrl: string }) {
  const [copied, setCopied] = useState(false);

  async function handleClick() {
    if (typeof navigator !== "undefined" && "share" in navigator) {
      try {
        await navigator.share({ url: verifyUrl, title: "Vérifier ce certificat" });
        return;
      } catch {
        // L'utilisateur a annulé le partage natif, ou l'API a échoué : on
        // bascule sur la copie du lien plutôt que de ne rien faire.
      }
    }
    await navigator.clipboard.writeText(verifyUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className="flex-1 flex items-center justify-center gap-1.5 text-xs font-medium text-gray-600 border border-gray-200 py-1.5 rounded-lg hover:bg-gray-50 transition-colors"
    >
      {copied ? (
        <>
          <Check className="w-3 h-3 text-green-600" /> Lien copié
        </>
      ) : (
        <>
          <ExternalLink className="w-3 h-3" /> Partager
        </>
      )}
    </button>
  );
}
