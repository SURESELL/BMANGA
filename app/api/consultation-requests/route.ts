import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  isDurationValid,
  MIN_CONSULTATION_DURATION_MINUTES,
  MEETING_MODE_LABELS,
  sendConsultationRequestedEmail,
} from "@/lib/consultation-requests";

const createSchema = z.object({
  meetingMode: z.enum(["VIDEO", "PHONE", "ON_SITE"]),
  proposedSlots: z.array(z.string().datetime()).min(1).max(5),
  durationMinutes: z.number().int(),
  context: z.string().max(2000).optional(),
});

/**
 * Demande de rendez-vous par un client dont le mandat consultant approche de
 * sa fin (PREUVIA_360_PROMPT_CLAUDE_CODE.md §2). Toujours PENDING à la
 * création — jamais auto-confirmée. Le consultant (contact unique pour
 * l'instant) confirme ou décline via /api/consultant/consultation-requests/[id].
 */
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  const userId = session.user.id;
  const organizationId = (session.user as { organizationId?: string }).organizationId;
  if (!organizationId) {
    return NextResponse.json({ error: "Aucune organisation associée à ce compte." }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });
  }

  if (!isDurationValid(parsed.data.durationMinutes)) {
    return NextResponse.json(
      { error: `La durée minimale d'intervention est de ${MIN_CONSULTATION_DURATION_MINUTES} minutes (2h).` },
      { status: 400 }
    );
  }

  // Le cabinet consultant est dérivé du mandat ACTIF de l'organisation —
  // jamais fourni par le client HTTP.
  const access = await db.consultantClientAccess.findFirst({
    where: { organizationId, status: "ACTIVE" },
    include: {
      consultancyWorkspace: {
        include: { members: { where: { role: { in: ["CONSULTANT", "SUPER_ADMIN"] } } } },
      },
      organization: { select: { name: true } },
    },
  });
  if (!access) {
    return NextResponse.json({ error: "Aucun mandat consultant actif pour cette organisation." }, { status: 404 });
  }

  const request = await db.consultationRequest.create({
    data: {
      organizationId,
      consultancyWorkspaceId: access.consultancyWorkspaceId,
      requestedByUserId: userId,
      meetingMode: parsed.data.meetingMode,
      proposedSlots: parsed.data.proposedSlots,
      durationMinutes: parsed.data.durationMinutes,
      context: parsed.data.context,
    },
  });

  // Contact unique pour l'instant (pas de sélection entre plusieurs
  // consultants — hors scope) : notifie chaque membre consultant/admin du
  // cabinet, en pratique une seule personne aujourd'hui.
  for (const consultant of access.consultancyWorkspace.members) {
    await sendConsultationRequestedEmail(consultant.email, {
      organizationName: access.organization.name,
      meetingModeLabel: MEETING_MODE_LABELS[parsed.data.meetingMode],
      durationMinutes: parsed.data.durationMinutes,
    });
    await db.notification.create({
      data: {
        userId: consultant.id,
        type: "CONSULTATION_REQUEST_CREATED",
        title: "Nouvelle demande de rendez-vous",
        message: `${access.organization.name} a demandé un rendez-vous.`,
        link: "/consultant/consultation-requests",
      },
    });
  }

  await db.auditLog.create({
    data: {
      organizationId,
      userId,
      action: "CONSULTATION_REQUEST_CREATED",
      resource: "consultation_request",
      resourceId: request.id,
      details: { meetingMode: request.meetingMode, durationMinutes: request.durationMinutes },
    },
  });

  return NextResponse.json(request, { status: 201 });
}

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  const organizationId = (session.user as { organizationId?: string }).organizationId;
  if (!organizationId) {
    return NextResponse.json({ error: "Aucune organisation associée à ce compte." }, { status: 403 });
  }

  const requests = await db.consultationRequest.findMany({
    where: { organizationId },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json(requests);
}
