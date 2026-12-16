import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * Déclaration tracée d'absence de conflit d'intérêt de l'auditeur, préalable
 * obligatoire au démarrage d'un audit — voir PATCH /api/audits/[id], qui
 * refuse la transition vers IN_PROGRESS tant que cette déclaration n'existe
 * pas (PRE-F07 du cahier des charges PREUVIA 360).
 */
export async function POST(_req: NextRequest, ctx: RouteContext) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  const userId = session.user.id;
  if (!orgId || !userId) {
    return NextResponse.json({ error: "Organisation introuvable" }, { status: 403 });
  }

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "audits", "update");
  if (forbidden) return forbidden;

  const { id } = await ctx.params;

  const audit = await db.audit.findFirst({ where: { id, organizationId: orgId } });
  if (!audit) return NextResponse.json({ error: "Audit introuvable" }, { status: 404 });

  if (audit.conflictOfInterestDeclared) {
    return NextResponse.json({ error: "Déclaration déjà effectuée." }, { status: 409 });
  }

  const updated = await db.$transaction(async (tx) => {
    const result = await tx.audit.update({
      where: { id },
      data: {
        conflictOfInterestDeclared: true,
        conflictOfInterestDeclaredAt: new Date(),
        conflictOfInterestDeclaredBy: userId,
      },
    });

    await tx.auditLog.create({
      data: {
        organizationId: orgId,
        userId,
        action: "DECLARE_NO_CONFLICT_OF_INTEREST",
        resource: "Audit",
        resourceId: id,
      },
    });

    return result;
  });

  return NextResponse.json(updated);
}
