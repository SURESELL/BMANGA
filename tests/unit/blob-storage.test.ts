import { afterEach, describe, expect, it, vi } from "vitest";
import { extensionForMimeType, uploadImage, validateImageUpload } from "@/lib/blob-storage";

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
    expect(extensionForMimeType("application/pdf")).toBe("bin");
  });
});

describe("uploadImage", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("simule le dépôt sans BLOB_READ_WRITE_TOKEN (environnement de test)", async () => {
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
    const result = await uploadImage(new Blob(["x"]), "risk-measures/org/measure/file.jpg");
    expect(result.simulated).toBe(true);
    expect(result.url).toContain("risk-measures/org/measure/file.jpg");
  });
});
