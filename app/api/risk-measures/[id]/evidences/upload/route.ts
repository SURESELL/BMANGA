import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireRiskActor } from "@/lib/risk-measures-service";
import { extensionForMimeType, uploadImage, validateImageUpload } from "@/lib/blob-storage";

/**
 * Dépôt réel d'une photo (remplace la convention "lien" pour ce flux précis —
 * demande explicite de Bertrand). Le fichier est compressé côté client avant
 * l'envoi ; ce point d'entrée revalide quand même le type et la taille.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const actor = await requireRiskActor("update");
  if (actor instanceof NextResponse) return actor;
  const { id } = await params;

  const measure = await db.riskMeasure.findFirst({ where: { id, organizationId: actor.orgId }, select: { id: true } });
  if (!measure) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Aucun fichier reçu." }, { status: 400 });

  const check = validateImageUpload(file.type, file.size);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });

  const pathname = `risk-measures/${actor.orgId}/${measure.id}/${randomUUID()}.${extensionForMimeType(file.type)}`;
  let url: string;
  let simulated: boolean;
  try {
    ({ url, simulated } = await uploadImage(file, pathname));
  } catch (error) {
    console.error("[risk-measures/evidences/upload] échec du dépôt Blob", error);
    const message = error instanceof Error ? error.message : "Erreur inconnue";
    return NextResponse.json({ error: `Le dépôt de la photo a échoué : ${message}` }, { status: 502 });
  }

  const evidence = await db.$transaction(async (tx) => {
    const created = await tx.evidence.create({
      data: { fileUrl: url, title: "Photo", mimeType: file.type, type: "PHOTO", organizationId: actor.orgId, riskMeasureId: measure.id },
      select: { id: true, title: true, fileUrl: true, type: true },
    });
    await tx.auditLog.create({
      data: {
        organizationId: actor.orgId,
        userId: actor.userId,
        action: "RISK_MEASURE_EVIDENCE_UPLOAD",
        resource: "RiskMeasure",
        resourceId: measure.id,
        details: { evidenceId: created.id, fileUrl: created.fileUrl, simulated },
      },
    });
    return created;
  });

  return NextResponse.json({ ...evidence, simulated }, { status: 201 });
}
