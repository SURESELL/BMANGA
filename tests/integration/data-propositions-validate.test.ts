import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { UserRole } from "@/types";

// PATCH /api/data-propositions/[id] est la porte de validation humaine du
// parcours DATA (DEC-10) : c'est elle qui décide si une proposition —
// qu'elle vienne d'une saisie manuelle ou d'une lecture IA — devient
// VALIDATED ou REJECTED. Rien ne couvrait encore directement ce
// comportement (permission par rôle, cloisonnement par organisation,
// décision définitive une fois prise).

type SessionUser = { id: string; organizationId: string; role: UserRole };
const session = vi.hoisted(() => ({ user: null as null | object }));
vi.mock("@/lib/auth", () => ({ auth: async () => (session.user ? { user: session.user } : null) }));

import * as dataPropositions from "@/app/api/data-propositions/[id]/route";

const suffix = `test-${Date.now()}`;
let orgA: { id: string };
let orgB: { id: string };
let viewer: { id: string };
let orgAdmin: { id: string };
let propositionId: string;

function patchRequest(body: unknown) {
  return new NextRequest("http://localhost/api/data-propositions/x", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeAll(async () => {
  orgA = await db.organization.create({ data: { name: `Data Propositions Org A ${suffix}`, slug: `data-prop-org-a-${suffix}` } });
  orgB = await db.organization.create({ data: { name: `Data Propositions Org B ${suffix}`, slug: `data-prop-org-b-${suffix}` } });
  viewer = await db.user.create({
    data: { organizationId: orgA.id, email: `viewer-${suffix}@exemple.fr`, name: "Lecteur", role: "VIEWER", passwordHash: "x" },
  });
  orgAdmin = await db.user.create({
    data: { organizationId: orgA.id, email: `admin-${suffix}@exemple.fr`, name: "Admin", role: "ORG_ADMIN", passwordHash: "x" },
  });

  const source = await db.dataSource.create({
    data: { organizationId: orgA.id, origin: "INTERNAL", reference: `Source ${suffix}`, fingerprint: `fp-${suffix}` },
  });
  const extract = await db.dataExtract.create({
    data: { organizationId: orgA.id, sourceId: source.id, rawContent: "Texte source" },
  });
  const proposition = await db.dataProposition.create({
    data: { organizationId: orgA.id, extractId: extract.id, targetField: "Regulation.title:x", newValue: "Nouvelle valeur" },
  });
  propositionId = proposition.id;
});

afterAll(async () => {
  await db.dataProposition.deleteMany({ where: { organizationId: { in: [orgA.id, orgB.id] } } });
  await db.dataExtract.deleteMany({ where: { organizationId: { in: [orgA.id, orgB.id] } } });
  await db.dataSource.deleteMany({ where: { organizationId: { in: [orgA.id, orgB.id] } } });
  await db.user.deleteMany({ where: { organizationId: { in: [orgA.id, orgB.id] } } });
  await db.organization.deleteMany({ where: { id: { in: [orgA.id, orgB.id] } } });
  await db.$disconnect();
});

describe("PATCH /api/data-propositions/[id]", () => {
  it("refuse un VIEWER (403) avant toute lecture en base", async () => {
    session.user = { id: viewer.id, organizationId: orgA.id, role: "VIEWER" } satisfies SessionUser;

    const res = await dataPropositions.PATCH(patchRequest({ decision: "VALIDATED" }), {
      params: Promise.resolve({ id: propositionId }),
    });

    expect(res.status).toBe(403);
    const reloaded = await db.dataProposition.findUniqueOrThrow({ where: { id: propositionId } });
    expect(reloaded.status).toBe("PENDING");
  });

  it("refuse l'accès à une proposition d'une autre organisation (404, pas de fuite)", async () => {
    const otherAdmin = await db.user.create({
      data: { organizationId: orgB.id, email: `admin-b-${suffix}@exemple.fr`, name: "Admin B", role: "ORG_ADMIN", passwordHash: "x" },
    });
    session.user = { id: otherAdmin.id, organizationId: orgB.id, role: "ORG_ADMIN" } satisfies SessionUser;

    const res = await dataPropositions.PATCH(patchRequest({ decision: "VALIDATED" }), {
      params: Promise.resolve({ id: propositionId }),
    });

    expect(res.status).toBe(404);
  });

  it("un ORG_ADMIN de la bonne organisation peut valider la proposition", async () => {
    session.user = { id: orgAdmin.id, organizationId: orgA.id, role: "ORG_ADMIN" } satisfies SessionUser;

    const res = await dataPropositions.PATCH(patchRequest({ decision: "VALIDATED" }), {
      params: Promise.resolve({ id: propositionId }),
    });

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.status).toBe("VALIDATED");
    expect(data.validatedBy).toBe(orgAdmin.id);

    const auditEntry = await db.auditLog.findFirst({
      where: { resource: "DataProposition", resourceId: propositionId, action: "VALIDATE_DATA_PROPOSITION" },
    });
    expect(auditEntry).not.toBeNull();
  });

  it("une décision déjà prise est définitive (409), même en rejouant la même requête", async () => {
    const res = await dataPropositions.PATCH(patchRequest({ decision: "REJECTED" }), {
      params: Promise.resolve({ id: propositionId }),
    });

    expect(res.status).toBe(409);
    const reloaded = await db.dataProposition.findUniqueOrThrow({ where: { id: propositionId } });
    expect(reloaded.status).toBe("VALIDATED");
  });
});
