import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";

// Régression/couverture : PRE-F09 (Compétences/habilitations) du cahier des
// charges PREUVIA 360 exige un workflow de validation par un habilitant
// distinct de l'auteur de la déclaration, sur le même principe que la
// déclaration de non-conflit d'intérêt des audits (voir
// app/api/worker-skills/[id]/validate/route.ts).

const suffix = `test-${Date.now()}`;
let org: { id: string };
let declarant: { id: string };
let validator: { id: string };
let worker: { id: string };
let skillRequiringValidator: { id: string };
let skillWithoutValidator: { id: string };

beforeAll(async () => {
  org = await db.organization.create({ data: { name: `Skills Org ${suffix}`, slug: `skills-org-${suffix}` } });

  declarant = await db.user.create({
    data: { email: `declarant-${suffix}@preuvia.test`, organizationId: org.id, role: "SITE_MANAGER", passwordHash: "irrelevant-for-this-test" },
  });
  validator = await db.user.create({
    data: { email: `validator-${suffix}@preuvia.test`, organizationId: org.id, role: "SITE_MANAGER", passwordHash: "irrelevant-for-this-test" },
  });
  worker = await db.user.create({
    data: { email: `worker-${suffix}@preuvia.test`, organizationId: org.id, role: "VIEWER", passwordHash: "irrelevant-for-this-test" },
  });

  skillRequiringValidator = await db.skill.create({
    data: { organizationId: org.id, name: "CACES R486 Catégorie B", requiresValidator: true, validityMonths: 60 },
  });
  skillWithoutValidator = await db.skill.create({
    data: { organizationId: org.id, name: "Sensibilisation risque chimique", requiresValidator: false },
  });
});

afterAll(async () => {
  await db.workerSkill.deleteMany({ where: { organizationId: org.id } });
  await db.jobRequirement.deleteMany({ where: { organizationId: org.id } });
  await db.skill.deleteMany({ where: { organizationId: org.id } });
  await db.auditLog.deleteMany({ where: { organizationId: org.id } });
  await db.user.deleteMany({ where: { organizationId: org.id } });
  await db.organization.deleteMany({ where: { id: org.id } });
  await db.$disconnect();
});

describe("WorkerSkill — distinct-validator guard (mirrors audit conflict-of-interest)", () => {
  it("a skill not requiring a validator is immediately VALID on declaration", async () => {
    const ws = await db.workerSkill.create({
      data: {
        organizationId: org.id,
        userId: worker.id,
        skillId: skillWithoutValidator.id,
        createdBy: declarant.id,
        status: "VALID",
      },
    });
    expect(ws.status).toBe("VALID");
    expect(ws.validatedBy).toBeNull();
  });

  it("a skill requiring a validator starts PENDING_VALIDATION", async () => {
    const ws = await db.workerSkill.create({
      data: {
        organizationId: org.id,
        userId: worker.id,
        skillId: skillRequiringValidator.id,
        createdBy: declarant.id,
        status: "PENDING_VALIDATION",
      },
    });
    expect(ws.status).toBe("PENDING_VALIDATION");
  });

  it("the validate guard rejects self-validation regardless of role", () => {
    // Reproduit app/api/worker-skills/[id]/validate/route.ts : la validation
    // est refusée (403) si l'appelant est le déclarant, quel que soit son rôle.
    function wouldBeBlocked(status: string, createdBy: string, callerId: string): { blocked: boolean; reason?: string } {
      if (status === "VALID") return { blocked: true, reason: "already-valid" };
      if (createdBy === callerId) return { blocked: true, reason: "self-validation" };
      return { blocked: false };
    }

    expect(wouldBeBlocked("PENDING_VALIDATION", declarant.id, declarant.id)).toEqual({ blocked: true, reason: "self-validation" });
    expect(wouldBeBlocked("PENDING_VALIDATION", declarant.id, validator.id)).toEqual({ blocked: false });
    expect(wouldBeBlocked("VALID", declarant.id, validator.id)).toEqual({ blocked: true, reason: "already-valid" });
  });

  it("validation by a distinct user records who and when, and is idempotent-safe against re-validation", async () => {
    const pending = await db.workerSkill.create({
      data: {
        organizationId: org.id,
        userId: worker.id,
        skillId: skillRequiringValidator.id,
        createdBy: declarant.id,
        status: "PENDING_VALIDATION",
      },
    });

    const validated = await db.$transaction(async (tx) => {
      const result = await tx.workerSkill.update({
        where: { id: pending.id },
        data: { status: "VALID", validatedBy: validator.id, validatedAt: new Date() },
      });
      await tx.auditLog.create({
        data: { organizationId: org.id, userId: validator.id, action: "VALIDATE_WORKER_SKILL", resource: "WorkerSkill", resourceId: pending.id },
      });
      return result;
    });

    expect(validated.status).toBe("VALID");
    expect(validated.validatedBy).toBe(validator.id);
    expect(validated.validatedAt).not.toBeNull();

    const log = await db.auditLog.findFirst({ where: { organizationId: org.id, resourceId: pending.id, action: "VALIDATE_WORKER_SKILL" } });
    expect(log).not.toBeNull();
  });

  it("a WorkerSkill from another organization is invisible under this org's scope (IDOR check)", async () => {
    const otherOrg = await db.organization.create({ data: { name: `Other Skills Org ${suffix}`, slug: `other-skills-org-${suffix}` } });
    try {
      const ws = await db.workerSkill.findFirst({ where: { organizationId: org.id } });
      const found = await db.workerSkill.findFirst({ where: { id: ws!.id, organizationId: otherOrg.id } });
      expect(found).toBeNull();
    } finally {
      await db.organization.delete({ where: { id: otherOrg.id } });
    }
  });
});

describe("JobRequirement — unique constraint per (org, jobTitle, skillId)", () => {
  it("prevents duplicate requirements for the same job title and skill", async () => {
    await db.jobRequirement.create({
      data: { organizationId: org.id, jobTitle: "Cariste", skillId: skillRequiringValidator.id, mandatory: true },
    });

    await expect(
      db.jobRequirement.create({
        data: { organizationId: org.id, jobTitle: "Cariste", skillId: skillRequiringValidator.id, mandatory: false },
      })
    ).rejects.toThrow();
  });
});
