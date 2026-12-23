import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { UserRole } from "@/types";

// Faille repérée en 2026-12-23 : app/api/regulation/route.ts (POST) et
// app/api/regulation/[id]/route.ts (PATCH) n'appelaient `requirePermission`
// pour aucun rôle — n'importe quel membre de l'organisation, même VIEWER,
// pouvait créer ou modifier l'annotation de statut d'applicabilité d'un
// texte réglementaire. Corrigé en alignant lib/rbac.ts (regulation :
// create/update) sur SITE_MANAGER, comme haccp/environment/tmd, et en
// appelant requirePermission dans les deux routes.

type SessionUser = { id: string; organizationId: string; role: UserRole };
const session = vi.hoisted(() => ({ user: null as null | object }));
vi.mock("@/lib/auth", () => ({ auth: async () => (session.user ? { user: session.user } : null) }));

import * as regulation from "@/app/api/regulation/[id]/route";
import * as regulationList from "@/app/api/regulation/route";

const suffix = `test-${Date.now()}`;
let org: { id: string };
let viewer: { id: string };
let siteManager: { id: string };

type RouteModule = Partial<Record<"POST" | "PATCH", unknown>>;
type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

function call(route: RouteModule, method: "POST" | "PATCH", params: Record<string, string>, body: unknown) {
  const req = new NextRequest("http://localhost/api/regulation", { method, body: JSON.stringify(body) });
  return (route[method] as Handler)(req, { params: Promise.resolve(params) });
}

const asViewer = (): SessionUser => ({ id: viewer.id, organizationId: org.id, role: "VIEWER" });
const asSiteManager = (): SessionUser => ({ id: siteManager.id, organizationId: org.id, role: "SITE_MANAGER" });

beforeAll(async () => {
  org = await db.organization.create({ data: { name: `Regulation RBAC ${suffix}`, slug: `regulation-rbac-${suffix}` } });
  viewer = await db.user.create({
    data: { organizationId: org.id, email: `viewer-${suffix}@exemple.fr`, name: "Lecteur", role: "VIEWER", passwordHash: "x" },
  });
  siteManager = await db.user.create({
    data: { organizationId: org.id, email: `site-manager-${suffix}@exemple.fr`, name: "Responsable", role: "SITE_MANAGER", passwordHash: "x" },
  });
});

afterAll(async () => {
  await db.regulation.deleteMany({ where: { organizationId: org.id } });
  await db.user.deleteMany({ where: { organizationId: org.id } });
  await db.organization.delete({ where: { id: org.id } });
  await db.$disconnect();
});

const newRegulationBody = { title: `Texte ${suffix}`, domain: "HSE", source: "Interne" };

describe("POST /api/regulation : autorisation par rôle", () => {
  it("refuse un VIEWER (403), sans rien créer", async () => {
    session.user = asViewer();
    const before = await db.regulation.count({ where: { organizationId: org.id } });
    const res = await call(regulationList, "POST", {}, newRegulationBody);
    expect(res.status).toBe(403);
    expect(await db.regulation.count({ where: { organizationId: org.id } })).toBe(before);
  });

  it("autorise un SITE_MANAGER (201)", async () => {
    session.user = asSiteManager();
    const res = await call(regulationList, "POST", {}, newRegulationBody);
    expect(res.status).toBe(201);
  });
});

describe("PATCH /api/regulation/[id] : autorisation par rôle", () => {
  it("refuse un VIEWER (403), sans rien modifier", async () => {
    const reg = await db.regulation.create({ data: { ...newRegulationBody, organizationId: org.id } });
    session.user = asViewer();
    const res = await call(regulation, "PATCH", { id: reg.id }, { status: "APPLICABLE" });
    expect(res.status).toBe(403);
    const reloaded = await db.regulation.findUniqueOrThrow({ where: { id: reg.id } });
    expect(reloaded.conditions).toBeNull();
  });

  it("autorise un SITE_MANAGER (200), modification bien appliquée", async () => {
    const reg = await db.regulation.create({ data: { ...newRegulationBody, organizationId: org.id } });
    session.user = asSiteManager();
    const res = await call(regulation, "PATCH", { id: reg.id }, { status: "APPLICABLE" });
    expect(res.status).toBe(200);
    const reloaded = await db.regulation.findUniqueOrThrow({ where: { id: reg.id } });
    expect(reloaded.conditions).toBe("APPLICABLE");
  });
});
