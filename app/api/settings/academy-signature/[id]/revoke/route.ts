import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";

/**
 * Révocation explicite d'une signature — les certificats déjà émis avec
 * cette version ne sont jamais modifiés rétroactivement (un certificat
 * émis reste valide tel quel ; seule une nouvelle émission ne pourra plus
 * utiliser cette version).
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

  const updated = await db.certificateSignatureAsset.update({
    where: { id },
    data: { isActive: false, revokedBy: userId, revokedAt: new Date() },
  });

  await db.auditLog.create({
    data: { organizationId: orgId, userId, action: "REVOKE_ACADEMY_SIGNATURE", resource: "CertificateSignatureAsset", resourceId: id },
  });

  return NextResponse.json(updated);
}
