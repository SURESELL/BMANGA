import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac";
import { hasActiveInvestigation } from "@/lib/investigations";
import type { UserRole } from "@/types";

const CreateInvestigationSchema = z.object({
  method: z.enum(["FIVE_WHYS", "ISHIKAWA", "FAULT_TREE", "OTHER"]).default("OTHER"),
  leadInvestigatorId: z.string().optional(),
  targetDate: z.string().datetime().optional(),
});

const INVESTIGATION_INCLUDE = {
  leadInvestigator: { select: { id: true, name: true, email: true } },
};

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  // Prisma ignore un filtre `undefined` : sans ce garde-fou, un compte sans
  // organisation (consultant, super admin) atteindrait toutes les organisations.
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const incident = await db.incident.findFirst({ where: { id, organizationId: orgId } });
  if (!incident) return NextResponse.json({ error: "Incident introuvable." }, { status: 404 });

  const investigations = await db.investigation.findMany({
    where: { incidentId: id },
    include: INVESTIGATION_INCLUDE,
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json(investigations);
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const userId = (session.user as { id?: string })?.id;
  const { id } = await params;

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "incidents", "update");
  if (forbidden) return forbidden;

  const incident = await db.incident.findFirst({ where: { id, organizationId: orgId } });
  if (!incident) return NextResponse.json({ error: "Incident introuvable." }, { status: 404 });
  if (incident.status === "CLOSED" || incident.status === "ARCHIVED") {
    return NextResponse.json({ error: "Impossible d'ouvrir une enquête sur un incident clôturé ou archivé." }, { status: 409 });
  }

  const body = await req.json().catch(() => null);
  const parsed = CreateInvestigationSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  const existing = await db.investigation.findMany({ where: { incidentId: id }, select: { status: true } });
  if (hasActiveInvestigation(existing)) {
    return NextResponse.json(
      { error: "Une enquête est déjà active sur cet incident : clôturez-la avant d'en ouvrir une nouvelle." },
      { status: 409 }
    );
  }

  if (parsed.data.leadInvestigatorId) {
    const lead = await db.user.findFirst({
      where: { id: parsed.data.leadInvestigatorId, organizationId: orgId, isActive: true, deletedAt: null },
    });
    if (!lead) {
      return NextResponse.json({ error: "Enquêteur responsable invalide : doit être un membre actif de l'organisation." }, { status: 400 });
    }
  }

  const { targetDate, ...rest } = parsed.data;

  const investigation = await db.$transaction(async (tx) => {
    const created = await tx.investigation.create({
      data: {
        ...rest,
        incidentId: id,
        organizationId: orgId,
        createdBy: userId,
        ...(targetDate ? { targetDate: new Date(targetDate) } : {}),
      },
      include: INVESTIGATION_INCLUDE,
    });
    if (incident.status === "DECLARED") {
      await tx.incident.update({ where: { id }, data: { status: "UNDER_INVESTIGATION" } });
    }
    return created;
  });

  return NextResponse.json(investigation, { status: 201 });
}
