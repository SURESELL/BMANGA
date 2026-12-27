import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

// Trouvaille Vercel ("Critical-incident alerts allow email bombing of
// unverified signup addresses", 2026-12-27) : avant correctif, créer un
// incident grave envoyait un e-mail à tout ORG_ADMIN de l'organisation —
// y compris un compte dont personne n'a jamais prouvé contrôler l'adresse
// (inscription libre avec l'e-mail de quelqu'un d'autre, invitation
// jamais ouverte). lib/critical-incident-alert.ts ne tient désormais
// compte que des ORG_ADMIN avec `emailVerified` renseigné pour l'envoi
// d'e-mail — mais toujours de tous pour la notification in-app, qui ne
// constitue aucun vecteur de bombardement (seul le titulaire déjà
// connecté au compte la voit).

const suffix = `test-cia-unverified-${Date.now()}`;
let org: { id: string };
let verifiedAdmin: { id: string; email: string };
let unverifiedAdmin: { id: string; email: string };

beforeAll(async () => {
  org = await db.organization.create({ data: { name: `CIA Unverified Org ${suffix}`, slug: `cia-unverified-org-${suffix}` } });
  verifiedAdmin = await db.user.create({
    data: {
      email: `cia-verified-${suffix}@preuvia.test`,
      organizationId: org.id,
      role: "ORG_ADMIN",
      isActive: true,
      emailVerified: new Date(),
    },
  });
  unverifiedAdmin = await db.user.create({
    data: {
      email: `cia-unverified-${suffix}@preuvia.test`,
      organizationId: org.id,
      role: "ORG_ADMIN",
      isActive: true,
      emailVerified: null,
    },
  });
});

afterAll(async () => {
  await db.notification.deleteMany({ where: { organizationId: org.id } });
  await db.user.deleteMany({ where: { organizationId: org.id } });
  await db.organization.deleteMany({ where: { id: org.id } });
  await db.$disconnect();
});

beforeEach(() => {
  vi.resetModules();
});

afterEach(async () => {
  vi.doUnmock("@/lib/email");
  vi.resetModules();
  await db.notification.deleteMany({ where: { organizationId: org.id } });
});

describe("notifyCriticalIncident et la vérification d'adresse", () => {
  it("n'envoie l'alerte par e-mail qu'aux ORG_ADMIN ayant vérifié leur adresse, mais notifie les deux en in-app", async () => {
    const sendEmailMock = vi.fn().mockResolvedValue({ sent: true, simulated: false });
    vi.doMock("@/lib/email", () => ({ sendEmail: sendEmailMock }));

    const { notifyCriticalIncident } = await import("@/lib/critical-incident-alert");

    const incident = await db.incident.create({
      data: {
        organizationId: org.id,
        reporterId: verifiedAdmin.id,
        title: `Incident test ${suffix}`,
        description: "Description de test suffisamment longue.",
        type: "INCIDENT",
        severity: "CRITICAL",
        occurredAt: new Date(),
        status: "DECLARED",
      },
    });

    await notifyCriticalIncident({
      id: incident.id,
      organizationId: org.id,
      title: incident.title,
      severity: incident.severity,
      occurredAt: incident.occurredAt,
    });

    const emailedAddresses = sendEmailMock.mock.calls.map((call) => (call[0] as { to: string }).to);
    expect(emailedAddresses).toContain(verifiedAdmin.email);
    expect(emailedAddresses).not.toContain(unverifiedAdmin.email);

    const notifications = await db.notification.findMany({ where: { organizationId: org.id } });
    const notifiedUserIds = notifications.map((n) => n.userId);
    expect(notifiedUserIds).toContain(verifiedAdmin.id);
    expect(notifiedUserIds).toContain(unverifiedAdmin.id);

    await db.incident.delete({ where: { id: incident.id } });
  });
});
