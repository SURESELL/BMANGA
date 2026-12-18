import { describe, it, expect } from "vitest";
import { selectActionsForExport, sha256Hex, MAX_EXPORT_ACTIONS } from "@/lib/duerp-export";

function action(overrides: Partial<{ id: string; title: string; priority: number; dueDate: Date | null; createdAt: Date }> = {}) {
  return {
    id: "a1",
    title: "Action",
    priority: 3,
    dueDate: null as Date | null,
    createdAt: new Date("2026-01-01"),
    ...overrides,
  };
}

describe("selectActionsForExport", () => {
  it("ne retient que les actions avec un titre renseigné", () => {
    const { selected, totalEligible } = selectActionsForExport([
      action({ id: "a1", title: "Vraie action" }),
      action({ id: "a2", title: "   " }),
    ]);
    expect(selected.map((a) => a.id)).toEqual(["a1"]);
    expect(totalEligible).toBe(1);
  });

  it("limite à MAX_EXPORT_ACTIONS même si plus d'actions existent", () => {
    const actions = Array.from({ length: 8 }, (_, i) => action({ id: `a${i}`, priority: i }));
    const { selected, missingCount } = selectActionsForExport(actions);
    expect(selected).toHaveLength(MAX_EXPORT_ACTIONS);
    expect(missingCount).toBe(0);
  });

  it("ne complète jamais artificiellement en dessous de 5 et signale le manque", () => {
    const actions = [action({ id: "a1" }), action({ id: "a2" })];
    const { selected, missingCount, totalEligible } = selectActionsForExport(actions);
    expect(selected).toHaveLength(2);
    expect(totalEligible).toBe(2);
    expect(missingCount).toBe(3);
  });

  it("priorise par priority croissante puis par échéance puis par création", () => {
    const { selected } = selectActionsForExport([
      action({ id: "low-prio", priority: 5 }),
      action({ id: "critical", priority: 1 }),
      action({ id: "mid", priority: 3 }),
    ]);
    expect(selected.map((a) => a.id)).toEqual(["critical", "mid", "low-prio"]);
  });
});

describe("sha256Hex", () => {
  it("produit un condensat stable et déterministe", () => {
    const buf = Buffer.from("contenu identique");
    expect(sha256Hex(buf)).toBe(sha256Hex(Buffer.from("contenu identique")));
  });

  it("produit des condensats différents pour des contenus différents", () => {
    expect(sha256Hex(Buffer.from("a"))).not.toBe(sha256Hex(Buffer.from("b")));
  });
});
