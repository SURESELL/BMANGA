import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";

const CreateJobRequirementSchema = z.object({
  jobTitle: z.string().min(2).max(200),
  skillId: z.string().min(1),
  mandatory: z.boolean().default(true),
});

export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json([]);

  const jobRequirements = await db.jobRequirement.findMany({
    where: { organizationId: orgId },
    include: { skill: { select: { name: true, requiresValidator: true, validityMonths: true } } },
    orderBy: { jobTitle: "asc" },
  });

  return NextResponse.json(jobRequirements);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Organisation requise" }, { status: 400 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "skills", "create");
  if (forbidden) return forbidden;

  const body = await req.json().catch(() => null);
  const parsed = CreateJobRequirementSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  const skill = await db.skill.findFirst({ where: { id: parsed.data.skillId, organizationId: orgId } });
  if (!skill) return NextResponse.json({ error: "Compétence introuvable" }, { status: 404 });

  const existing = await db.jobRequirement.findFirst({
    where: { organizationId: orgId, jobTitle: parsed.data.jobTitle, skillId: parsed.data.skillId },
  });
  if (existing) return NextResponse.json({ error: "Cette exigence existe déjà pour ce poste." }, { status: 409 });

  const jobRequirement = await db.jobRequirement.create({
    data: { ...parsed.data, organizationId: orgId },
  });

  return NextResponse.json(jobRequirement, { status: 201 });
}
