import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";

const UpdateSchema = z.object({
  title: z.string().min(2).max(200).optional(),
  description: z.string().optional(),
  status: z.enum(["DRAFT", "PENDING_REVIEW", "APPROVED", "ARCHIVED", "OBSOLETE"]).optional(),
  version: z.number().int().min(1).optional(),
  category: z.string().optional(),
  expiresAt: z.string().datetime().optional(),
  tags: z.array(z.string()).optional(),
});

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  // Prisma ignore un filtre `undefined` : sans ce garde-fou, un compte sans
  // organisation (consultant, super admin) atteindrait toutes les organisations.
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const doc = await db.document.findFirst({
    where: { id, organizationId: orgId },
    include: {
      organization: { select: { id: true } },
    },
  });

  if (!doc) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  // Fetch creator separately since Document uses createdBy (string ID)
  let creator = null;
  if (doc.createdBy) {
    creator = await db.user.findUnique({
      where: { id: doc.createdBy },
      select: { name: true, email: true },
    });
  }

  return NextResponse.json({ ...doc, creator });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const doc = await db.document.findFirst({ where: { id, organizationId: orgId } });
  if (!doc) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  const body = await req.json().catch(() => null);
  const parsed = UpdateSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  // Verrouillage d'une version approuvée (PRE-F11 du cahier des charges
  // PREUVIA 360 : "pas de verrouillage réel d'une version approuvée").
  // Une fois APPROVED, seule une transition de statut vers ARCHIVED/OBSOLETE
  // est acceptée ; toute évolution de contenu doit passer par
  // POST /api/documents/[id]/revise, qui crée une nouvelle version DRAFT.
  if (doc.status === "APPROVED") {
    const { status, ...contentChanges } = parsed.data;
    const triesToChangeContent = Object.keys(contentChanges).length > 0;
    const allowedStatusTransition = status === "ARCHIVED" || status === "OBSOLETE";
    const triesToChangeStatus = status !== undefined && !allowedStatusTransition;
    if (triesToChangeContent || triesToChangeStatus) {
      return NextResponse.json(
        {
          error:
            "Ce document est approuvé et donc verrouillé. Créez une nouvelle version via /api/documents/" +
            id +
            "/revise pour le faire évoluer, ou archivez-le.",
        },
        { status: 409 }
      );
    }
  }

  const shouldApprove = parsed.data.status === "APPROVED" && doc.status !== "APPROVED";
  const forbidden = requirePermission(
    (session.user as { role?: UserRole }).role,
    "documents",
    shouldApprove ? "validate" : "update"
  );
  if (forbidden) return forbidden;

  const { expiresAt, ...rest } = parsed.data;
  const userId = (session.user as { id?: string })?.id;

  const updated = await db.document.update({
    where: { id },
    data: {
      ...rest,
      ...(expiresAt ? { expiresAt: new Date(expiresAt) } : {}),
      ...(shouldApprove ? { approvedAt: new Date(), approvedBy: userId } : {}),
    },
  });

  return NextResponse.json(updated);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "documents", "delete");
  if (forbidden) return forbidden;

  const doc = await db.document.findFirst({ where: { id, organizationId: orgId } });
  if (!doc) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  await db.document.update({ where: { id }, data: { status: "ARCHIVED" } });
  return NextResponse.json({ ok: true });
}
