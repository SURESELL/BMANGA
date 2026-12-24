import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";
import { dataParcoursDisabledResponse, isDataParcoursEnabled } from "@/lib/data-knowledge";

const DecideDataPropositionSchema = z.object({
  decision: z.enum(["VALIDATED", "REJECTED"]),
});

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isDataParcoursEnabled()) return dataParcoursDisabledResponse();

  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation requise" }, { status: 400 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "data", "validate");
  if (forbidden) return forbidden;

  const { id } = await params;
  const proposition = await db.dataProposition.findFirst({ where: { id, organizationId: orgId } });
  if (!proposition) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  if (proposition.status !== "PENDING") {
    return NextResponse.json({ error: "Cette proposition a déjà été tranchée : décision définitive." }, { status: 409 });
  }

  const body = await req.json().catch(() => null);
  const parsed = DecideDataPropositionSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  const updated = await db.dataProposition.update({
    where: { id },
    data: {
      status: parsed.data.decision,
      validatedBy: (session.user as { id?: string }).id,
      validatedAt: new Date(),
    },
  });

  await db.auditLog.create({
    data: {
      userId: session.user.id!,
      action: parsed.data.decision === "VALIDATED" ? "VALIDATE_DATA_PROPOSITION" : "REJECT_DATA_PROPOSITION",
      resource: "DataProposition",
      resourceId: id,
      organizationId: orgId,
    },
  });

  return NextResponse.json(updated);
}
