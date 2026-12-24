import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";

const CreateWorkerSkillSchema = z.object({
  userId: z.string().min(1),
  skillId: z.string().min(1),
  level: z.string().optional(),
  obtainedAt: z.string().datetime().optional(),
  expiresAt: z.string().datetime().optional(),
  notes: z.string().optional(),
});

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json([]);

  const workerSkills = await db.workerSkill.findMany({
    where: { organizationId: orgId },
    include: {
      skill: { select: { name: true, category: true, requiresValidator: true, validityMonths: true } },
      user: { select: { name: true, email: true } },
      validator: { select: { name: true } },
    },
    orderBy: { expiresAt: "asc" },
  });

  return NextResponse.json(workerSkills);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  const userId = session.user.id;
  if (!orgId || !userId) return NextResponse.json({ error: "Organisation requise" }, { status: 400 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "skills", "create");
  if (forbidden) return forbidden;

  const body = await req.json().catch(() => null);
  const parsed = CreateWorkerSkillSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  const skill = await db.skill.findFirst({ where: { id: parsed.data.skillId, organizationId: orgId } });
  if (!skill) return NextResponse.json({ error: "Compétence introuvable" }, { status: 404 });

  const targetUser = await db.user.findFirst({ where: { id: parsed.data.userId, organizationId: orgId } });
  if (!targetUser) return NextResponse.json({ error: "Collaborateur introuvable" }, { status: 404 });

  const { obtainedAt, expiresAt, ...rest } = parsed.data;
  const workerSkill = await db.workerSkill.create({
    data: {
      ...rest,
      organizationId: orgId,
      createdBy: userId,
      ...(obtainedAt ? { obtainedAt: new Date(obtainedAt) } : {}),
      ...(expiresAt ? { expiresAt: new Date(expiresAt) } : {}),
      // Une compétence sans validateur requis est considérée acquise dès sa
      // déclaration ; sinon elle reste PENDING_VALIDATION jusqu'à validation
      // par un utilisateur distinct du déclarant (voir POST .../validate).
      status: skill.requiresValidator ? "PENDING_VALIDATION" : "VALID",
    },
  });

  return NextResponse.json(workerSkill, { status: 201 });
}
