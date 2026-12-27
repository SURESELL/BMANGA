import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";

// Allowlist stricte (voir app/api/epi/[id]/route.ts pour le détail de la
// faille corrigée ici) : `omitProtectedFields` laissait passer un nom de
// relation Prisma (`organization`, `plan`) tel quel dans `data`, interprété
// par Prisma comme une écriture imbriquée sur la ressource liée plutôt
// qu'un champ du modèle courant.
const PatchPlanSchema = z
  .object({
    name: z.string().min(2).max(200).optional(),
    productType: z.string().nullable().optional(),
    scope: z.string().nullable().optional(),
    version: z.number().int().positive().optional(),
  })
  .strict();

const PatchCCPSchema = z
  .object({
    step: z.string().min(1).optional(),
    hazard: z.string().min(1).optional(),
    hazardType: z.enum(["BIOLOGICAL", "CHEMICAL", "PHYSICAL", "ALLERGEN"]).optional(),
    criticalLimit: z.string().min(1).optional(),
    monitoring: z.string().min(1).optional(),
    correctiveAction: z.string().nullable().optional(),
    verification: z.string().nullable().optional(),
    records: z.string().nullable().optional(),
  })
  .strict();

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation introuvable" }, { status: 403 });

  const plan = await db.hACCPPlan.findFirst({
    where: { id: id, organizationId: orgId },
    include: { ccps: true, prpos: true },
  });
  if (plan) return NextResponse.json({ ...plan, resourceType: "plan" });

  const ccp = await db.cCP.findFirst({
    where: { id: id },
    include: { plan: { select: { organizationId: true, name: true } } },
  });
  if (ccp && ccp.plan.organizationId === orgId) {
    const { plan: _plan, ...rest } = ccp;
    return NextResponse.json({ ...rest, resourceType: "ccp" });
  }

  return NextResponse.json({ error: "Ressource introuvable" }, { status: 404 });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation introuvable" }, { status: 403 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "haccp", "update");
  if (forbidden) return forbidden;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }

  const { resourceType, ...rawFields } = body;

  if (resourceType === "plan") {
    const parsed = PatchPlanSchema.safeParse(rawFields);
    if (!parsed.success) {
      return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });
    }
    const existing = await db.hACCPPlan.findFirst({ where: { id: id, organizationId: orgId } });
    if (!existing) return NextResponse.json({ error: "Plan HACCP introuvable" }, { status: 404 });
    const updated = await db.hACCPPlan.update({ where: { id: id }, data: parsed.data });
    return NextResponse.json({ ...updated, resourceType: "plan" });
  }

  if (resourceType === "ccp") {
    const parsed = PatchCCPSchema.safeParse(rawFields);
    if (!parsed.success) {
      return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });
    }
    const existing = await db.cCP.findFirst({
      where: { id: id },
      include: { plan: { select: { organizationId: true } } },
    });
    if (!existing || existing.plan.organizationId !== orgId) {
      return NextResponse.json({ error: "CCP introuvable" }, { status: 404 });
    }
    const updated = await db.cCP.update({ where: { id: id }, data: parsed.data });
    return NextResponse.json({ ...updated, resourceType: "ccp" });
  }

  return NextResponse.json({ error: "resourceType requis (plan ou ccp)" }, { status: 400 });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation introuvable" }, { status: 403 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "haccp", "delete");
  if (forbidden) return forbidden;

  const plan = await db.hACCPPlan.findFirst({ where: { id: id, organizationId: orgId } });
  if (plan) {
    await db.hACCPPlan.delete({ where: { id: id } });
    return NextResponse.json({ success: true });
  }

  const ccp = await db.cCP.findFirst({
    where: { id: id },
    include: { plan: { select: { organizationId: true } } },
  });
  if (ccp && ccp.plan.organizationId === orgId) {
    await db.cCP.delete({ where: { id: id } });
    return NextResponse.json({ success: true });
  }

  return NextResponse.json({ error: "Ressource introuvable" }, { status: 404 });
}
