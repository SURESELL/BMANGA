import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";

const UpdateProgramSchema = z.object({
  title: z.string().min(2).max(200).optional(),
  scope: z.string().optional(),
  riskCriteria: z.string().optional(),
  status: z.enum(["DRAFT", "APPROVED", "ACTIVE", "CLOSED"]).optional(),
});

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  // Prisma ignore un filtre `undefined` : sans ce garde-fou, un compte sans
  // organisation (consultant, super admin) atteindrait toutes les organisations.
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const program = await db.auditProgram.findFirst({
    where: { id, organizationId: orgId },
    include: { audits: { orderBy: { scheduledAt: "asc" } } },
  });

  if (!program) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  return NextResponse.json(program);
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "audit_programs", "update");
  if (forbidden) return forbidden;

  const program = await db.auditProgram.findFirst({ where: { id, organizationId: orgId } });
  if (!program) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  const body = await req.json().catch(() => null);
  const parsed = UpdateProgramSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  const shouldApprove = parsed.data.status === "APPROVED" && program.status !== "APPROVED";
  const userId = (session.user as { id?: string })?.id;

  const updated = await db.auditProgram.update({
    where: { id },
    data: {
      ...parsed.data,
      ...(shouldApprove ? { approvedAt: new Date(), approvedBy: userId } : {}),
    },
  });

  return NextResponse.json(updated);
}
