import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";
import { extensionForMimeType, uploadImage, downloadImage, validateDocumentUpload, shouldServeInline } from "@/lib/blob-storage";
import { commitDocumentFileUpload, DocumentApprovedDuringUploadError } from "@/lib/file-upload-guards";

/**
 * Dépôt/lecture du fichier d'un document (DEC-11). Même principe que les
 * sources DATA (app/api/data-sources/[id]/file/route.ts) : chemin de blob
 * privé stocké dans Document.fileUrl, jamais une URL publique — la lecture
 * passe toujours par ce GET, authentifiée et cloisonnée par organisation.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation requise" }, { status: 400 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "documents", "update");
  if (forbidden) return forbidden;

  const { id } = await params;
  const document = await db.document.findFirst({ where: { id, organizationId: orgId }, select: { id: true, status: true } });
  if (!document) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  if (document.status === "APPROVED") {
    return NextResponse.json({ error: "Document approuvé : verrouillé, créez une nouvelle version." }, { status: 409 });
  }

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Aucun fichier reçu." }, { status: 400 });

  const check = validateDocumentUpload(file.type, file.size);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });

  const userId = session.user.id!;
  const requestedPathname = `documents/${orgId}/${document.id}/${randomUUID()}.${extensionForMimeType(file.type)}`;
  let pathname: string;
  let simulated: boolean;
  try {
    ({ pathname, simulated } = await uploadImage(file, requestedPathname));
  } catch (error) {
    console.error("[documents/file] échec du dépôt Blob", error);
    const message = error instanceof Error ? error.message : "Erreur inconnue";
    return NextResponse.json({ error: `Le dépôt du fichier a échoué : ${message}` }, { status: 502 });
  }

  // Le statut a déjà été vérifié ci-dessus, mais l'upload vers le blob
  // prend du temps : le document a pu être approuvé entre-temps (voir
  // lib/file-upload-guards.ts).
  let updated;
  try {
    updated = await commitDocumentFileUpload(
      document.id,
      { pathname, mimeType: file.type, fileSize: file.size },
      { organizationId: orgId, userId, simulated }
    );
  } catch (error) {
    if (error instanceof DocumentApprovedDuringUploadError) {
      return NextResponse.json(
        { error: "Document approuvé pendant le dépôt du fichier : verrouillé, créez une nouvelle version." },
        { status: 409 }
      );
    }
    throw error;
  }

  return NextResponse.json({ ...updated, simulated }, { status: 201 });
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation requise" }, { status: 400 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "documents", "view");
  if (forbidden) return forbidden;

  const { id } = await params;
  const document = await db.document.findFirst({
    where: { id, organizationId: orgId },
    select: { title: true, fileUrl: true, mimeType: true },
  });
  if (!document?.fileUrl) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  if (/^https?:\/\//i.test(document.fileUrl)) {
    return NextResponse.redirect(document.fileUrl);
  }

  const result = await downloadImage(document.fileUrl);
  if (!result) {
    return NextResponse.json(
      { error: "Fichier indisponible dans cet environnement (dépôt simulé, aucun fichier réel stocké)." },
      { status: 404 },
    );
  }

  const contentType = result.contentType ?? document.mimeType ?? "application/octet-stream";
  const headers: Record<string, string> = { "Content-Type": contentType };
  if (!shouldServeInline(contentType)) {
    headers["Content-Disposition"] = `attachment; filename="${document.title.replace(/[^\w.-]+/g, "_")}.${extensionForMimeType(contentType)}"`;
  }

  return new NextResponse(result.stream, { headers });
}
