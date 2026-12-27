import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { SECTOR_TEMPLATES } from "@/lib/duerp/sector-templates";
import type { UserRole } from "@/types";

const session = vi.hoisted(() => ({ user: null as null | { id: string; organizationId?: string | null; role: UserRole } }));
vi.mock("@/lib/auth", () => ({ auth: async () => (session.user ? { user: session.user } : null) }));

import { POST as generate } from "@/app/api/risks/generate-from-sector/route";

const suffix = `gen-sector-${Date.now()}`;
let orgBureaux: { id: string };
let orgAutre: { id: string };
let orgBureaux2: { id: string };
let user: { id: string };

function loginAs(role: UserRole, organizationId: string | null) {
  session.user = { id: user.id, organizationId: organizationId ?? undefined, role };
}

function call() {
  return generate(new NextRequest("http://localhost/api/risks/generate-from-sector", { method: "POST" }));
}

const bureauxTemplate = SECTOR_TEMPLATES.find((t) => t.key === "BUREAUX")!;

beforeAll(async () => {
  orgBureaux = await db.organization.create({
    data: { name: `Org Bureaux ${suffix}`, slug: `org-bureaux-${suffix}`, sector: "Bureaux / Tertiaire" },
  });
  orgBureaux2 = await db.organization.create({
    data: { name: `Org Bureaux 2 ${suffix}`, slug: `org-bureaux-2-${suffix}`, sector: "Bureaux / Tertiaire" },
  });
  orgAutre = await db.organization.create({
    data: { name: `Org Autre ${suffix}`, slug: `org-autre-${suffix}`, sector: "Autre" },
  });
  user = await db.user.create({
    data: { email: `u-${suffix}@preuvia.test`, organizationId: orgBureaux.id, role: "EMPLOYEE" },
  });
});

afterAll(async () => {
  const orgs = { organizationId: { in: [orgBureaux.id, orgBureaux2.id, orgAutre.id] } };
  await db.auditLog.deleteMany({ where: orgs });
  await db.riskMeasure.deleteMany({ where: orgs });
  await db.risk.deleteMany({ where: orgs });
  await db.user.deleteMany({ where: { id: user.id } });
  await db.organization.deleteMany({ where: { id: { in: [orgBureaux.id, orgBureaux2.id, orgAutre.id] } } });
  await db.$disconnect();
});

describe("POST /api/risks/generate-from-sector", () => {
  it("refuse un compte non authentifié", async () => {
    session.user = null;
    expect((await call()).status).toBe(401);
  });

  it("refuse un compte sans organisation", async () => {
    loginAs("EMPLOYEE", null);
    expect((await call()).status).toBe(400);
  });

  it("refuse un rôle sans la permission risks.create (VIEWER)", async () => {
    loginAs("VIEWER", orgBureaux.id);
    expect((await call()).status).toBe(403);
    expect(await db.risk.count({ where: { organizationId: orgBureaux.id } })).toBe(0);
  });

  it("refuse un secteur non couvert par un modèle (« Autre »)", async () => {
    loginAs("EMPLOYEE", orgAutre.id);
    expect((await call()).status).toBe(404);
  });

  it("génère les risques et mesures du modèle pour un secteur couvert, tracés SECTOR_TEMPLATE", async () => {
    loginAs("EMPLOYEE", orgBureaux.id);
    const res = await call();
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.count).toBe(bureauxTemplate.risks.length);

    const created = await db.risk.findMany({
      where: { organizationId: orgBureaux.id, templateKey: "BUREAUX" },
      include: { measures: true },
    });
    expect(created).toHaveLength(bureauxTemplate.risks.length);
    for (const risk of created) {
      expect(risk.origin).toBe("SECTOR_TEMPLATE");
      expect(risk.measures.length).toBeGreaterThan(0);
      expect(risk.grossRisk).toBe(risk.residualRisk);
    }

    const log = await db.auditLog.findFirst({
      where: { organizationId: orgBureaux.id, action: "GENERATE_RISKS_FROM_SECTOR" },
    });
    expect(log).not.toBeNull();
  });

  it("est idempotent : un second appel refuse sans dupliquer", async () => {
    loginAs("EMPLOYEE", orgBureaux.id);
    const res = await call();
    expect(res.status).toBe(409);
    expect(await db.risk.count({ where: { organizationId: orgBureaux.id, templateKey: "BUREAUX" } })).toBe(
      bureauxTemplate.risks.length
    );
  });

  it("l'idempotence est cloisonnée par organisation : une autre organisation du même secteur peut générer séparément", async () => {
    const otherUser = await db.user.create({
      data: { email: `u2-${suffix}@preuvia.test`, organizationId: orgBureaux2.id, role: "EMPLOYEE" },
    });
    session.user = { id: otherUser.id, organizationId: orgBureaux2.id, role: "EMPLOYEE" };
    const res = await call();
    expect(res.status).toBe(201);
    expect(await db.risk.count({ where: { organizationId: orgBureaux2.id, templateKey: "BUREAUX" } })).toBe(
      bureauxTemplate.risks.length
    );
    await db.riskMeasure.deleteMany({ where: { organizationId: orgBureaux2.id } });
    await db.risk.deleteMany({ where: { organizationId: orgBureaux2.id } });
    await db.user.deleteMany({ where: { id: otherUser.id } });
  });
});
