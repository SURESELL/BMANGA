import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation introuvable" }, { status: 403 });

  const workUnit = await db.workUnit.findFirst({
    where: { id, organizationId: orgId, deletedAt: null },
    include: {
      site: { select: { id: true, name: true } },
      _count: { select: { risks: true } },
    },
  });

  if (!workUnit) return NextResponse.json({ error: "Unité de travail introuvable" }, { status: 404 });

  return NextResponse.json(workUnit);
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation introuvable" }, { status: 403 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "work_units", "update");
  if (forbidden) return forbidden;

  const existing = await db.workUnit.findFirst({ where: { id, organizationId: orgId, deletedAt: null } });
  if (!existing) return NextResponse.json({ error: "Unité de travail introuvable" }, { status: 404 });

  let body: { name?: unknown; siteId?: unknown; description?: unknown; employeeCount?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }

  const data: {
    name?: string;
    siteId?: string | null;
    description?: string | null;
    employeeCount?: number | null;
  } = {};

  if (body.name !== undefined) {
    if (typeof body.name !== "string" || !body.name.trim()) {
      return NextResponse.json({ error: "Le nom de l'unité de travail est requis" }, { status: 400 });
    }
    data.name = body.name.trim();
  }

  if (body.siteId !== undefined) {
    if (body.siteId === null || body.siteId === "") {
      data.siteId = null;
    } else {
      if (typeof body.siteId !== "string") {
        return NextResponse.json({ error: "Site invalide" }, { status: 400 });
      }
      const site = await db.site.findFirst({ where: { id: body.siteId, organizationId: orgId } });
      if (!site) return NextResponse.json({ error: "Site introuvable" }, { status: 404 });
      data.siteId = site.id;
    }
  }

  if (body.description !== undefined) {
    data.description = typeof body.description === "string" ? body.description.trim() || null : null;
  }

  if (body.employeeCount !== undefined) {
    if (body.employeeCount === null || body.employeeCount === "") {
      data.employeeCount = null;
    } else {
      const n = Number(body.employeeCount);
      if (!Number.isFinite(n) || n < 0) {
        return NextResponse.json({ error: "Effectif invalide" }, { status: 400 });
      }
      data.employeeCount = Math.round(n);
    }
  }

  const updated = await db.workUnit.update({ where: { id }, data });

  return NextResponse.json(updated);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation introuvable" }, { status: 403 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "work_units", "delete");
  if (forbidden) return forbidden;

  const workUnit = await db.workUnit.findFirst({
    where: { id, organizationId: orgId, deletedAt: null },
    include: { _count: { select: { risks: true } } },
  });
  if (!workUnit) return NextResponse.json({ error: "Unité de travail introuvable" }, { status: 404 });

  if (workUnit._count.risks > 0) {
    return NextResponse.json(
      { error: "Cette unité de travail contient des risques liés. Supprimez-les ou réaffectez-les d'abord." },
      { status: 400 }
    );
  }

  await db.workUnit.update({ where: { id }, data: { deletedAt: new Date() } });

  return NextResponse.json({ success: true });
}
