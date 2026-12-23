import { describe, expect, it, vi, beforeEach } from "vitest";

const lookupMock = vi.fn();
vi.mock("node:dns/promises", () => ({
  default: { lookup: (...args: unknown[]) => lookupMock(...args) },
}));

import { checkUrlSafety } from "@/lib/ssrf-guard";

describe("checkUrlSafety", () => {
  beforeEach(() => {
    lookupMock.mockReset();
  });

  it("refuse un schéma autre que http/https", async () => {
    const result = await checkUrlSafety("file:///etc/passwd");
    expect(result.safe).toBe(false);
  });

  it("refuse une URL invalide", async () => {
    const result = await checkUrlSafety("pas une url");
    expect(result.safe).toBe(false);
  });

  it("refuse localhost explicitement", async () => {
    const result = await checkUrlSafety("http://localhost/secret");
    expect(result.safe).toBe(false);
  });

  it.each([
    "http://127.0.0.1/",
    "http://10.0.0.5/",
    "http://172.16.0.1/",
    "http://172.31.255.255/",
    "http://192.168.1.1/",
    "http://169.254.169.254/latest/meta-data/", // métadonnées cloud
    "http://100.64.0.1/",
    "http://[::1]/",
    "http://[fe80::1]/",
    "http://[fc00::1]/",
  ])("refuse une IP littérale privée/réservée (%s)", async (url) => {
    const result = await checkUrlSafety(url);
    expect(result.safe).toBe(false);
  });

  it("accepte une IP littérale publique", async () => {
    const result = await checkUrlSafety("http://93.184.216.34/");
    expect(result.safe).toBe(true);
  });

  it("refuse un nom d'hôte qui résout vers une IP privée (DNS rebinding)", async () => {
    lookupMock.mockResolvedValue([{ address: "127.0.0.1", family: 4 }]);
    const result = await checkUrlSafety("https://exemple-interne.test/");
    expect(result.safe).toBe(false);
    expect(result.reason).toMatch(/interne/i);
  });

  it("accepte un nom d'hôte qui résout vers une IP publique", async () => {
    lookupMock.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
    const result = await checkUrlSafety("https://exemple-externe.test/");
    expect(result.safe).toBe(true);
  });

  it("refuse si la résolution DNS échoue", async () => {
    lookupMock.mockRejectedValue(new Error("ENOTFOUND"));
    const result = await checkUrlSafety("https://introuvable.test/");
    expect(result.safe).toBe(false);
  });

  it("refuse si une seule des adresses résolues est privée", async () => {
    lookupMock.mockResolvedValue([
      { address: "93.184.216.34", family: 4 },
      { address: "10.0.0.1", family: 4 },
    ]);
    const result = await checkUrlSafety("https://multi-adresses.test/");
    expect(result.safe).toBe(false);
  });
});
