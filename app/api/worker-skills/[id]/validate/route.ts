import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * Validation d'une habilitation/compétence déclarée, par un utilisateur
 * distinct du déclarant (PRE-F09 du cahier des charges PREUVIA 360), sur le
 * même principe que la déclaration de non-conflit d'intérêt des audits
 * (voir POST /api/audits/[id]/declare-no-conflict).
 */
export async function POST(_req: NextRequest, ctx: RouteContext) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  const userId = session.user.id;
  if (!orgId || !userId) {
    return NextResponse.json({ error: "Organisation introuvable" }, { status: 403 });
  }

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "skills", "validate");
  if (forbidden) return forbidden;

  const { id } = await ctx.params;

  const workerSkill = await db.workerSkill.findFirst({ where: { id, organizationId: orgId } });
  if (!workerSkill) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  if (workerSkill.status === "VALID") {
    return NextResponse.json({ error: "Déjà validée." }, { status: 409 });
  }

  if (workerSkill.createdBy === userId) {
    return NextResponse.json(
      { error: "Le déclarant ne peut pas valider lui-même sa propre habilitation." },
      { status: 403 }
    );
  }

  const updated = await db.$transaction(async (tx) => {
    const result = await tx.workerSkill.update({
      where: { id },
      data: {
        status: "VALID",
        validatedBy: userId,
        validatedAt: new Date(),
      },
    });

    await tx.auditLog.create({
      data: {
        organizationId: orgId,
        userId,
        action: "VALIDATE_WORKER_SKILL",
        resource: "WorkerSkill",
        resourceId: id,
      },
    });

    return result;
  });

  return NextResponse.json(updated);
}
