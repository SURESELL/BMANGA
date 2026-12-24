import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";

const UpdateWorkerSkillSchema = z.object({
  level: z.string().optional(),
  obtainedAt: z.string().datetime().optional(),
  expiresAt: z.string().datetime().optional(),
  notes: z.string().optional(),
  status: z.enum(["PENDING_VALIDATION", "VALID", "EXPIRED", "REVOKED"]).optional(),
});

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  // Prisma ignore un filtre `undefined` : sans ce garde-fou, un compte sans
  // organisation (consultant, super admin) atteindrait toutes les organisations.
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const workerSkill = await db.workerSkill.findFirst({
    where: { id, organizationId: orgId },
    include: {
      skill: { select: { name: true, category: true, requiresValidator: true, validityMonths: true } },
      user: { select: { name: true, email: true } },
      validator: { select: { name: true } },
    },
  });
  if (!workerSkill) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  return NextResponse.json(workerSkill);
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "skills", "update");
  if (forbidden) return forbidden;

  const existing = await db.workerSkill.findFirst({ where: { id, organizationId: orgId } });
  if (!existing) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  const body = await req.json().catch(() => null);
  const parsed = UpdateWorkerSkillSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  // Passer directement par PATCH à "VALID" contournerait la règle du
  // validateur distinct : seul POST .../validate peut poser ce statut.
  if (parsed.data.status === "VALID") {
    return NextResponse.json(
      { error: "Utilisez la validation dédiée pour passer au statut Validée." },
      { status: 400 }
    );
  }

  const { obtainedAt, expiresAt, ...rest } = parsed.data;
  const updated = await db.workerSkill.update({
    where: { id },
    data: {
      ...rest,
      ...(obtainedAt ? { obtainedAt: new Date(obtainedAt) } : {}),
      ...(expiresAt ? { expiresAt: new Date(expiresAt) } : {}),
    },
  });
  return NextResponse.json(updated);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "skills", "delete");
  if (forbidden) return forbidden;

  const existing = await db.workerSkill.findFirst({ where: { id, organizationId: orgId } });
  if (!existing) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  await db.workerSkill.delete({ where: { id } });
  return NextResponse.json({ success: true });
}
