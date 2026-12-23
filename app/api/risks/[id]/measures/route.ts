import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  createMeasureSchema,
  measureInclude,
  requireRiskActor,
  serializeMeasure,
} from "@/lib/risk-measures-service";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const actor = await requireRiskActor("view");
  if (actor instanceof NextResponse) return actor;
  const { id } = await params;

  const risk = await db.risk.findFirst({
    where: { id, organizationId: actor.orgId },
    select: { measures: { include: measureInclude, orderBy: [{ position: "asc" }, { createdAt: "asc" }] } },
  });
  if (!risk) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  return NextResponse.json(risk.measures.map(serializeMeasure));
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const actor = await requireRiskActor("update");
  if (actor instanceof NextResponse) return actor;
  const { id } = await params;

  const parsed = createMeasureSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });
  }

  const risk = await db.risk.findFirst({
    where: { id, organizationId: actor.orgId },
    select: { id: true, measures: { select: { position: true }, orderBy: { position: "desc" }, take: 1 } },
  });
  if (!risk) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  const measure = await db.$transaction(async (tx) => {
    const created = await tx.riskMeasure.create({
      data: {
        riskId: risk.id,
        organizationId: actor.orgId,
        description: parsed.data.description,
        position: (risk.measures[0]?.position ?? -1) + 1,
      },
      include: measureInclude,
    });
    await tx.auditLog.create({
      data: {
        organizationId: actor.orgId,
        userId: actor.userId,
        action: "RISK_MEASURE_CREATE",
        resource: "RiskMeasure",
        resourceId: created.id,
        details: { riskId: risk.id, description: created.description },
      },
    });
    return created;
  });

  return NextResponse.json(serializeMeasure(measure), { status: 201 });
}
