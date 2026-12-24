import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac";
import { canPublishConsentVersion, nextConsentVersionNumber } from "@/lib/consent";
import type { UserRole } from "@/types";

const PublishConsentVersionSchema = z.object({
  title: z.string().min(2).max(200),
  content: z.string().min(1).max(10000),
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

  const activity = await db.processingActivity.findFirst({ where: { id, organizationId: orgId } });
  if (!activity) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  const userId = (session.user as { id?: string })?.id;

  const versions = await db.consentVersion.findMany({
    where: { processingActivityId: id },
    orderBy: { version: "desc" },
    include: {
      _count: { select: { consentRecords: true } },
      consentRecords: userId ? { where: { userId } } : false,
    },
  });

  return NextResponse.json(versions);
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "gdpr", "create");
  if (forbidden) return forbidden;

  const activity = await db.processingActivity.findFirst({ where: { id, organizationId: orgId } });
  if (!activity) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  const body = await req.json().catch(() => null);
  const parsed = PublishConsentVersionSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  const completenessCheck = canPublishConsentVersion(parsed.data);
  if (!completenessCheck.allowed) {
    return NextResponse.json({ error: completenessCheck.reason }, { status: 409 });
  }

  const userId = (session.user as { id?: string })?.id;

  const created = await db.$transaction(async (tx) => {
    const existing = await tx.consentVersion.findMany({
      where: { processingActivityId: id },
      select: { id: true, version: true, supersededAt: true },
    });

    const current = existing.find((v) => v.supersededAt === null);
    if (current) {
      await tx.consentVersion.update({ where: { id: current.id }, data: { supersededAt: new Date() } });
    }

    return tx.consentVersion.create({
      data: {
        processingActivityId: id,
        version: nextConsentVersionNumber(existing),
        title: parsed.data.title,
        content: parsed.data.content,
        createdBy: userId,
      },
    });
  });

  return NextResponse.json(created, { status: 201 });
}
