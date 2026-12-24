import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac";
import { canCloseNonConformity, NC_DETAIL_INCLUDE } from "@/lib/capa";
import type { UserRole } from "@/types";

const UpdateSchema = z.object({
  title: z.string().min(2).max(200).optional(),
  description: z.string().optional(),
  status: z.enum(["TODO", "IN_PROGRESS", "DONE", "CANCELED"]).optional(),
  rootCause: z.string().optional(),
  correctiveAction: z.string().optional(),
  dueDate: z.string().datetime().optional(),
});

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  // Prisma ignore un filtre `undefined` : sans ce garde-fou, un compte sans
  // organisation (consultant, super admin) atteindrait toutes les organisations.
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const nc = await db.nonConformity.findFirst({
    where: { id, organizationId: orgId },
    include: NC_DETAIL_INCLUDE,
  });

  if (!nc) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  return NextResponse.json(nc);
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "non_conformities", "update");
  if (forbidden) return forbidden;

  const nc = await db.nonConformity.findFirst({ where: { id, organizationId: orgId } });
  if (!nc) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  const body = await req.json().catch(() => null);
  const parsed = UpdateSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  const { dueDate, ...rest } = parsed.data;
  const shouldComplete = rest.status === "DONE" && nc.status !== "DONE";

  if (shouldComplete) {
    const guard = canCloseNonConformity(nc);
    if (!guard.allowed) return NextResponse.json({ error: guard.reason }, { status: 409 });
  }

  const updated = await db.nonConformity.update({
    where: { id },
    data: {
      ...rest,
      ...(dueDate ? { dueDate: new Date(dueDate) } : {}),
      ...(shouldComplete ? { closedAt: new Date() } : {}),
    },
    include: NC_DETAIL_INCLUDE,
  });

  return NextResponse.json(updated);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "non_conformities", "delete");
  if (forbidden) return forbidden;

  const nc = await db.nonConformity.findFirst({ where: { id, organizationId: orgId } });
  if (!nc) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  await db.nonConformity.update({ where: { id }, data: { status: "CANCELED" } });
  return NextResponse.json({ ok: true });
}
