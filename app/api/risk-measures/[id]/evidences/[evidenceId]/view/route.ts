import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireRiskActor } from "@/lib/risk-measures-service";
import { downloadImage } from "@/lib/blob-storage";

/**
 * Sert la photo d'une mesure. Deux origines possibles pour Evidence.fileUrl :
 * un lien externe http(s) (ancienne convention, POST /evidences) → redirection,
 * ou un chemin de blob privé (POST /evidences/upload) → lecture authentifiée,
 * jamais exposée via une URL publique devinable.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string; evidenceId: string }> }) {
  const actor = await requireRiskActor("view");
  if (actor instanceof NextResponse) return actor;
  const { id, evidenceId } = await params;

  const evidence = await db.evidence.findFirst({
    where: { id: evidenceId, organizationId: actor.orgId, riskMeasureId: id },
    select: { fileUrl: true, mimeType: true },
  });
  if (!evidence?.fileUrl) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  if (/^https?:\/\//i.test(evidence.fileUrl)) {
    return NextResponse.redirect(evidence.fileUrl);
  }

  const result = await downloadImage(evidence.fileUrl);
  if (!result) {
    return NextResponse.json(
      { error: "Photo indisponible dans cet environnement (dépôt simulé, aucun fichier réel stocké)." },
      { status: 404 },
    );
  }

  return new NextResponse(result.stream, {
    headers: { "Content-Type": result.contentType ?? evidence.mimeType ?? "application/octet-stream" },
  });
}
