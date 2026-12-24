import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";

const CreateSkillSchema = z.object({
  name: z.string().min(2).max(200),
  category: z.string().optional(),
  description: z.string().optional(),
  requiresValidator: z.boolean().default(false),
  validityMonths: z.number().int().min(1).max(600).optional(),
});

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json([]);

  const skills = await db.skill.findMany({
    where: { organizationId: orgId },
    orderBy: { name: "asc" },
  });

  return NextResponse.json(skills);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation requise" }, { status: 400 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "skills", "create");
  if (forbidden) return forbidden;

  const body = await req.json().catch(() => null);
  const parsed = CreateSkillSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  const skill = await db.skill.create({
    data: { ...parsed.data, organizationId: orgId },
  });

  return NextResponse.json(skill, { status: 201 });
}
