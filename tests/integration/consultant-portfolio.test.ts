import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { getConsultantPortfolio } from "@/lib/consultant/portfolio";

// getConsultantPortfolio() remplace deux implémentations dupliquées
// (app/(dashboard)/consultant/page.tsx et app/api/consultant/clients/route.ts)
// qui calculaient chacune les six métriques par une boucle de requêtes par
// client (N clients × 6 requêtes). La nouvelle version les calcule en
// requêtes groupées pour tout le portefeuille à la fois : ce test construit
// deux clients aux profils différents sous le même cabinet et vérifie que
// chaque métrique reste rattachée au bon client (aucune fuite entre clients
// dans les Map d'agrégation), avec les mêmes bornes temporelles et les mêmes
// filtres de statut que l'ancien code.

const suffix = `test-${Date.now()}`;
const now = new Date();
const withinWindow = new Date(now.getTime() + 10 * 24 * 60 * 60 * 1000); // dans les 30 jours
const outsideWindow = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000); // hors fenêtre
const past = new Date(now.getTime() - 24 * 60 * 60 * 1000);

let workspace: { id: string };
let orgA: { id: string };
let orgB: { id: string };
let userA: { id: string };
let userB: { id: string };

beforeAll(async () => {
  workspace = await db.consultancyWorkspace.create({
    data: { name: `Portfolio Cabinet ${suffix}`, slug: `portfolio-cabinet-${suffix}` },
  });
  orgA = await db.organization.create({ data: { name: `Portfolio Client A ${suffix}`, slug: `portfolio-client-a-${suffix}` } });
  orgB = await db.organization.create({ data: { name: `Portfolio Client B ${suffix}`, slug: `portfolio-client-b-${suffix}` } });

  await db.consultantClientAccess.createMany({
    data: [
      { consultancyWorkspaceId: workspace.id, organizationId: orgA.id },
      { consultancyWorkspaceId: workspace.id, organizationId: orgB.id },
    ],
  });

  userA = await db.user.create({ data: { email: `user-a-${suffix}@preuvia.test`, name: "Admin A", organizationId: orgA.id, role: "ORG_ADMIN" } });
  userB = await db.user.create({ data: { email: `user-b-${suffix}@preuvia.test`, name: "Admin B", organizationId: orgB.id, role: "ORG_ADMIN" } });

  // Org A : un peu de tout, pour vérifier chaque métrique positivement.
  await db.incident.create({
    data: { organizationId: orgA.id, type: "ACCIDENT", title: "Incident ouvert A", description: "x", occurredAt: now, status: "DECLARED" },
  });
  await db.incident.create({
    data: { organizationId: orgA.id, type: "ACCIDENT", title: "Incident clos A", description: "x", occurredAt: past, status: "CLOSED" },
  }); // ne doit PAS compter
  await db.periodicVerification.create({
    data: { organizationId: orgA.id, name: "Vérif A", equipment: "Extincteur", frequency: "annuelle", nextVerificationAt: withinWindow },
  });
  await db.periodicVerification.create({
    data: { organizationId: orgA.id, name: "Vérif A lointaine", equipment: "Extincteur", frequency: "annuelle", nextVerificationAt: outsideWindow },
  }); // hors fenêtre, ne doit PAS compter
  await db.certificate.create({ data: { userId: userA.id, title: "Habilitation A", expiresAt: withinWindow } });
  await db.activationToken.create({ data: { userId: userA.id, tokenHash: `hash-pending-a-${suffix}`, expiresAt: outsideWindow } });
  await db.activationToken.create({
    data: { userId: userA.id, tokenHash: `hash-used-a-${suffix}`, expiresAt: outsideWindow, usedAt: now },
  }); // déjà utilisé, ne doit PAS compter
  await db.site.create({ data: { organizationId: orgA.id, name: "Site A" } });
  await db.dUERP.create({ data: { organizationId: orgA.id, year: 2024, version: 1, validatedAt: new Date("2024-06-01") } });
  await db.dUERP.create({ data: { organizationId: orgA.id, year: 2025, version: 1, validatedAt: new Date("2025-06-01") } }); // le plus récent

  // Org B : rien, ou presque — pour vérifier les zéros et "incomplete".
  await db.activationToken.create({
    data: { userId: userB.id, tokenHash: `hash-used-b-${suffix}`, expiresAt: outsideWindow, usedAt: now },
  }); // utilisé, ne doit pas compter comme "en attente"
  await db.certificate.create({ data: { userId: userB.id, title: "Habilitation B expirée", expiresAt: past } }); // déjà expirée, hors fenêtre
});

afterAll(async () => {
  await db.dUERP.deleteMany({ where: { organizationId: orgA.id } });
  await db.site.deleteMany({ where: { organizationId: { in: [orgA.id, orgB.id] } } });
  await db.activationToken.deleteMany({ where: { userId: { in: [userA.id, userB.id] } } });
  await db.certificate.deleteMany({ where: { userId: { in: [userA.id, userB.id] } } });
  await db.periodicVerification.deleteMany({ where: { organizationId: orgA.id } });
  await db.incident.deleteMany({ where: { organizationId: orgA.id } });
  await db.consultantClientAccess.deleteMany({ where: { consultancyWorkspaceId: workspace.id } });
  await db.user.deleteMany({ where: { id: { in: [userA.id, userB.id] } } });
  await db.organization.deleteMany({ where: { id: { in: [orgA.id, orgB.id] } } });
  await db.consultancyWorkspace.deleteMany({ where: { id: workspace.id } });
  await db.$disconnect();
});

describe("getConsultantPortfolio", () => {
  it("calcule chaque métrique indépendamment par client, sans fuite entre clients", async () => {
    const portfolio = await getConsultantPortfolio(workspace.id);
    expect(portfolio).toHaveLength(2);

    const a = portfolio.find((c) => c.id === orgA.id);
    const b = portfolio.find((c) => c.id === orgB.id);
    expect(a).toBeDefined();
    expect(b).toBeDefined();

    expect(a!.openIncidentCount).toBe(1); // le clos ne compte pas
    expect(a!.upcomingRenewalCount).toBe(2); // 1 vérification (dans la fenêtre) + 1 certificat
    expect(a!.pendingInvitationCount).toBe(1); // le jeton déjà utilisé ne compte pas
    expect(a!.incomplete).toBe(false); // a un site
    expect(a!.lastReviewAt?.getFullYear()).toBe(2025); // le DUERP le plus récent, pas 2024

    expect(b!.openIncidentCount).toBe(0);
    expect(b!.upcomingRenewalCount).toBe(0); // certificat hors fenêtre, pas de vérification
    expect(b!.pendingInvitationCount).toBe(0); // seul jeton existant déjà utilisé
    expect(b!.incomplete).toBe(true); // aucun site
    expect(b!.lastReviewAt).toBeNull();
  });
});
