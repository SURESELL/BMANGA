import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";

const UpdateScheduleSchema = z.object({
  recipientEmails: z.array(z.string().email()).max(10),
  isActive: z.boolean(),
});

/**
 * Calendrier d'envoi périodique des tableaux de bord (PRE-F17 du CDC
 * PREUVIA 360, "report_schedule") : un seul par organisation. L'envoi
 * réel est effectué par la tâche planifiée
 * `app/api/cron/analytics-reports/route.ts` ; cette route ne fait que
 * lire/modifier la configuration (destinataires, actif/inactif).
 */
export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json(null);

  const schedule = await db.reportSchedule.findUnique({ where: { organizationId: orgId } });
  return NextResponse.json(schedule);
}

export async function PUT(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  const userId = session.user.id;
  if (!orgId || !userId) return NextResponse.json({ error: "Organisation requise" }, { status: 400 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "analytics", "update");
  if (forbidden) return forbidden;

  const body = await req.json().catch(() => null);
  const parsed = UpdateScheduleSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  const { recipientEmails, isActive } = parsed.data;

  const schedule = await db.reportSchedule.upsert({
    where: { organizationId: orgId },
    update: { recipientEmails, isActive, updatedBy: userId },
    create: { organizationId: orgId, recipientEmails, isActive, createdBy: userId, updatedBy: userId },
  });

  return NextResponse.json(schedule);
}
