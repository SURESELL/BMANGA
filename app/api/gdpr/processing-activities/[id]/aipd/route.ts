import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac";
import { canEditAipd, canValidateAipd } from "@/lib/aipd";
import type { UserRole } from "@/types";

const UpsertAipdSchema = z.object({
  necessity: z.string().max(4000).optional(),
  proportionality: z.string().max(4000).optional(),
  risksDescription: z.string().max(4000).optional(),
  mitigationMeasures: z.string().max(4000).optional(),
  residualRisk: z.enum(["LOW", "MEDIUM", "HIGH"]).optional(),
  status: z.enum(["DRAFT", "VALIDATED"]).optional(),
});

async function getActivityOrNull(id: string, orgId: string) {
  return db.processingActivity.findFirst({ where: { id, organizationId: orgId }, include: { aipd: true } });
}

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

  const activity = await getActivityOrNull(id, orgId);
  if (!activity) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  return NextResponse.json(activity.aipd ?? null);
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "gdpr", "create");
  if (forbidden) return forbidden;

  const activity = await getActivityOrNull(id, orgId);
  if (!activity) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  if (activity.aipd) {
    return NextResponse.json({ error: "Une AIPD existe déjà pour ce traitement." }, { status: 409 });
  }

  const body = await req.json().catch(() => null);
  const parsed = UpsertAipdSchema.safeParse(body ?? {});
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  const userId = (session.user as { id?: string })?.id;

  const aipd = await db.dataProtectionImpactAssessment.create({
    data: {
      processingActivityId: id,
      necessity: parsed.data.necessity,
      proportionality: parsed.data.proportionality,
      risksDescription: parsed.data.risksDescription,
      mitigationMeasures: parsed.data.mitigationMeasures,
      residualRisk: parsed.data.residualRisk,
      createdBy: userId,
    },
  });

  return NextResponse.json(aipd, { status: 201 });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "gdpr", "update");
  if (forbidden) return forbidden;

  const activity = await getActivityOrNull(id, orgId);
  if (!activity) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  if (!activity.aipd) return NextResponse.json({ error: "Aucune AIPD pour ce traitement." }, { status: 404 });

  const editCheck = canEditAipd(activity.aipd.status);
  if (!editCheck.allowed) {
    return NextResponse.json({ error: editCheck.reason }, { status: 409 });
  }

  const body = await req.json().catch(() => null);
  const parsed = UpsertAipdSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  const { status: nextStatus, ...rest } = parsed.data;

  if (nextStatus === "VALIDATED") {
    const validationCheck = canValidateAipd({
      necessity: rest.necessity ?? activity.aipd.necessity,
      proportionality: rest.proportionality ?? activity.aipd.proportionality,
      risksDescription: rest.risksDescription ?? activity.aipd.risksDescription,
      mitigationMeasures: rest.mitigationMeasures ?? activity.aipd.mitigationMeasures,
      residualRisk: rest.residualRisk ?? activity.aipd.residualRisk,
    });
    if (!validationCheck.allowed) {
      return NextResponse.json({ error: validationCheck.reason }, { status: 409 });
    }
  }

  const userId = (session.user as { id?: string })?.id;
  const now = new Date();

  const updated = await db.dataProtectionImpactAssessment.update({
    where: { processingActivityId: id },
    data: {
      ...rest,
      ...(nextStatus === "VALIDATED"
        ? { status: "VALIDATED" as const, validatedAt: now, validatedBy: userId }
        : {}),
    },
  });

  return NextResponse.json(updated);
}
