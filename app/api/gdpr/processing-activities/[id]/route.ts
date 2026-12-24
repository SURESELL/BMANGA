import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac";
import { canActivateProcessingActivity, canTransitionProcessingActivityStatus } from "@/lib/gdpr";
import { canActivateWithAipd } from "@/lib/aipd";
import type { UserRole } from "@/types";

const UpdateProcessingActivitySchema = z.object({
  name: z.string().min(2).max(200).optional(),
  purpose: z.string().max(2000).optional(),
  legalBasis: z.enum(["CONSENT", "CONTRACT", "LEGAL_OBLIGATION", "VITAL_INTEREST", "PUBLIC_INTEREST", "LEGITIMATE_INTEREST"]).optional(),
  dataSubjectCategories: z.string().max(500).optional(),
  dataCategories: z.array(z.string().min(1).max(200)).max(50).optional(),
  recipients: z.array(z.string().min(1).max(200)).max(50).optional(),
  retentionPeriod: z.string().max(500).optional(),
  securityMeasures: z.string().max(2000).optional(),
  crossBorderTransfer: z.boolean().optional(),
  transferCountries: z.array(z.string().min(1).max(100)).max(50).optional(),
  transferSafeguards: z.string().max(2000).optional(),
  requiresAipd: z.boolean().optional(),
  status: z.enum(["DRAFT", "ACTIVE", "ARCHIVED"]).optional(),
});

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  // Prisma ignore un filtre `undefined` : sans ce garde-fou, un compte sans
  // organisation (consultant, super admin) atteindrait toutes les organisations.
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "gdpr", "view");
  if (forbidden) return forbidden;

  const activity = await db.processingActivity.findFirst({
    where: { id, organizationId: orgId },
    include: { aipd: true },
  });
  if (!activity) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  return NextResponse.json(activity);
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "gdpr", "update");
  if (forbidden) return forbidden;

  const activity = await db.processingActivity.findFirst({
    where: { id, organizationId: orgId },
    include: { aipd: true },
  });
  if (!activity) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  const body = await req.json().catch(() => null);
  const parsed = UpdateProcessingActivitySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  const { status: nextStatus, ...rest } = parsed.data;

  if (nextStatus && nextStatus !== activity.status) {
    const transitionCheck = canTransitionProcessingActivityStatus(activity.status, nextStatus);
    if (!transitionCheck.allowed) {
      return NextResponse.json({ error: transitionCheck.reason }, { status: 409 });
    }
    if (nextStatus === "ACTIVE") {
      const completenessCheck = canActivateProcessingActivity({
        purpose: rest.purpose ?? activity.purpose,
        dataSubjectCategories: rest.dataSubjectCategories ?? activity.dataSubjectCategories,
        dataCategories: rest.dataCategories ?? activity.dataCategories,
        retentionPeriod: rest.retentionPeriod ?? activity.retentionPeriod,
        crossBorderTransfer: rest.crossBorderTransfer ?? activity.crossBorderTransfer,
        transferSafeguards: rest.transferSafeguards ?? activity.transferSafeguards,
        transferCountries: rest.transferCountries ?? activity.transferCountries,
      });
      if (!completenessCheck.allowed) {
        return NextResponse.json({ error: completenessCheck.reason }, { status: 409 });
      }
      const aipdCheck = canActivateWithAipd(rest.requiresAipd ?? activity.requiresAipd, activity.aipd);
      if (!aipdCheck.allowed) {
        return NextResponse.json({ error: aipdCheck.reason }, { status: 409 });
      }
    }
  }

  const userId = (session.user as { id?: string })?.id;
  const now = new Date();

  const updated = await db.processingActivity.update({
    where: { id },
    data: {
      ...rest,
      ...(nextStatus && nextStatus !== activity.status ? { status: nextStatus } : {}),
      ...(nextStatus === "ACTIVE" && activity.status !== "ACTIVE" ? { activatedAt: now } : {}),
      ...(nextStatus === "ARCHIVED" && activity.status !== "ARCHIVED" ? { archivedAt: now } : {}),
      reviewedAt: now,
      reviewedBy: userId,
    },
  });

  return NextResponse.json(updated);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "gdpr", "delete");
  if (forbidden) return forbidden;

  const activity = await db.processingActivity.findFirst({ where: { id, organizationId: orgId } });
  if (!activity) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  // Un traitement déjà publié ou archivé fait partie de la trace de
  // conformité : seul un brouillon jamais publié peut être supprimé.
  if (activity.status !== "DRAFT") {
    return NextResponse.json(
      { error: "Seul un traitement à l'état brouillon peut être supprimé. Archivez-le plutôt." },
      { status: 409 }
    );
  }

  await db.processingActivity.delete({ where: { id } });
  return NextResponse.json({ success: true });
}
