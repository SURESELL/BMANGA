import { describe, it, expect } from "vitest";
import { canTransitionObservationStatus, canEscalateObservation } from "@/lib/safety-observations";

describe("canTransitionObservationStatus", () => {
  it("autorise un statut identique (no-op)", () => {
    expect(canTransitionObservationStatus("OPEN", "OPEN").allowed).toBe(true);
  });

  it("autorise la progression normale OPEN -> REVIEWED -> CLOSED", () => {
    expect(canTransitionObservationStatus("OPEN", "REVIEWED").allowed).toBe(true);
    expect(canTransitionObservationStatus("REVIEWED", "CLOSED").allowed).toBe(true);
  });

  it("autorise de sauter directement OPEN -> CLOSED", () => {
    expect(canTransitionObservationStatus("OPEN", "CLOSED").allowed).toBe(true);
  });

  it("refuse de revenir en arrière (REVIEWED -> OPEN)", () => {
    const result = canTransitionObservationStatus("REVIEWED", "OPEN");
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/en arrière/i);
  });

  it("autorise d'escalader depuis OPEN ou REVIEWED", () => {
    expect(canTransitionObservationStatus("OPEN", "ESCALATED").allowed).toBe(true);
    expect(canTransitionObservationStatus("REVIEWED", "ESCALATED").allowed).toBe(true);
  });

  it("refuse tout changement depuis CLOSED ou ESCALATED (définitifs)", () => {
    expect(canTransitionObservationStatus("CLOSED", "OPEN").allowed).toBe(false);
    expect(canTransitionObservationStatus("CLOSED", "REVIEWED").allowed).toBe(false);
    expect(canTransitionObservationStatus("ESCALATED", "CLOSED").allowed).toBe(false);
    expect(canTransitionObservationStatus("ESCALATED", "ESCALATED").allowed).toBe(true); // no-op autorisé
  });
});

describe("canEscalateObservation", () => {
  it("refuse une escalade sans incident désigné", () => {
    expect(canEscalateObservation({}).allowed).toBe(false);
    expect(canEscalateObservation({ escalatedIncidentId: "" }).allowed).toBe(false);
    expect(canEscalateObservation({ escalatedIncidentId: "   " }).allowed).toBe(false);
  });

  it("accepte une escalade avec un incident désigné", () => {
    expect(canEscalateObservation({ escalatedIncidentId: "incident-123" }).allowed).toBe(true);
  });
});
