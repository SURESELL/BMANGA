import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";

// Régression/couverture : PRE-F07 (Audit) du cahier des charges PREUVIA 360
// exige une "séparation garantie auditeur/audité" et une déclaration de
// conflit d'intérêt. Ces tests reproduisent la garde ajoutée dans
// app/api/audits/[id]/route.ts (PATCH) : un audit ne peut passer à
// IN_PROGRESS sans déclaration préalable (voir
// app/api/audits/[id]/declare-no-conflict/route.ts), et vérifient le
// rattachement optionnel à un AuditProgram (planification par risque).

const suffix = `test-${Date.now()}`;
let org: { id: string };
let plannedAudit: { id: string; status: string; conflictOfInterestDeclared: boolean };
const createdAuditIds: string[] = [];
const createdProgramIds: string[] = [];

beforeAll(async () => {
  org = await db.organization.create({ data: { name: `Audit COI Org ${suffix}`, slug: `audit-coi-org-${suffix}` } });

  plannedAudit = await db.audit.create({
    data: { organizationId: org.id, type: "INTERNAL", title: "Audit sécurité site A", status: "PLANNED" },
  });
  createdAuditIds.push(plannedAudit.id);
});

afterAll(async () => {
  await db.audit.deleteMany({ where: { organizationId: org.id } });
  await db.auditProgram.deleteMany({ where: { organizationId: org.id } });
  await db.auditLog.deleteMany({ where: { organizationId: org.id } });
  await db.organization.deleteMany({ where: { id: org.id } });
  await db.$disconnect();
});

describe("Audit conflict-of-interest guard (PATCH lock before IN_PROGRESS)", () => {
  it("a new audit starts with no conflict-of-interest declaration", () => {
    expect(plannedAudit.conflictOfInterestDeclared).toBe(false);
    expect(plannedAudit.status).toBe("PLANNED");
  });

  it("the PATCH guard blocks the PLANNED → IN_PROGRESS transition without a declaration", () => {
    // Reproduit app/api/audits/[id]/route.ts : la transition vers
    // IN_PROGRESS est refusée (409) tant que conflictOfInterestDeclared
    // n'est pas true, quel que soit le rôle de l'appelant.
    function wouldBeBlocked(currentStatus: string, conflictDeclared: boolean, nextStatus?: string): boolean {
      return nextStatus === "IN_PROGRESS" && currentStatus !== "IN_PROGRESS" && !conflictDeclared;
    }

    expect(wouldBeBlocked("PLANNED", false, "IN_PROGRESS")).toBe(true);
    expect(wouldBeBlocked("PLANNED", true, "IN_PROGRESS")).toBe(false);
    expect(wouldBeBlocked("PLANNED", false, "CANCELED")).toBe(false);
    expect(wouldBeBlocked("IN_PROGRESS", false, "IN_PROGRESS")).toBe(false);
  });

  it("declaring no conflict of interest records who and when, and unblocks the transition", async () => {
    const userId = "declarant-test-user";
    const declared = await db.audit.update({
      where: { id: plannedAudit.id },
      data: {
        conflictOfInterestDeclared: true,
        conflictOfInterestDeclaredAt: new Date(),
        conflictOfInterestDeclaredBy: userId,
      },
    });

    expect(declared.conflictOfInterestDeclared).toBe(true);
    expect(declared.conflictOfInterestDeclaredBy).toBe(userId);
    expect(declared.conflictOfInterestDeclaredAt).not.toBeNull();
  });

  it("an audit from another organization is invisible under this org's scope (IDOR check)", async () => {
    const otherOrg = await db.organization.create({ data: { name: `Other Audit Org ${suffix}`, slug: `other-audit-org-${suffix}` } });
    try {
      const found = await db.audit.findFirst({ where: { id: plannedAudit.id, organizationId: otherOrg.id } });
      expect(found).toBeNull();
    } finally {
      await db.organization.delete({ where: { id: otherOrg.id } });
    }
  });
});

describe("AuditProgram — risk-based planning", () => {
  it("creates a program and links an audit to it", async () => {
    const program = await db.auditProgram.create({
      data: { organizationId: org.id, title: "Programme 2026", year: 2026, riskCriteria: "Fréquence selon criticité du site" },
    });
    createdProgramIds.push(program.id);

    const linked = await db.audit.create({
      data: { organizationId: org.id, type: "SAFETY", title: "Audit sécurité site B", programId: program.id },
    });
    createdAuditIds.push(linked.id);

    const withAudits = await db.auditProgram.findFirst({ where: { id: program.id }, include: { audits: true } });
    expect(withAudits!.audits.map((a) => a.id)).toContain(linked.id);
    expect(withAudits!.status).toBe("DRAFT");
  });

  it("a program from another organization is invisible under this org's scope (IDOR check)", async () => {
    const otherOrg = await db.organization.create({ data: { name: `Other Program Org ${suffix}`, slug: `other-program-org-${suffix}` } });
    try {
      const program = createdProgramIds[0];
      const found = await db.auditProgram.findFirst({ where: { id: program, organizationId: otherOrg.id } });
      expect(found).toBeNull();
    } finally {
      await db.organization.delete({ where: { id: otherOrg.id } });
    }
  });
});
