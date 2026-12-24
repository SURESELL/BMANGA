import { afterEach, describe, expect, it, vi } from "vitest";
import {
  downloadImage,
  downloadImageBytes,
  extensionForMimeType,
  hasBlobCredentials,
  shouldServeInline,
  uploadImage,
  validateDocumentUpload,
  validateImageUpload,
} from "@/lib/blob-storage";

describe("validateImageUpload", () => {
  it("accepte les formats et tailles autorisés", () => {
    expect(validateImageUpload("image/jpeg", 1024)).toEqual({ ok: true });
    expect(validateImageUpload("image/png", 1024)).toEqual({ ok: true });
    expect(validateImageUpload("image/webp", 1024)).toEqual({ ok: true });
  });

  it("refuse un format non pris en charge", () => {
    const result = validateImageUpload("application/pdf", 1024);
    expect(result.ok).toBe(false);
  });

  it("refuse un fichier trop volumineux (> 8 Mo)", () => {
    const result = validateImageUpload("image/jpeg", 9 * 1024 * 1024);
    expect(result.ok).toBe(false);
  });

  it("refuse un fichier vide", () => {
    const result = validateImageUpload("image/jpeg", 0);
    expect(result.ok).toBe(false);
  });
});

describe("extensionForMimeType", () => {
  it("associe chaque type MIME à son extension", () => {
    expect(extensionForMimeType("image/jpeg")).toBe("jpg");
    expect(extensionForMimeType("image/png")).toBe("png");
    expect(extensionForMimeType("image/webp")).toBe("webp");
  });

  it("retombe sur bin pour un type inconnu", () => {
    expect(extensionForMimeType("application/zip")).toBe("bin");
  });
});

describe("validateDocumentUpload", () => {
  it("accepte les formats de document du parcours DATA", () => {
    expect(validateDocumentUpload("application/pdf", 1024)).toEqual({ ok: true });
    expect(validateDocumentUpload("image/jpeg", 1024)).toEqual({ ok: true });
    expect(validateDocumentUpload("text/plain", 1024)).toEqual({ ok: true });
    expect(validateDocumentUpload("text/html", 1024)).toEqual({ ok: true });
    expect(validateDocumentUpload("application/vnd.openxmlformats-officedocument.wordprocessingml.document", 1024)).toEqual({ ok: true });
    expect(validateDocumentUpload("application/msword", 1024)).toEqual({ ok: true });
  });

  it("refuse un format hors allowlist (ex: exécutable)", () => {
    const result = validateDocumentUpload("application/x-msdownload", 1024);
    expect(result.ok).toBe(false);
  });

  it("refuse un fichier trop volumineux (> 20 Mo)", () => {
    const result = validateDocumentUpload("application/pdf", 21 * 1024 * 1024);
    expect(result.ok).toBe(false);
  });

  it("refuse un fichier vide", () => {
    const result = validateDocumentUpload("application/pdf", 0);
    expect(result.ok).toBe(false);
  });
});

describe("shouldServeInline", () => {
  it("affiche les images et le PDF inline", () => {
    expect(shouldServeInline("image/jpeg")).toBe(true);
    expect(shouldServeInline("image/png")).toBe(true);
    expect(shouldServeInline("image/webp")).toBe(true);
    expect(shouldServeInline("application/pdf")).toBe(true);
  });

  it("force le téléchargement pour text/html (sinon la page serait rendue par le navigateur)", () => {
    expect(shouldServeInline("text/html")).toBe(false);
  });

  it("force le téléchargement pour les autres formats de document", () => {
    expect(shouldServeInline("text/plain")).toBe(false);
    expect(shouldServeInline("text/csv")).toBe(false);
    expect(shouldServeInline("text/markdown")).toBe(false);
    expect(shouldServeInline("application/msword")).toBe(false);
    expect(shouldServeInline("application/vnd.openxmlformats-officedocument.wordprocessingml.document")).toBe(false);
  });
});

describe("hasBlobCredentials", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("faux sans BLOB_READ_WRITE_TOKEN ni BLOB_STORE_ID", () => {
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
    vi.stubEnv("BLOB_STORE_ID", "");
    expect(hasBlobCredentials()).toBe(false);
  });

  it("vrai avec BLOB_READ_WRITE_TOKEN (ancien schéma)", () => {
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "vercel_blob_rw_xxx");
    vi.stubEnv("BLOB_STORE_ID", "");
    expect(hasBlobCredentials()).toBe(true);
  });

  it("vrai avec BLOB_STORE_ID seul (store relié par OIDC, sans jeton statique)", () => {
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
    vi.stubEnv("BLOB_STORE_ID", "store_abc123");
    expect(hasBlobCredentials()).toBe(true);
  });
});

describe("uploadImage", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("simule le dépôt sans identifiants Blob (environnement de test)", async () => {
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
    vi.stubEnv("BLOB_STORE_ID", "");
    const result = await uploadImage(new Blob(["x"]), "risk-measures/org/measure/file.jpg");
    expect(result.simulated).toBe(true);
    expect(result.pathname).toBe("risk-measures/org/measure/file.jpg");
  });
});

describe("downloadImage", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("renvoie null sans identifiants Blob (rien de réel à lire)", async () => {
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
    vi.stubEnv("BLOB_STORE_ID", "");
    expect(await downloadImage("risk-measures/org/measure/file.jpg")).toBeNull();
  });
});

describe("downloadImageBytes", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("renvoie null sans identifiants Blob (rien de réel à lire)", async () => {
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
    vi.stubEnv("BLOB_STORE_ID", "");
    expect(await downloadImageBytes("data-sources/org/source/file.pdf")).toBeNull();
  });
});
