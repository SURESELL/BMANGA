import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";

const UpdateCapaActionSchema = z.object({
  status: z.enum(["TODO", "IN_PROGRESS", "DONE", "CANCELED"]),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; actionId: string }> }
) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  // Prisma ignore un filtre `undefined` : sans ce garde-fou, un compte sans
  // organisation (consultant, super admin) atteindrait toutes les organisations.
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id, actionId } = await params;

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "non_conformities", "update");
  if (forbidden) return forbidden;

  const nc = await db.nonConformity.findFirst({ where: { id, organizationId: orgId } });
  if (!nc) return NextResponse.json({ error: "Non-conformité introuvable." }, { status: 404 });

  const action = await db.capaAction.findFirst({ where: { id: actionId, nonConformityId: id } });
  if (!action) return NextResponse.json({ error: "Action CAPA introuvable." }, { status: 404 });

  const body = await req.json().catch(() => null);
  const parsed = UpdateCapaActionSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  const updated = await db.capaAction.update({
    where: { id: actionId },
    data: {
      status: parsed.data.status,
      completedAt: parsed.data.status === "DONE" ? new Date() : null,
    },
  });

  return NextResponse.json(updated);
}
