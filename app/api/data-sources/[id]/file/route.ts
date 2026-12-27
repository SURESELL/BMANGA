import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";
import { dataParcoursDisabledResponse, isDataParcoursEnabled } from "@/lib/data-knowledge";
import { extensionForMimeType, uploadImage, downloadImage, validateDocumentUpload, shouldServeInline } from "@/lib/blob-storage";
import { commitDataSourceFileUpload, DataSourceDeletedDuringUploadError } from "@/lib/file-upload-guards";

/**
 * Dépôt/lecture du fichier d'une source (DEC-10). Même principe que les
 * photos de mesures (lib/blob-storage.ts) : chemin de blob privé stocké en
 * base, jamais une URL publique — la lecture passe toujours par GET ici,
 * authentifiée et cloisonnée par organisation.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isDataParcoursEnabled()) return dataParcoursDisabledResponse();

  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation requise" }, { status: 400 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "data", "update");
  if (forbidden) return forbidden;

  const { id } = await params;
  const source = await db.dataSource.findFirst({ where: { id, organizationId: orgId }, select: { id: true, deletedAt: true } });
  if (!source) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  if (source.deletedAt) return NextResponse.json({ error: "Source invalidée : aucun nouveau fichier possible." }, { status: 409 });

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Aucun fichier reçu." }, { status: 400 });

  const check = validateDocumentUpload(file.type, file.size);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });

  const userId = session.user.id!;
  const requestedPathname = `data-sources/${orgId}/${source.id}/${randomUUID()}.${extensionForMimeType(file.type)}`;
  let pathname: string;
  let simulated: boolean;
  try {
    ({ pathname, simulated } = await uploadImage(file, requestedPathname));
  } catch (error) {
    console.error("[data-sources/file] échec du dépôt Blob", error);
    const message = error instanceof Error ? error.message : "Erreur inconnue";
    return NextResponse.json({ error: `Le dépôt du fichier a échoué : ${message}` }, { status: 502 });
  }

  // Le statut a déjà été vérifié ci-dessus, mais l'upload vers le blob
  // prend du temps : la source a pu être invalidée entre-temps (voir
  // lib/file-upload-guards.ts).
  let updated;
  try {
    updated = await commitDataSourceFileUpload(
      source.id,
      { pathname, mimeType: file.type, fileSize: file.size },
      { organizationId: orgId, userId, simulated }
    );
  } catch (error) {
    if (error instanceof DataSourceDeletedDuringUploadError) {
      return NextResponse.json({ error: "Source invalidée pendant le dépôt du fichier : aucun fichier conservé." }, { status: 409 });
    }
    throw error;
  }

  return NextResponse.json({ ...updated, simulated }, { status: 201 });
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isDataParcoursEnabled()) return dataParcoursDisabledResponse();

  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation requise" }, { status: 400 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "data", "view");
  if (forbidden) return forbidden;

  const { id } = await params;
  const source = await db.dataSource.findFirst({
    where: { id, organizationId: orgId },
    select: { filePathname: true, fileMimeType: true },
  });
  if (!source?.filePathname) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  const result = await downloadImage(source.filePathname);
  if (!result) {
    return NextResponse.json(
      { error: "Fichier indisponible dans cet environnement (dépôt simulé, aucun fichier réel stocké)." },
      { status: 404 },
    );
  }

  const contentType = result.contentType ?? source.fileMimeType ?? "application/octet-stream";
  const headers: Record<string, string> = { "Content-Type": contentType };
  if (!shouldServeInline(contentType)) {
    headers["Content-Disposition"] = `attachment; filename="source.${extensionForMimeType(contentType)}"`;
  }

  return new NextResponse(result.stream, { headers });
}
