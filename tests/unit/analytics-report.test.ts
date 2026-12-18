import { describe, it, expect } from "vitest";
import { buildReportEmailHtml } from "@/lib/analytics-report";
import type { SnapshotComputationResult } from "@/lib/metrics";

function metric(overrides: Partial<SnapshotComputationResult> = {}): SnapshotComputationResult {
  return {
    key: "critical_risks_count",
    name: "Risques critiques",
    unit: "count",
    status: "created",
    value: 2,
    masked: false,
    sampleSize: 10,
    minSampleSize: 0,
    ...overrides,
  };
}

describe("buildReportEmailHtml", () => {
  const periodStart = new Date(2026, 11, 1);
  const periodEnd = new Date(2026, 11, 31, 23, 59, 59, 999);

  it("affiche la valeur réelle d'une métrique non masquée", () => {
    const html = buildReportEmailHtml("Acme SAS", periodStart, periodEnd, [metric({ value: 3, unit: "count" })]);
    expect(html).toContain("Risques critiques");
    expect(html).toContain(">3<");
  });

  it("affiche un pourcentage avec son symbole", () => {
    const html = buildReportEmailHtml("Acme SAS", periodStart, periodEnd, [
      metric({ key: "training_completion_rate", name: "Taux de formation", unit: "%", value: 80 }),
    ]);
    expect(html).toContain("80%");
  });

  it("n'affiche jamais une valeur devinée pour une métrique masquée — affiche « Masqué » à la place", () => {
    const html = buildReportEmailHtml("Acme SAS", periodStart, periodEnd, [
      metric({ masked: true, value: null, sampleSize: 1, minSampleSize: 5 }),
    ]);
    expect(html).toContain("Masqué");
    expect(html).toContain("5");
  });

  it("affiche un tiret pour une valeur nulle non masquée (pas de donnée applicable)", () => {
    const html = buildReportEmailHtml("Acme SAS", periodStart, periodEnd, [metric({ value: null, masked: false })]);
    expect(html).toContain("—");
  });

  it("inclut le nom de l'organisation et la période dans l'en-tête", () => {
    const html = buildReportEmailHtml("Acme SAS", periodStart, periodEnd, [metric()]);
    expect(html).toContain("Acme SAS");
    expect(html).toContain("01/12/2026");
    expect(html).toContain("31/12/2026");
  });
});
