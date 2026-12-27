import { describe, expect, it } from "vitest";
import { escapeHtml, safeCompare } from "@/lib/api-utils";

// Régression : app/api/cron/analytics-reports/route.ts comparait
// CRON_SECRET avec `!==`, une comparaison de chaînes qui sort dès le
// premier octet différent (fuite de temps théorique, CWE-208).
describe("safeCompare", () => {
  it("returns true for identical secrets", () => {
    expect(safeCompare("Bearer abc123", "Bearer abc123")).toBe(true);
  });

  it("returns false for different secrets of the same length", () => {
    expect(safeCompare("Bearer abc123", "Bearer xyz789")).toBe(false);
  });

  it("returns false for secrets of different lengths, without throwing", () => {
    expect(() => safeCompare("short", "a-much-longer-secret-value")).not.toThrow();
    expect(safeCompare("short", "a-much-longer-secret-value")).toBe(false);
  });

  it("returns false comparing against an empty string", () => {
    expect(safeCompare("", "Bearer abc123")).toBe(false);
  });
});

// Régression : lib/activation.ts et lib/consultation-requests.ts
// interpolaient un nom (utilisateur invité, organisation) directement dans
// un gabarit d'e-mail HTML sans échappement — un nom contenant une balise
// apparaissait telle quelle dans l'e-mail envoyé.
describe("escapeHtml", () => {
  it("escapes the five HTML-significant characters", () => {
    expect(escapeHtml(`<a href="x">&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;");
  });

  it("leaves ordinary text untouched", () => {
    expect(escapeHtml("Acme Sécurité & Fils")).toBe("Acme Sécurité &amp; Fils");
  });

  it("neutralizes an injected link/script so it renders as inert text", () => {
    const malicious = `<script>alert(1)</script><a href="https://evil.example">clique ici</a>`;
    const escaped = escapeHtml(malicious);
    expect(escaped).not.toContain("<script>");
    expect(escaped).not.toContain("<a href=");
  });
});
