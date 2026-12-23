import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { UserRole } from "@/types";

// Failles repérées en 2026-12-23, même nature que regulation-rbac.test.ts :
// - POST /api/billing/portal n'appelait requirePermission pour aucun rôle —
//   n'importe quel membre authentifié pouvait ouvrir le portail client
//   Stripe (paiement, factures, résiliation) de son organisation. Le bouton
//   correspondant dans app/(dashboard)/billing/page.tsx n'était pas non plus
//   masqué pour les rôles non habilités (gating client, jamais une frontière
//   de sécurité en soi).
// - PATCH /api/organizations/me n'appelait requirePermission pour aucun
//   rôle — n'importe quel membre authentifié pouvait modifier les
//   informations légales de son organisation (nom, SIRET, adresse...).

type SessionUser = { id: string; organizationId: string; role: UserRole };
const session = vi.hoisted(() => ({ user: null as null | object }));
vi.mock("@/lib/auth", () => ({ auth: async () => (session.user ? { user: session.user } : null) }));

import * as billingPortal from "@/app/api/billing/portal/route";
import * as organizationsMe from "@/app/api/organizations/me/route";

const suffix = `test-${Date.now()}`;
let org: { id: string };
let viewer: { id: string };
let orgAdmin: { id: string };

const asViewer = (): SessionUser => ({ id: viewer.id, organizationId: org.id, role: "VIEWER" });
const asOrgAdmin = (): SessionUser => ({ id: orgAdmin.id, organizationId: org.id, role: "ORG_ADMIN" });

beforeAll(async () => {
  org = await db.organization.create({ data: { name: `Billing RBAC ${suffix}`, slug: `billing-rbac-${suffix}` } });
  viewer = await db.user.create({
    data: { organizationId: org.id, email: `viewer-${suffix}@exemple.fr`, name: "Lecteur", role: "VIEWER", passwordHash: "x" },
  });
  orgAdmin = await db.user.create({
    data: { organizationId: org.id, email: `admin-${suffix}@exemple.fr`, name: "Admin", role: "ORG_ADMIN", passwordHash: "x" },
  });
});

afterAll(async () => {
  await db.user.deleteMany({ where: { organizationId: org.id } });
  await db.organization.delete({ where: { id: org.id } });
  await db.$disconnect();
});

describe("POST /api/billing/portal : autorisation par rôle", () => {
  it("refuse un VIEWER avant tout appel Stripe (403)", async () => {
    session.user = asViewer();
    const req = new NextRequest("http://localhost/api/billing/portal", { method: "POST" });
    const res = await billingPortal.POST(req);
    expect(res.status).toBe(403);
  });

  it("laisse passer un ORG_ADMIN au-delà du contrôle de rôle", async () => {
    session.user = asOrgAdmin();
    const req = new NextRequest("http://localhost/api/billing/portal", { method: "POST" });
    const res = await billingPortal.POST(req);
    // Pas de client Stripe configuré dans cet environnement de test : la
    // suite logique (503/404) est attendue, jamais le 403 d'autorisation.
    expect(res.status).not.toBe(403);
  });
});

describe("PATCH /api/organizations/me : autorisation par rôle", () => {
  it("refuse un VIEWER, sans rien modifier", async () => {
    const before = await db.organization.findUniqueOrThrow({ where: { id: org.id } });
    session.user = asViewer();
    const req = new NextRequest("http://localhost/api/organizations/me", {
      method: "PATCH",
      body: JSON.stringify({ name: "Nom falsifié" }),
    });
    const res = await organizationsMe.PATCH(req);
    expect(res.status).toBe(403);
    const after = await db.organization.findUniqueOrThrow({ where: { id: org.id } });
    expect(after.name).toBe(before.name);
  });

  it("autorise un ORG_ADMIN, modification bien appliquée", async () => {
    session.user = asOrgAdmin();
    const req = new NextRequest("http://localhost/api/organizations/me", {
      method: "PATCH",
      body: JSON.stringify({ name: `Nom modifié ${suffix}` }),
    });
    const res = await organizationsMe.PATCH(req);
    expect(res.status).toBe(200);
    const after = await db.organization.findUniqueOrThrow({ where: { id: org.id } });
    expect(after.name).toBe(`Nom modifié ${suffix}`);
  });
});
