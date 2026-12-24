import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";
import { dataParcoursDisabledResponse, isDataParcoursEnabled } from "@/lib/data-knowledge";

const DecideQuarantineSchema = z.object({
  quarantineStatus: z.enum(["CLEARED", "REJECTED"]),
});

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isDataParcoursEnabled()) return dataParcoursDisabledResponse();

  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation requise" }, { status: 400 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "data", "view");
  if (forbidden) return forbidden;

  const { id } = await params;

  // Isolation A/B (DATA-04) : le filtre organizationId est la seule
  // frontière — une organisation ne voit jamais la source, les extraits ni
  // les métadonnées d'une autre, même en connaissant l'identifiant exact.
  const source = await db.dataSource.findFirst({
    where: { id, organizationId: orgId },
    include: {
      extracts: {
        include: { propositions: { orderBy: { createdAt: "desc" } } },
        orderBy: { createdAt: "desc" },
      },
    },
  });
  if (!source) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  return NextResponse.json(source);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isDataParcoursEnabled()) return dataParcoursDisabledResponse();

  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation requise" }, { status: 400 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "data", "delete");
  if (forbidden) return forbidden;

  const { id } = await params;

  const existing = await db.dataSource.findFirst({ where: { id, organizationId: orgId } });
  if (!existing) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  const now = new Date();

  // DATA-03 : suppression = invalidation tracée en cascade (jamais un
  // retrait physique) — la source et chacun de ses extraits restent
  // consultables comme preuve, mais ne peuvent plus nourrir de nouvelle
  // proposition (lib/data-knowledge.ts : canCreatePropositionFromExtract).
  await db.$transaction([
    db.dataSource.update({ where: { id }, data: { deletedAt: now } }),
    db.dataExtract.updateMany({
      where: { sourceId: id, invalidatedAt: null },
      data: { invalidatedAt: now },
    }),
    db.auditLog.create({
      data: {
        userId: session.user.id!,
        action: "INVALIDATE_DATA_SOURCE",
        resource: "DataSource",
        resourceId: id,
        organizationId: orgId,
      },
    }),
  ]);

  return NextResponse.json({ ok: true });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isDataParcoursEnabled()) return dataParcoursDisabledResponse();

  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation requise" }, { status: 400 });

  // Lever ou rejeter la quarantaine d'une source est une décision de
  // confiance sur sa provenance : même niveau que valider une proposition.
  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "data", "validate");
  if (forbidden) return forbidden;

  const { id } = await params;
  const source = await db.dataSource.findFirst({ where: { id, organizationId: orgId } });
  if (!source) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  if (source.quarantineStatus !== "PENDING") {
    return NextResponse.json({ error: "Cette source a déjà été tranchée : décision définitive." }, { status: 409 });
  }

  const body = await req.json().catch(() => null);
  const parsed = DecideQuarantineSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  const updated = await db.dataSource.update({ where: { id }, data: { quarantineStatus: parsed.data.quarantineStatus } });

  await db.auditLog.create({
    data: {
      userId: session.user.id!,
      action: parsed.data.quarantineStatus === "CLEARED" ? "CLEAR_DATA_SOURCE_QUARANTINE" : "REJECT_DATA_SOURCE_QUARANTINE",
      resource: "DataSource",
      resourceId: id,
      organizationId: orgId,
    },
  });

  return NextResponse.json(updated);
}
