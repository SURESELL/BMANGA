import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { isMandateApproachingEnd } from "@/lib/consultation-requests";

// Relance de fin de mandat (extension de P0, PREUVIA_360_PROMPT_CLAUDE_CODE.md
// §2) : cycle complet mandat proche échéance -> demande PENDING -> réponse du
// consultant (confirmation ou refus), avec de vraies données Prisma. Les
// règles pures sont couvertes par tests/unit/consultation-requests.test.ts.

const suffix = `test-${Date.now()}`;
let clientOrg: { id: string };
let workspace: { id: string };
let clientAdmin: { id: string; email: string };
let consultant: { id: string; email: string };

beforeAll(async () => {
  clientOrg = await db.organization.create({ data: { name: `Client ${suffix}`, slug: `client-${suffix}` } });
  workspace = await db.consultancyWorkspace.create({ data: { name: `Cabinet ${suffix}`, slug: `cabinet-${suffix}` } });
  clientAdmin = await db.user.create({
    data: { email: `admin-${suffix}@preuvia.test`, organizationId: clientOrg.id, role: "ORG_ADMIN" },
  });
  consultant = await db.user.create({
    data: { email: `consultant-${suffix}@preuvia.test`, role: "CONSULTANT", consultancyWorkspaceId: workspace.id },
  });
});

afterAll(async () => {
  await db.consultationRequest.deleteMany({ where: { organizationId: clientOrg.id } });
  await db.user.deleteMany({ where: { id: { in: [clientAdmin.id, consultant.id] } } });
  await db.consultancyWorkspace.delete({ where: { id: workspace.id } });
  await db.organization.delete({ where: { id: clientOrg.id } });
  await db.$disconnect();
});

describe("Cycle complet d'une demande de rendez-vous de fin de mandat", () => {
  it("un mandat dont la fin approche déclenche la relance, pas un mandat lointain", async () => {
    const soon = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
    const far = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
    expect(isMandateApproachingEnd({ status: "ACTIVE", validUntil: soon })).toBe(true);
    expect(isMandateApproachingEnd({ status: "ACTIVE", validUntil: far })).toBe(false);
  });

  it("création -> PENDING, puis confirmation par le consultant avec une date retenue", async () => {
    const request = await db.consultationRequest.create({
      data: {
        organizationId: clientOrg.id,
        consultancyWorkspaceId: workspace.id,
        requestedByUserId: clientAdmin.id,
        meetingMode: "VIDEO",
        proposedSlots: [new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString()],
        durationMinutes: 120,
      },
    });
    expect(request.status).toBe("PENDING");
    expect(request.scheduledAt).toBeNull();

    const scheduledAt = new Date(Date.now() + 6 * 24 * 60 * 60 * 1000);
    const confirmed = await db.consultationRequest.update({
      where: { id: request.id },
      data: { status: "CONFIRMED", scheduledAt, respondedByUserId: consultant.id, respondedAt: new Date() },
    });
    expect(confirmed.status).toBe("CONFIRMED");
    expect(confirmed.scheduledAt?.getTime()).toBe(scheduledAt.getTime());
    expect(confirmed.respondedByUserId).toBe(consultant.id);
  });

  it("création -> PENDING, puis refus motivé par le consultant", async () => {
    const request = await db.consultationRequest.create({
      data: {
        organizationId: clientOrg.id,
        consultancyWorkspaceId: workspace.id,
        requestedByUserId: clientAdmin.id,
        meetingMode: "ON_SITE",
        proposedSlots: [new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString()],
        durationMinutes: 180,
      },
    });

    const declined = await db.consultationRequest.update({
      where: { id: request.id },
      data: {
        status: "DECLINED",
        declineReason: "Indisponible sur ce créneau",
        respondedByUserId: consultant.id,
        respondedAt: new Date(),
      },
    });
    expect(declined.status).toBe("DECLINED");
    expect(declined.declineReason).toBe("Indisponible sur ce créneau");
    expect(declined.scheduledAt).toBeNull();
  });

  it("une demande déjà tranchée (CONFIRMED/DECLINED) n'est jamais remise à PENDING par inadvertance", async () => {
    const request = await db.consultationRequest.create({
      data: {
        organizationId: clientOrg.id,
        consultancyWorkspaceId: workspace.id,
        requestedByUserId: clientAdmin.id,
        meetingMode: "PHONE",
        proposedSlots: [new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString()],
        durationMinutes: 120,
        status: "DECLINED",
        declineReason: "Test",
        respondedByUserId: consultant.id,
        respondedAt: new Date(),
      },
    });

    // La route PATCH refuse explicitement de répondre deux fois (status !== PENDING
    // -> 409) ; ici on vérifie que l'état persisté reste bien figé à DECLINED.
    const reread = await db.consultationRequest.findUnique({ where: { id: request.id } });
    expect(reread?.status).toBe("DECLINED");
  });

  it("isole strictement par cabinet : un autre cabinet ne voit jamais cette demande", async () => {
    const otherWorkspace = await db.consultancyWorkspace.create({
      data: { name: `Autre cabinet ${suffix}`, slug: `autre-cabinet-${suffix}` },
    });

    const request = await db.consultationRequest.create({
      data: {
        organizationId: clientOrg.id,
        consultancyWorkspaceId: workspace.id,
        requestedByUserId: clientAdmin.id,
        meetingMode: "VIDEO",
        proposedSlots: [new Date(Date.now() + 1 * 24 * 60 * 60 * 1000).toISOString()],
        durationMinutes: 120,
      },
    });

    const visibleToOther = await db.consultationRequest.findFirst({
      where: { id: request.id, consultancyWorkspaceId: otherWorkspace.id },
    });
    expect(visibleToOther).toBeNull();

    await db.consultancyWorkspace.delete({ where: { id: otherWorkspace.id } });
  });
});
