import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac";
import { canTransitionInvestigationStatus, canCompleteInvestigation } from "@/lib/investigations";
import type { UserRole } from "@/types";

const UpdateInvestigationSchema = z.object({
  status: z.enum(["OPEN", "IN_PROGRESS", "COMPLETED", "CLOSED"]).optional(),
  method: z.enum(["FIVE_WHYS", "ISHIKAWA", "FAULT_TREE", "OTHER"]).optional(),
  leadInvestigatorId: z.string().nullable().optional(),
  targetDate: z.string().datetime().nullable().optional(),
  findings: z.string().optional(),
  rootCauses: z.string().optional(),
  contributingFactors: z.string().optional(),
});

const INVESTIGATION_INCLUDE = {
  leadInvestigator: { select: { id: true, name: true, email: true } },
};

async function loadInvestigation(incidentId: string, investigationId: string, orgId: string) {
  const incident = await db.incident.findFirst({ where: { id: incidentId, organizationId: orgId } });
  if (!incident) return { incident: null, investigation: null };

  const investigation = await db.investigation.findFirst({
    where: { id: investigationId, incidentId },
    include: INVESTIGATION_INCLUDE,
  });
  return { incident, investigation };
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; investigationId: string }> }
) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  // Prisma ignore un filtre `undefined` : sans ce garde-fou, un compte sans
  // organisation (consultant, super admin) atteindrait toutes les organisations.
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id, investigationId } = await params;

  const { incident, investigation } = await loadInvestigation(id, investigationId, orgId);
  if (!incident) return NextResponse.json({ error: "Incident introuvable." }, { status: 404 });
  if (!investigation) return NextResponse.json({ error: "Enquête introuvable." }, { status: 404 });

  return NextResponse.json(investigation);
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; investigationId: string }> }
) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id, investigationId } = await params;

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "incidents", "update");
  if (forbidden) return forbidden;

  const { incident, investigation } = await loadInvestigation(id, investigationId, orgId);
  if (!incident) return NextResponse.json({ error: "Incident introuvable." }, { status: 404 });
  if (!investigation) return NextResponse.json({ error: "Enquête introuvable." }, { status: 404 });

  const body = await req.json().catch(() => null);
  const parsed = UpdateInvestigationSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  const { status: nextStatus, targetDate, leadInvestigatorId, ...rest } = parsed.data;

  if (nextStatus) {
    const transition = canTransitionInvestigationStatus(investigation.status, nextStatus);
    if (!transition.allowed) {
      return NextResponse.json({ error: transition.reason }, { status: 409 });
    }
    if (nextStatus === "COMPLETED" || nextStatus === "CLOSED") {
      const completion = canCompleteInvestigation({
        rootCauses: rest.rootCauses ?? investigation.rootCauses,
        findings: rest.findings ?? investigation.findings,
      });
      if (!completion.allowed) {
        return NextResponse.json({ error: completion.reason }, { status: 409 });
      }
    }
  }

  if (leadInvestigatorId) {
    const lead = await db.user.findFirst({
      where: { id: leadInvestigatorId, organizationId: orgId, isActive: true, deletedAt: null },
    });
    if (!lead) {
      return NextResponse.json({ error: "Enquêteur responsable invalide : doit être un membre actif de l'organisation." }, { status: 400 });
    }
  }

  const now = new Date();
  const updated = await db.investigation.update({
    where: { id: investigationId },
    data: {
      ...rest,
      ...(nextStatus ? { status: nextStatus } : {}),
      ...(leadInvestigatorId !== undefined ? { leadInvestigatorId } : {}),
      ...(targetDate !== undefined ? { targetDate: targetDate ? new Date(targetDate) : null } : {}),
      ...(nextStatus === "COMPLETED" && !investigation.completedAt ? { completedAt: now } : {}),
      ...(nextStatus === "CLOSED" && !investigation.closedAt ? { closedAt: now } : {}),
    },
    include: INVESTIGATION_INCLUDE,
  });

  return NextResponse.json(updated);
}
