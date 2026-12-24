import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";

const UpdateActionPlanSchema = z.object({
  title: z.string().min(2).max(200).optional(),
  description: z.string().optional(),
  status: z.enum(["TODO", "IN_PROGRESS", "DONE", "CANCELED"]).optional(),
  priority: z.number().int().min(1).max(5).optional(),
  ownerId: z.string().optional(),
  dueDate: z.string().datetime().optional(),
  completedAt: z.string().datetime().optional(),
  notes: z.string().optional(),
  budget: z.number().optional(),
});

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  // Prisma ignore un filtre `undefined` : sans ce garde-fou, un compte sans
  // organisation (consultant, super admin) atteindrait toutes les organisations.
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const ap = await db.actionPlan.findFirst({
    where: { id, organizationId: orgId },
    include: {
      owner: { select: { id: true, name: true, email: true } },
      risk: { select: { hazardDescription: true, riskLevel: true } },
      incident: { select: { title: true, severity: true } },
      audit: { select: { title: true, type: true } },
    },
  });

  if (!ap) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  return NextResponse.json(ap);
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "action_plans", "update");
  if (forbidden) return forbidden;

  const ap = await db.actionPlan.findFirst({ where: { id, organizationId: orgId } });
  if (!ap) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  const body = await req.json().catch(() => null);
  const parsed = UpdateActionPlanSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  const { dueDate, completedAt, ...rest } = parsed.data;

  // Auto-set completedAt when marking DONE
  const shouldComplete = rest.status === "DONE" && ap.status !== "DONE";

  const updated = await db.actionPlan.update({
    where: { id },
    data: {
      ...rest,
      ...(dueDate ? { dueDate: new Date(dueDate) } : {}),
      ...(completedAt ? { completedAt: new Date(completedAt) } : {}),
      ...(shouldComplete && !completedAt ? { completedAt: new Date() } : {}),
    },
    include: { owner: { select: { name: true, email: true } } },
  });

  return NextResponse.json(updated);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "action_plans", "delete");
  if (forbidden) return forbidden;

  const ap = await db.actionPlan.findFirst({ where: { id, organizationId: orgId } });
  if (!ap) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  await db.actionPlan.update({ where: { id }, data: { status: "CANCELED" } });
  return NextResponse.json({ ok: true });
}
