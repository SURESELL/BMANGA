import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/rbac";
import { extensionForMimeType, uploadImage, validateImageUpload } from "@/lib/blob-storage";
import type { UserRole } from "@/types";

/**
 * Identité et signature des certificats PREUVIA Academy
 * (PREUVIA_Claude_Code_5_0.md §4). Les fichiers réels (signature, tampon)
 * sont stockés en privé, jamais exposés publiquement — la lecture passe
 * uniquement par la génération serveur du PDF (lib/academy/certificates.ts).
 * Un nouveau dépôt crée toujours une version INACTIVE : l'activation est un
 * acte explicite et distinct (voir [id]/activate), jamais automatique.
 */
export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation introuvable" }, { status: 403 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "certificates", "update");
  if (forbidden) return forbidden;

  const assets = await db.certificateSignatureAsset.findMany({
    where: { organizationId: orgId },
    orderBy: { version: "desc" },
    select: {
      id: true, version: true, signatoryName: true, signatoryTitle: true, isActive: true,
      activatedAt: true, revokedAt: true, createdAt: true, stampFileUrl: true,
    },
  });
  return NextResponse.json(assets);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation introuvable" }, { status: 403 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "certificates", "update");
  if (forbidden) return forbidden;

  const form = await req.formData().catch(() => null);
  const signatureFile = form?.get("signatureFile");
  const stampFile = form?.get("stampFile");
  const signatoryName = form?.get("signatoryName");
  const signatoryTitle = form?.get("signatoryTitle");

  if (!(signatureFile instanceof File) || typeof signatoryName !== "string" || !signatoryName.trim()) {
    return NextResponse.json({ error: "Fichier de signature et nom du signataire requis." }, { status: 400 });
  }

  const sigCheck = validateImageUpload(signatureFile.type, signatureFile.size);
  if (!sigCheck.ok) return NextResponse.json({ error: sigCheck.error }, { status: 400 });

  if (stampFile instanceof File) {
    const stampCheck = validateImageUpload(stampFile.type, stampFile.size);
    if (!stampCheck.ok) return NextResponse.json({ error: stampCheck.error }, { status: 400 });
  }

  const count = await db.certificateSignatureAsset.count({ where: { organizationId: orgId } });
  const version = count + 1;

  let signatureFileUrl: string;
  let stampFileUrl: string | null = null;
  try {
    ({ pathname: signatureFileUrl } = await uploadImage(
      signatureFile,
      `academy-signatures/${orgId}/${randomUUID()}.${extensionForMimeType(signatureFile.type)}`
    ));
    if (stampFile instanceof File) {
      ({ pathname: stampFileUrl } = await uploadImage(
        stampFile,
        `academy-signatures/${orgId}/${randomUUID()}.${extensionForMimeType(stampFile.type)}`
      ));
    }
  } catch (error) {
    console.error("[academy-signature] échec du dépôt Blob", error);
    const message = error instanceof Error ? error.message : "Erreur inconnue";
    return NextResponse.json({ error: `Le dépôt du fichier a échoué : ${message}` }, { status: 502 });
  }

  const asset = await db.certificateSignatureAsset.create({
    data: {
      organizationId: orgId,
      version,
      signatoryName: signatoryName.trim(),
      signatoryTitle: typeof signatoryTitle === "string" && signatoryTitle.trim() ? signatoryTitle.trim() : null,
      signatureFileUrl,
      stampFileUrl,
      isActive: false,
    },
  });

  return NextResponse.json(
    { id: asset.id, version: asset.version, signatoryName: asset.signatoryName, isActive: asset.isActive },
    { status: 201 }
  );
}
