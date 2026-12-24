import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";

const CreateProcessingActivitySchema = z.object({
  name: z.string().min(2).max(200),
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
});

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json([]);

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "gdpr", "view");
  if (forbidden) return forbidden;

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status");

  const activities = await db.processingActivity.findMany({
    where: {
      organizationId: orgId,
      ...(status ? { status: status as "DRAFT" | "ACTIVE" | "ARCHIVED" } : {}),
    },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
  });

  return NextResponse.json(activities);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation requise" }, { status: 400 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "gdpr", "create");
  if (forbidden) return forbidden;

  const body = await req.json().catch(() => null);
  const parsed = CreateProcessingActivitySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  const userId = (session.user as { id?: string }).id;

  const activity = await db.processingActivity.create({
    data: { ...parsed.data, organizationId: orgId, createdBy: userId },
  });

  await db.auditLog.create({
    data: {
      userId: session.user.id!,
      action: "CREATE_PROCESSING_ACTIVITY",
      resource: "ProcessingActivity",
      resourceId: activity.id,
      organizationId: orgId,
    },
  });

  return NextResponse.json(activity, { status: 201 });
}
