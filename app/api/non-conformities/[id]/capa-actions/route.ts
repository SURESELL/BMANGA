import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";

const CreateCapaActionSchema = z.object({
  type: z.enum(["CORRECTIVE", "PREVENTIVE"]).default("CORRECTIVE"),
  description: z.string().min(5),
  ownerId: z.string().optional(),
  dueDate: z.string().datetime().optional(),
});

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  // Prisma ignore un filtre `undefined` : sans ce garde-fou, un compte sans
  // organisation (consultant, super admin) atteindrait toutes les organisations.
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "non_conformities", "update");
  if (forbidden) return forbidden;

  const nc = await db.nonConformity.findFirst({ where: { id, organizationId: orgId } });
  if (!nc) return NextResponse.json({ error: "Non-conformité introuvable." }, { status: 404 });
  if (nc.status === "DONE" || nc.status === "CANCELED") {
    return NextResponse.json({ error: "Cette non-conformité est clôturée : impossible d'ajouter une action CAPA." }, { status: 409 });
  }

  const body = await req.json().catch(() => null);
  const parsed = CreateCapaActionSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  const { dueDate, ...rest } = parsed.data;

  const action = await db.$transaction(async (tx) => {
    const created = await tx.capaAction.create({
      data: {
        ...rest,
        nonConformityId: id,
        ...(dueDate ? { dueDate: new Date(dueDate) } : {}),
      },
    });
    // Une nouvelle action remet en cause une éventuelle revue d'efficacité
    // déjà soumise : elle ne portait pas sur cette action, donc elle ne
    // doit plus suffire à autoriser la clôture tant qu'elle n'est pas
    // reconduite en connaissance de cause.
    if (nc.effectivenessVerdict) {
      await tx.nonConformity.update({
        where: { id },
        data: { effectivenessVerdict: null, effectivenessNotes: null, effectivenessReviewedAt: null, effectivenessReviewedBy: null },
      });
    }
    return created;
  });

  return NextResponse.json(action, { status: 201 });
}
