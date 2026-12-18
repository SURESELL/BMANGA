import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";

export async function GET(_req: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) {
    return NextResponse.json({ error: "Organisation introuvable" }, { status: 403 });
  }

  const workUnits = await db.workUnit.findMany({
    where: { organizationId: orgId, deletedAt: null },
    orderBy: { name: "asc" },
    include: {
      site: { select: { id: true, name: true } },
      _count: { select: { risks: true } },
    },
  });

  return NextResponse.json({ workUnits });
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) {
    return NextResponse.json({ error: "Organisation introuvable" }, { status: 403 });
  }

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "work_units", "create");
  if (forbidden) return forbidden;

  let body: {
    name?: unknown;
    siteId?: unknown;
    description?: unknown;
    employeeCount?: unknown;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Corps de la requête invalide" }, { status: 400 });
  }

  if (!body.name || typeof body.name !== "string" || !body.name.trim()) {
    return NextResponse.json({ error: "Le nom de l'unité de travail est requis" }, { status: 400 });
  }

  let siteId: string | null = null;
  if (body.siteId !== undefined && body.siteId !== null && body.siteId !== "") {
    if (typeof body.siteId !== "string") {
      return NextResponse.json({ error: "Site invalide" }, { status: 400 });
    }
    const site = await db.site.findFirst({ where: { id: body.siteId, organizationId: orgId } });
    if (!site) {
      return NextResponse.json({ error: "Site introuvable" }, { status: 404 });
    }
    siteId = site.id;
  }

  let employeeCount: number | null = null;
  if (body.employeeCount !== undefined && body.employeeCount !== null && body.employeeCount !== "") {
    const n = Number(body.employeeCount);
    if (!Number.isFinite(n) || n < 0) {
      return NextResponse.json({ error: "Effectif invalide" }, { status: 400 });
    }
    employeeCount = Math.round(n);
  }

  const workUnit = await db.workUnit.create({
    data: {
      organizationId: orgId,
      siteId,
      name: body.name.trim(),
      description: typeof body.description === "string" ? body.description.trim() || null : null,
      employeeCount,
    },
  });

  await db.auditLog.create({
    data: {
      organizationId: orgId,
      userId: session.user.id,
      action: "CREATE",
      resource: "WorkUnit",
      resourceId: workUnit.id,
      details: JSON.stringify({ name: workUnit.name }),
    },
  });

  return NextResponse.json(workUnit, { status: 201 });
}
