import { describe, expect, it } from "vitest";
import { isConsultantAccessActive, hasModuleAccess, hasSiteAccess } from "@/lib/consultant/access";

describe("isConsultantAccessActive", () => {
  it("refuse un accès REVOKED", () => {
    expect(isConsultantAccessActive({ status: "REVOKED", validUntil: null })).toBe(false);
  });

  it("autorise un accès ACTIVE sans date de fin", () => {
    expect(isConsultantAccessActive({ status: "ACTIVE", validUntil: null })).toBe(true);
  });

  it("autorise un accès ACTIVE dont la date de fin est dans le futur", () => {
    const future = new Date(Date.now() + 24 * 60 * 60 * 1000);
    expect(isConsultantAccessActive({ status: "ACTIVE", validUntil: future })).toBe(true);
  });

  it("refuse un accès ACTIVE dont la date de fin est dépassée (mandat expiré)", () => {
    const past = new Date(Date.now() - 24 * 60 * 60 * 1000);
    expect(isConsultantAccessActive({ status: "ACTIVE", validUntil: past })).toBe(false);
  });
});

describe("hasModuleAccess", () => {
  it("autorise tous les modules si allowedModules est vide", () => {
    expect(hasModuleAccess({ allowedModules: [] }, "duerp")).toBe(true);
    expect(hasModuleAccess({ allowedModules: [] }, "chemical")).toBe(true);
  });

  it("autorise seulement les modules listés sinon", () => {
    expect(hasModuleAccess({ allowedModules: ["duerp", "risks"] }, "duerp")).toBe(true);
    expect(hasModuleAccess({ allowedModules: ["duerp", "risks"] }, "chemical")).toBe(false);
  });
});

describe("hasSiteAccess", () => {
  it("autorise tous les sites si allowedSiteIds est vide", () => {
    expect(hasSiteAccess({ allowedSiteIds: [] }, "site-1")).toBe(true);
  });

  it("autorise seulement les sites listés sinon", () => {
    expect(hasSiteAccess({ allowedSiteIds: ["site-1"] }, "site-1")).toBe(true);
    expect(hasSiteAccess({ allowedSiteIds: ["site-1"] }, "site-2")).toBe(false);
  });
});
