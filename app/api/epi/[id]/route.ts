import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";

// Allowlist stricte des champs modifiables : `omitProtectedFields` (simple
// liste de clés à retirer) laissait passer un nom de relation Prisma
// (`organization`, `site`) tel quel dans `data`, que Prisma interprète comme
// une écriture imbriquée sur la ressource liée plutôt qu'un champ du modèle
// courant — un appelant ayant seulement la permission "epi:update" pouvait
// ainsi, via `{ "organization": { "update": { "users": { "updateMany": ... } } } }`,
// modifier n'importe quel champ de son organisation voire promouvoir un
// compte en SUPER_ADMIN. `.strict()` rejette toute clé hors de cette liste
// plutôt que de la ignorer silencieusement.
const PatchEPISchema = z
  .object({
    name: z.string().min(2).max(200).optional(),
    category: z.string().min(1).optional(),
    reference: z.string().nullable().optional(),
    standard: z.string().nullable().optional(),
    quantity: z.number().int().min(0).optional(),
    siteId: z.string().nullable().optional(),
    assignedTo: z.string().nullable().optional(),
    assignedDate: z.string().datetime().nullable().optional(),
    expiryDate: z.string().datetime().nullable().optional(),
    nextControlDate: z.string().datetime().nullable().optional(),
    notes: z.string().nullable().optional(),
  })
  .strict();

const PatchVerificationSchema = z
  .object({
    name: z.string().min(2).max(200).optional(),
    equipment: z.string().min(1).optional(),
    frequency: z.string().min(1).optional(),
    siteId: z.string().nullable().optional(),
    status: z.enum(["DRAFT", "TODO", "IN_PROGRESS", "DONE", "OVERDUE", "CANCELED"]).optional(),
    verifiedBy: z.string().nullable().optional(),
    result: z.string().nullable().optional(),
    lastVerifiedAt: z.string().datetime().nullable().optional(),
    nextVerificationAt: z.string().datetime().nullable().optional(),
    notes: z.string().nullable().optional(),
  })
  .strict();

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation introuvable" }, { status: 403 });

  const epi = await db.ePIItem.findFirst({ where: { id: id, organizationId: orgId } });
  if (epi) return NextResponse.json({ ...epi, resourceType: "epi" });

  const verification = await db.periodicVerification.findFirst({
    where: { id: id, organizationId: orgId },
  });
  if (verification) return NextResponse.json({ ...verification, resourceType: "verification" });

  return NextResponse.json({ error: "Ressource introuvable" }, { status: 404 });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation introuvable" }, { status: 403 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "epi", "update");
  if (forbidden) return forbidden;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Corps invalide" }, { status: 400 });
  }

  const { resourceType, ...rawFields } = body;

  if (resourceType === "epi") {
    const parsed = PatchEPISchema.safeParse(rawFields);
    if (!parsed.success) {
      return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });
    }
    const existing = await db.ePIItem.findFirst({ where: { id: id, organizationId: orgId } });
    if (!existing) return NextResponse.json({ error: "EPI introuvable" }, { status: 404 });
    const updated = await db.ePIItem.update({ where: { id: id }, data: parsed.data });
    return NextResponse.json({ ...updated, resourceType: "epi" });
  }

  if (resourceType === "verification") {
    const parsed = PatchVerificationSchema.safeParse(rawFields);
    if (!parsed.success) {
      return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });
    }
    const existing = await db.periodicVerification.findFirst({ where: { id: id, organizationId: orgId } });
    if (!existing) return NextResponse.json({ error: "Vérification introuvable" }, { status: 404 });
    const updated = await db.periodicVerification.update({ where: { id: id }, data: parsed.data });
    return NextResponse.json({ ...updated, resourceType: "verification" });
  }

  return NextResponse.json({ error: "resourceType requis (epi ou verification)" }, { status: 400 });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation introuvable" }, { status: 403 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "epi", "delete");
  if (forbidden) return forbidden;

  const epi = await db.ePIItem.findFirst({ where: { id: id, organizationId: orgId } });
  if (epi) {
    await db.ePIItem.delete({ where: { id: id } });
    return NextResponse.json({ success: true });
  }

  const verification = await db.periodicVerification.findFirst({
    where: { id: id, organizationId: orgId },
  });
  if (verification) {
    await db.periodicVerification.delete({ where: { id: id } });
    return NextResponse.json({ success: true });
  }

  return NextResponse.json({ error: "Ressource introuvable" }, { status: 404 });
}
