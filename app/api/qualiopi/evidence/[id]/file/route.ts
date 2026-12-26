import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";
import { extensionForMimeType, uploadImage, downloadImage, validateDocumentUpload, shouldServeInline } from "@/lib/blob-storage";

/**
 * Dépôt/lecture du fichier d'une preuve Qualiopi. Même principe que les
 * documents (app/api/documents/[id]/file/route.ts) et les sources DATA :
 * chemin de blob privé stocké dans QualiopiEvidence.fileUrl, jamais une URL
 * publique — la lecture passe toujours par ce GET, authentifiée et
 * cloisonnée par organisation. Pas de colonne mimeType dédiée : Vercel Blob
 * garde son propre Content-Type, renvoyé par downloadImage().
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation requise" }, { status: 400 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "qualiopi", "update");
  if (forbidden) return forbidden;

  const { id } = await params;
  const evidence = await db.qualiopiEvidence.findFirst({ where: { id, organizationId: orgId }, select: { id: true } });
  if (!evidence) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Aucun fichier reçu." }, { status: 400 });

  const check = validateDocumentUpload(file.type, file.size);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });

  const userId = session.user.id!;
  const requestedPathname = `qualiopi/${orgId}/${evidence.id}/${randomUUID()}.${extensionForMimeType(file.type)}`;
  let pathname: string;
  let simulated: boolean;
  try {
    ({ pathname, simulated } = await uploadImage(file, requestedPathname));
  } catch (error) {
    console.error("[qualiopi/evidence/file] échec du dépôt Blob", error);
    const message = error instanceof Error ? error.message : "Erreur inconnue";
    return NextResponse.json({ error: `Le dépôt du fichier a échoué : ${message}` }, { status: 502 });
  }

  const updated = await db.$transaction(async (tx) => {
    const result = await tx.qualiopiEvidence.update({ where: { id: evidence.id }, data: { fileUrl: pathname } });
    await tx.auditLog.create({
      data: {
        organizationId: orgId,
        userId,
        action: "UPLOAD_QUALIOPI_EVIDENCE_FILE",
        resource: "QualiopiEvidence",
        resourceId: evidence.id,
        details: { pathname, mimeType: file.type, size: file.size, simulated },
      },
    });
    return result;
  });

  return NextResponse.json({ ...updated, simulated }, { status: 201 });
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation requise" }, { status: 400 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "qualiopi", "view");
  if (forbidden) return forbidden;

  const { id } = await params;
  const evidence = await db.qualiopiEvidence.findFirst({
    where: { id, organizationId: orgId },
    select: { title: true, fileUrl: true },
  });
  if (!evidence?.fileUrl) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  if (/^https?:\/\//i.test(evidence.fileUrl)) {
    return NextResponse.redirect(evidence.fileUrl);
  }

  const result = await downloadImage(evidence.fileUrl);
  if (!result) {
    return NextResponse.json(
      { error: "Fichier indisponible dans cet environnement (dépôt simulé, aucun fichier réel stocké)." },
      { status: 404 },
    );
  }

  const contentType = result.contentType ?? "application/octet-stream";
  const headers: Record<string, string> = { "Content-Type": contentType };
  if (!shouldServeInline(contentType)) {
    headers["Content-Disposition"] = `attachment; filename="${evidence.title.replace(/[^\w.-]+/g, "_")}.${extensionForMimeType(contentType)}"`;
  }

  return new NextResponse(result.stream, { headers });
}
