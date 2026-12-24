import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";

const CreateObservationSchema = z.object({
  description: z.string().min(5).max(2000),
  category: z.enum(["UNSAFE_CONDITION", "UNSAFE_BEHAVIOR", "NEAR_MISS", "SUGGESTION", "OTHER"]).optional(),
  siteId: z.string().optional(),
  location: z.string().max(300).optional(),
  anonymous: z.boolean().optional(),
});

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json([]);

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "safety_observations", "view");
  if (forbidden) return forbidden;

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status");

  const observations = await db.safetyObservation.findMany({
    where: {
      organizationId: orgId,
      ...(status ? { status: status as "OPEN" | "REVIEWED" | "ESCALATED" | "CLOSED" } : {}),
    },
    include: {
      reportedBy: { select: { id: true, name: true, email: true } },
      reviewedBy: { select: { id: true, name: true, email: true } },
    },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
  });

  // Une remontée anonyme ne doit révéler son auteur à personne, y compris
  // au responsable qui la traite : l'inclusion Prisma ci-dessus ne sert
  // qu'aux remontées nominatives, mais on l'efface explicitement par
  // sécurité si jamais `reportedById` avait tout de même été renseigné.
  const sanitized = observations.map((o) => (o.anonymous ? { ...o, reportedBy: null, reportedById: null } : o));

  return NextResponse.json(sanitized);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation requise" }, { status: 400 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "safety_observations", "create");
  if (forbidden) return forbidden;

  const body = await req.json().catch(() => null);
  const parsed = CreateObservationSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  const { anonymous, ...rest } = parsed.data;
  const userId = (session.user as { id?: string }).id;

  const observation = await db.safetyObservation.create({
    data: {
      ...rest,
      organizationId: orgId,
      anonymous: anonymous ?? false,
      // Une remontée anonyme ne garde aucune trace de son auteur, même en
      // base : l'anonymat n'a de sens que s'il est irréversible.
      reportedById: anonymous ? null : userId,
    },
  });

  return NextResponse.json(observation, { status: 201 });
}
