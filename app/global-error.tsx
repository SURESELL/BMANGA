"use client";

import { useEffect } from "react";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="fr">
      <body>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: "100vh", textAlign: "center", padding: "0 1rem", fontFamily: "system-ui, sans-serif" }}>
          <h1 style={{ fontSize: "1.125rem", fontWeight: 600, color: "#111827" }}>Une erreur est survenue</h1>
          <p style={{ fontSize: "0.875rem", color: "#6B7280", marginTop: "0.25rem", maxWidth: "28rem" }}>
            L&apos;application n&apos;a pas pu s&apos;afficher. Veuillez réessayer.
          </p>
          <button
            type="button"
            onClick={reset}
            style={{ marginTop: "1.5rem", backgroundColor: "#145B8C", color: "white", padding: "0.5rem 1rem", borderRadius: "0.5rem", fontSize: "0.875rem", fontWeight: 500, border: "none", cursor: "pointer" }}
          >
            Réessayer
          </button>
        </div>
      </body>
    </html>
  );
}
