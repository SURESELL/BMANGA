import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";
import { canCreatePropositionFromExtract, dataParcoursDisabledResponse, isDataParcoursEnabled } from "@/lib/data-knowledge";

const CreateDataPropositionSchema = z.object({
  targetField: z.string().min(2).max(200),
  oldValue: z.string().max(5000).optional(),
  newValue: z.string().min(1).max(5000),
  justification: z.string().max(2000).optional(),
});

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isDataParcoursEnabled()) return dataParcoursDisabledResponse();

  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation requise" }, { status: 400 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "data", "view");
  if (forbidden) return forbidden;

  const { id: extractId } = await params;
  const extract = await db.dataExtract.findFirst({ where: { id: extractId, organizationId: orgId } });
  if (!extract) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  // DATA-02 : toutes les propositions restent visibles, même en conflit —
  // aucune n'est jamais écrasée par une autre (voir POST ci-dessous).
  const propositions = await db.dataProposition.findMany({
    where: { extractId, organizationId: orgId },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json(propositions);
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isDataParcoursEnabled()) return dataParcoursDisabledResponse();

  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation requise" }, { status: 400 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "data", "create");
  if (forbidden) return forbidden;

  const { id: extractId } = await params;
  const extract = await db.dataExtract.findFirst({ where: { id: extractId, organizationId: orgId } });
  if (!extract) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  const guard = canCreatePropositionFromExtract(extract);
  if (!guard.allowed) return NextResponse.json({ error: guard.reason }, { status: 409 });

  const body = await req.json().catch(() => null);
  const parsed = CreateDataPropositionSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  // Insertion pure, jamais de mise à jour d'une proposition existante : un
  // conflit interne/externe (DATA-02) reste visible comme deux versions
  // distinctes, à trancher par une validation humaine explicite.
  const proposition = await db.dataProposition.create({
    data: {
      organizationId: orgId,
      extractId,
      targetField: parsed.data.targetField,
      oldValue: parsed.data.oldValue,
      newValue: parsed.data.newValue,
      justification: parsed.data.justification,
      createdBy: (session.user as { id?: string }).id,
    },
  });

  await db.auditLog.create({
    data: {
      userId: session.user.id!,
      action: "CREATE_DATA_PROPOSITION",
      resource: "DataProposition",
      resourceId: proposition.id,
      organizationId: orgId,
    },
  });

  return NextResponse.json(proposition, { status: 201 });
}
