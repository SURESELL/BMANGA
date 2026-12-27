import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/rbac";
import { notifyCriticalIncident } from "@/lib/critical-incident-alert";
import { checkRateLimit } from "@/lib/rate-limit";
import type { UserRole } from "@/types";

const INCIDENT_CREATE_RATE_LIMIT = 20;
const INCIDENT_CREATE_RATE_WINDOW_MS = 60 * 60 * 1000;

const createIncidentSchema = z.object({
  title:            z.string().min(3).max(200),
  description:      z.string().min(10),
  type:             z.enum(["INCIDENT", "ACCIDENT", "NEAR_MISS"]),
  severity:         z.enum(["NEAR_MISS", "MINOR", "SIGNIFICANT", "SERIOUS", "CRITICAL", "FATAL"]),
  occurredAt:       z.string().datetime(),
  location:         z.string().optional(),
  siteId:           z.string().optional(),
  injuredPersons:   z.number().int().min(0).default(0),
  firstAidGiven:    z.boolean().default(false),
  workStopped:      z.boolean().default(false),
  witnesses:        z.string().optional(),
  immediateActions: z.string().optional(),
});

export async function GET(_req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });

  const incidents = await db.incident.findMany({
    where: { organizationId: orgId },
    include: {
      site: { select: { name: true } },
      reporter: { select: { name: true } },
      actionPlans: { select: { id: true, status: true } },
    },
    orderBy: { occurredAt: "desc" },
  });

  return NextResponse.json(incidents);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "incidents", "create");
  if (forbidden) return forbidden;

  // Chaque incident grave déclenche un e-mail à tous les ORG_ADMIN de
  // l'organisation (lib/critical-incident-alert.ts) : sans limite, cette
  // route permettait d'en créer en rafale pour les bombarder de courriels
  // (trouvaille Vercel du 2026-12-27).
  const rl = await checkRateLimit(`incident-create:${orgId}`, INCIDENT_CREATE_RATE_LIMIT, INCIDENT_CREATE_RATE_WINDOW_MS);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Trop de déclarations d'incident récentes. Réessayez plus tard." }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  const parsed = createIncidentSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  const incident = await db.incident.create({
    data: {
      ...parsed.data,
      organizationId: orgId,
      reporterId: session.user.id,
      occurredAt: new Date(parsed.data.occurredAt),
      status: "DECLARED",
    },
  });

  await db.auditLog.create({
    data: {
      organizationId: orgId,
      userId: session.user.id,
      action: "DECLARE_INCIDENT",
      resource: "incident",
      resourceId: incident.id,
    },
  });

  await notifyCriticalIncident(incident);

  return NextResponse.json(incident, { status: 201 });
}
