import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";

/**
 * Activation explicite d'une version de signature — désactive automatiquement
 * la précédente version active (une seule signature active à la fois par
 * organisation, pour qu'un certificat émis ne puisse jamais référencer deux
 * identités concurrentes).
 */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  const userId = session.user.id;
  if (!orgId || !userId) return NextResponse.json({ error: "Organisation introuvable" }, { status: 403 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "certificates", "update");
  if (forbidden) return forbidden;

  const { id } = await params;
  const asset = await db.certificateSignatureAsset.findFirst({ where: { id, organizationId: orgId } });
  if (!asset) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  if (asset.revokedAt) return NextResponse.json({ error: "Cette version a été révoquée et ne peut plus être activée." }, { status: 409 });

  const updated = await db.$transaction(async (tx) => {
    await tx.certificateSignatureAsset.updateMany({
      where: { organizationId: orgId, isActive: true },
      data: { isActive: false },
    });
    return tx.certificateSignatureAsset.update({
      where: { id },
      data: { isActive: true, activatedBy: userId, activatedAt: new Date() },
    });
  });

  await db.auditLog.create({
    data: { organizationId: orgId, userId, action: "ACTIVATE_ACADEMY_SIGNATURE", resource: "CertificateSignatureAsset", resourceId: id },
  });

  return NextResponse.json(updated);
}
