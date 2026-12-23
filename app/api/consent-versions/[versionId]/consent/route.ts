import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { canConsentToVersion } from "@/lib/consent";

async function getVersionInOrg(versionId: string, orgId: string) {
  return db.consentVersion.findFirst({
    where: { id: versionId, processingActivity: { organizationId: orgId } },
  });
}

// Donner ou révoquer son propre consentement : action en libre-service de
// la personne concernée elle-même, pas une permission de module RBAC —
// n'importe quel utilisateur authentifié de l'organisation peut consentir
// pour lui-même, jamais pour un tiers.
export async function POST(_req: NextRequest, { params }: { params: Promise<{ versionId: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  // Prisma ignore un filtre `undefined` : sans ce garde-fou, un compte sans
  // organisation (consultant, super admin) atteindrait toutes les organisations.
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const userId = (session.user as { id?: string })?.id;
  if (!userId) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const { versionId } = await params;
  const version = await getVersionInOrg(versionId, orgId);
  if (!version) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  const check = canConsentToVersion(version);
  if (!check.allowed) {
    return NextResponse.json({ error: check.reason }, { status: 409 });
  }

  const record = await db.consentRecord.upsert({
    where: { consentVersionId_userId: { consentVersionId: versionId, userId } },
    create: { consentVersionId: versionId, userId },
    update: { givenAt: new Date(), revokedAt: null },
  });

  return NextResponse.json(record, { status: 201 });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ versionId: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const userId = (session.user as { id?: string })?.id;
  if (!userId) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const { versionId } = await params;
  const version = await getVersionInOrg(versionId, orgId);
  if (!version) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  const record = await db.consentRecord.findUnique({
    where: { consentVersionId_userId: { consentVersionId: versionId, userId } },
  });
  if (!record || record.revokedAt) {
    return NextResponse.json({ error: "Aucun consentement actif à révoquer." }, { status: 409 });
  }

  const updated = await db.consentRecord.update({
    where: { consentVersionId_userId: { consentVersionId: versionId, userId } },
    data: { revokedAt: new Date() },
  });

  return NextResponse.json(updated);
}
