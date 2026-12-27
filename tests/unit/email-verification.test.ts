import { afterEach, describe, expect, it, vi } from "vitest";
import { createEmailVerificationToken, verifyEmailVerificationToken } from "@/lib/email-verification";

describe("createEmailVerificationToken / verifyEmailVerificationToken", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("round-trips: a freshly issued token verifies back to the same user id", () => {
    const token = createEmailVerificationToken("user-123");
    expect(verifyEmailVerificationToken(token)).toBe("user-123");
  });

  it("rejects a tampered signature", () => {
    const token = createEmailVerificationToken("user-123");
    const tampered = token.slice(0, -4) + "0000";
    expect(verifyEmailVerificationToken(tampered)).toBeNull();
  });

  it("rejects a token issued for a different user id", () => {
    const tokenForOther = createEmailVerificationToken("someone-else");
    expect(verifyEmailVerificationToken(tokenForOther)).not.toBe("user-123");
  });

  it("rejects malformed input", () => {
    expect(verifyEmailVerificationToken("not-a-token")).toBeNull();
    expect(verifyEmailVerificationToken("")).toBeNull();
    expect(verifyEmailVerificationToken("a.b.c")).toBeNull();
  });

  it("rejects a token once its 7-day validity has elapsed", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const token = createEmailVerificationToken("user-123");
    expect(verifyEmailVerificationToken(token)).toBe("user-123");

    vi.setSystemTime(new Date("2026-01-09T00:00:00Z")); // +8 jours
    expect(verifyEmailVerificationToken(token)).toBeNull();
  });
});
