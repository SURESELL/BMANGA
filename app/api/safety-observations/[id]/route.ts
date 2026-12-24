import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac";
import { canTransitionObservationStatus, canEscalateObservation } from "@/lib/safety-observations";
import type { UserRole } from "@/types";

const UpdateObservationSchema = z.object({
  status: z.enum(["OPEN", "REVIEWED", "ESCALATED", "CLOSED"]).optional(),
  reviewComment: z.string().max(2000).optional(),
  escalatedIncidentId: z.string().optional(),
});

function sanitize<T extends { anonymous: boolean; reportedById: string | null }>(observation: T) {
  if (!observation.anonymous) return observation;
  return { ...observation, reportedById: null, reportedBy: null };
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  // Prisma ignore un filtre `undefined` : sans ce garde-fou, un compte sans
  // organisation (consultant, super admin) atteindrait toutes les organisations.
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "safety_observations", "view");
  if (forbidden) return forbidden;

  const observation = await db.safetyObservation.findFirst({
    where: { id, organizationId: orgId },
    include: {
      reportedBy: { select: { id: true, name: true, email: true } },
      reviewedBy: { select: { id: true, name: true, email: true } },
    },
  });
  if (!observation) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  return NextResponse.json(sanitize(observation));
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "safety_observations", "update");
  if (forbidden) return forbidden;

  const observation = await db.safetyObservation.findFirst({ where: { id, organizationId: orgId } });
  if (!observation) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  const body = await req.json().catch(() => null);
  const parsed = UpdateObservationSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  const { status: nextStatus, escalatedIncidentId, reviewComment } = parsed.data;

  if (nextStatus && nextStatus !== observation.status) {
    const transitionCheck = canTransitionObservationStatus(observation.status, nextStatus);
    if (!transitionCheck.allowed) {
      return NextResponse.json({ error: transitionCheck.reason }, { status: 409 });
    }
    if (nextStatus === "ESCALATED") {
      const escalateCheck = canEscalateObservation({ escalatedIncidentId: escalatedIncidentId ?? observation.escalatedIncidentId });
      if (!escalateCheck.allowed) {
        return NextResponse.json({ error: escalateCheck.reason }, { status: 409 });
      }
      const incident = await db.incident.findFirst({
        where: { id: escalatedIncidentId ?? observation.escalatedIncidentId ?? undefined, organizationId: orgId },
      });
      if (!incident) {
        return NextResponse.json({ error: "L'incident désigné pour l'escalade est introuvable." }, { status: 400 });
      }
    }
  }

  const userId = (session.user as { id?: string })?.id;
  const now = new Date();
  const isReviewAction = (nextStatus && nextStatus !== observation.status) || reviewComment !== undefined;

  const updated = await db.safetyObservation.update({
    where: { id },
    data: {
      ...(reviewComment !== undefined ? { reviewComment } : {}),
      ...(escalatedIncidentId !== undefined ? { escalatedIncidentId } : {}),
      ...(nextStatus && nextStatus !== observation.status ? { status: nextStatus } : {}),
      ...(nextStatus === "CLOSED" && observation.status !== "CLOSED" ? { closedAt: now } : {}),
      ...(isReviewAction ? { reviewedById: userId, reviewedAt: now } : {}),
    },
    include: {
      reportedBy: { select: { id: true, name: true, email: true } },
      reviewedBy: { select: { id: true, name: true, email: true } },
    },
  });

  return NextResponse.json(sanitize(updated));
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "safety_observations", "delete");
  if (forbidden) return forbidden;

  const observation = await db.safetyObservation.findFirst({ where: { id, organizationId: orgId } });
  if (!observation) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  await db.safetyObservation.delete({ where: { id } });
  return NextResponse.json({ success: true });
}
