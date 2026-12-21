import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getUserConsultancyWorkspaceId } from "@/lib/consultant/access";
import { sendConsultationRespondedEmail } from "@/lib/consultation-requests";

const respondSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("confirm"), scheduledAt: z.string().datetime() }),
  z.object({ action: z.literal("decline"), reason: z.string().max(1000).optional() }),
]);

/**
 * Confirmation ou refus d'une demande de rendez-vous par le consultant
 * (toujours Bertrand/contact unique pour l'instant) — jamais d'auto-
 * confirmation côté client (PREUVIA_360_PROMPT_CLAUDE_CODE.md §2).
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  const userId = session.user.id;

  const role = (session.user as { role?: string }).role;
  if (role !== "CONSULTANT" && role !== "SUPER_ADMIN") {
    return NextResponse.json({ error: "Permissions insuffisantes." }, { status: 403 });
  }

  const workspaceId = await getUserConsultancyWorkspaceId(userId);
  if (!workspaceId) {
    return NextResponse.json({ error: "Aucun espace consultant associé à ce compte." }, { status: 403 });
  }

  const { id } = await params;
  const body = await req.json().catch(() => null);
  const parsed = respondSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });
  }

  const existing = await db.consultationRequest.findUnique({
    where: { id },
    include: { organization: { select: { id: true, name: true } } },
  });
  // Filtre strictement par le cabinet du consultant connecté — jamais par un
  // id de demande seul, pour éviter qu'un cabinet ne réponde à la demande d'un
  // autre cabinet.
  if (!existing || existing.consultancyWorkspaceId !== workspaceId) {
    return NextResponse.json({ error: "Demande introuvable." }, { status: 404 });
  }
  if (existing.status !== "PENDING") {
    return NextResponse.json({ error: "Cette demande a déjà reçu une réponse." }, { status: 409 });
  }

  const updated = await db.consultationRequest.update({
    where: { id },
    data:
      parsed.data.action === "confirm"
        ? {
            status: "CONFIRMED",
            scheduledAt: new Date(parsed.data.scheduledAt),
            respondedByUserId: userId,
            respondedAt: new Date(),
          }
        : {
            status: "DECLINED",
            declineReason: parsed.data.reason,
            respondedByUserId: userId,
            respondedAt: new Date(),
          },
  });

  const clientAdmin = await db.user.findFirst({
    where: { organizationId: existing.organizationId, role: "ORG_ADMIN" },
    select: { email: true },
  });
  if (clientAdmin) {
    await sendConsultationRespondedEmail(
      clientAdmin.email,
      parsed.data.action === "confirm"
        ? { confirmed: true, scheduledAt: new Date(parsed.data.scheduledAt) }
        : { confirmed: false, reason: parsed.data.reason ?? null }
    );
  }

  await db.auditLog.create({
    data: {
      organizationId: existing.organizationId,
      userId,
      action: parsed.data.action === "confirm" ? "CONSULTATION_REQUEST_CONFIRMED" : "CONSULTATION_REQUEST_DECLINED",
      resource: "consultation_request",
      resourceId: id,
      details: parsed.data,
    },
  });

  return NextResponse.json(updated);
}
