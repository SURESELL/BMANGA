import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";

const CreateProgramSchema = z.object({
  title: z.string().min(2).max(200),
  year: z.number().int().min(2000).max(2100),
  scope: z.string().optional(),
  riskCriteria: z.string().optional(),
});

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json([]);

  const { searchParams } = new URL(req.url);
  const year = searchParams.get("year");

  const programs = await db.auditProgram.findMany({
    where: {
      organizationId: orgId,
      ...(year ? { year: parseInt(year, 10) } : {}),
    },
    include: { _count: { select: { audits: true } } },
    orderBy: [{ year: "desc" }, { createdAt: "desc" }],
  });

  return NextResponse.json(programs);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation requise" }, { status: 400 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "audit_programs", "create");
  if (forbidden) return forbidden;

  const body = await req.json().catch(() => null);
  const parsed = CreateProgramSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  const program = await db.auditProgram.create({
    data: { ...parsed.data, organizationId: orgId },
  });

  await db.auditLog.create({
    data: {
      userId: session.user.id!,
      action: "CREATE_AUDIT_PROGRAM",
      resource: "AuditProgram",
      resourceId: program.id,
      organizationId: orgId,
    },
  });

  return NextResponse.json(program, { status: 201 });
}
