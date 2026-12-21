import { describe, expect, it } from "vitest";
import { generateActivationToken, hashActivationToken, buildActivationUrl } from "@/lib/activation";

describe("generateActivationToken", () => {
  it("génère un jeton opaque et son empreinte SHA-256, jamais stockés identiques", () => {
    const { token, tokenHash } = generateActivationToken();
    expect(token).toHaveLength(64); // 32 octets en hex
    expect(tokenHash).toHaveLength(64);
    expect(tokenHash).not.toBe(token);
  });

  it("deux générations successives produisent des jetons distincts", () => {
    const a = generateActivationToken();
    const b = generateActivationToken();
    expect(a.token).not.toBe(b.token);
  });

  it("hashActivationToken retrouve la même empreinte que celle générée", () => {
    const { token, tokenHash } = generateActivationToken();
    expect(hashActivationToken(token)).toBe(tokenHash);
  });
});

describe("buildActivationUrl", () => {
  it("inclut le jeton en paramètre de requête", () => {
    const url = buildActivationUrl("abc123");
    expect(url).toContain("/activate?token=abc123");
  });
});
