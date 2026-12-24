import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";

const UpdateAuditSchema = z.object({
  status: z.enum(["PLANNED", "IN_PROGRESS", "COMPLETED", "CLOSED", "CANCELED"]).optional(),
  score: z.number().min(0).max(100).optional(),
  notes: z.string().optional(),
  closedAt: z.string().datetime().optional(),
  startedAt: z.string().datetime().optional(),
});

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  // Prisma ignore un filtre `undefined` : sans ce garde-fou, un compte sans
  // organisation (consultant, super admin) atteindrait toutes les organisations.
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const audit = await db.audit.findFirst({
    where: { id, organizationId: orgId },
    include: {
      site: { select: { name: true } },
      checklists: { orderBy: [{ section: "asc" }, { order: "asc" }] },
      findings: { orderBy: { createdAt: "desc" } },
      nonConformities: { orderBy: { createdAt: "desc" } },
      actionPlans: { orderBy: { priority: "desc" } },
    },
  });

  if (!audit) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  return NextResponse.json(audit);
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "audits", "update");
  if (forbidden) return forbidden;

  const audit = await db.audit.findFirst({ where: { id, organizationId: orgId } });
  if (!audit) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  const body = await req.json().catch(() => null);
  const parsed = UpdateAuditSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  // PRE-F07 du cahier des charges PREUVIA 360 : "séparation garantie
  // auditeur/audité" — à défaut d'un modèle qui distingue formellement les
  // deux parties, on impose au minimum une déclaration explicite et tracée
  // d'absence de conflit d'intérêt avant que l'audit puisse démarrer.
  if (parsed.data.status === "IN_PROGRESS" && audit.status !== "IN_PROGRESS" && !audit.conflictOfInterestDeclared) {
    return NextResponse.json(
      {
        error:
          "L'audit ne peut démarrer qu'après déclaration d'absence de conflit d'intérêt de l'auditeur (POST /api/audits/" +
          id +
          "/declare-no-conflict).",
      },
      { status: 409 }
    );
  }

  const { closedAt, startedAt, ...rest } = parsed.data;

  const updated = await db.audit.update({
    where: { id },
    data: {
      ...rest,
      ...(closedAt ? { closedAt: new Date(closedAt) } : {}),
      ...(startedAt ? { startedAt: new Date(startedAt) } : {}),
    },
  });

  return NextResponse.json(updated);
}
