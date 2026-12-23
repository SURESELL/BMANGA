import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireRiskActor } from "@/lib/risk-measures-service";

// Photo d'une mesure : une URL (convention Evidence.fileUrl de l'application),
// pas un dépôt de fichier. http(s) uniquement : l'URL est rendue en lien
// cliquable, un schéma "javascript:" y serait exécutable.
const evidenceSchema = z
  .object({
    fileUrl: z.string().trim().url().max(2000).regex(/^https?:\/\//i, "L'URL doit commencer par http:// ou https://"),
    title: z.string().trim().min(1).max(200).default("Photo"),
  })
  .strict();

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const actor = await requireRiskActor("update");
  if (actor instanceof NextResponse) return actor;
  const { id } = await params;

  const parsed = evidenceSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Adresse de photo invalide (http:// ou https:// attendu).", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const measure = await db.riskMeasure.findFirst({ where: { id, organizationId: actor.orgId }, select: { id: true } });
  if (!measure) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  const evidence = await db.$transaction(async (tx) => {
    const created = await tx.evidence.create({
      data: { ...parsed.data, type: "PHOTO", organizationId: actor.orgId, riskMeasureId: measure.id },
      select: { id: true, title: true, fileUrl: true, type: true },
    });
    await tx.auditLog.create({
      data: {
        organizationId: actor.orgId,
        userId: actor.userId,
        action: "RISK_MEASURE_EVIDENCE_ADD",
        resource: "RiskMeasure",
        resourceId: measure.id,
        details: { evidenceId: created.id, fileUrl: created.fileUrl },
      },
    });
    return created;
  });

  return NextResponse.json(evidence, { status: 201 });
}
