import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * Crée une nouvelle version DRAFT à partir d'un document APPROVED (verrouillé).
 * C'est le seul moyen de faire évoluer un document une fois approuvé — voir
 * PATCH /api/documents/[id] qui refuse toute modification de contenu dès que
 * status === "APPROVED" (PRE-F11 du cahier des charges PREUVIA 360).
 */
export async function POST(_req: NextRequest, ctx: RouteContext) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  const userId = session.user.id;
  if (!orgId || !userId) {
    return NextResponse.json({ error: "Organisation introuvable" }, { status: 403 });
  }

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "documents", "create");
  if (forbidden) return forbidden;

  const { id } = await ctx.params;

  const source = await db.document.findFirst({ where: { id, organizationId: orgId } });
  if (!source) return NextResponse.json({ error: "Document introuvable" }, { status: 404 });

  if (source.status !== "APPROVED") {
    return NextResponse.json(
      { error: "Seul un document approuvé peut faire l'objet d'une nouvelle version. Modifiez ce brouillon directement." },
      { status: 400 }
    );
  }

  const revision = await db.$transaction(async (tx) => {
    const created = await tx.document.create({
      data: {
        organizationId: orgId,
        title: source.title,
        description: source.description,
        type: source.type,
        category: source.category,
        tags: source.tags,
        version: source.version + 1,
        status: "DRAFT",
        createdBy: userId,
        previousVersionId: source.id,
      },
    });

    await tx.auditLog.create({
      data: {
        organizationId: orgId,
        userId,
        action: "CREATE_REVISION",
        resource: "Document",
        resourceId: created.id,
        details: JSON.stringify({ previousVersionId: source.id, previousVersion: source.version, newVersion: created.version }),
      },
    });

    return created;
  });

  return NextResponse.json(revision, { status: 201 });
}
