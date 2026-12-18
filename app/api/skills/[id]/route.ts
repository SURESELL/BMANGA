import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";

const UpdateSkillSchema = z.object({
  name: z.string().min(2).max(200).optional(),
  category: z.string().optional(),
  description: z.string().optional(),
  requiresValidator: z.boolean().optional(),
  validityMonths: z.number().int().min(1).max(600).optional(),
});

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  const { id } = await params;

  const skill = await db.skill.findFirst({ where: { id, organizationId: orgId ?? undefined } });
  if (!skill) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  return NextResponse.json(skill);
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  const { id } = await params;

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "skills", "update");
  if (forbidden) return forbidden;

  const existing = await db.skill.findFirst({ where: { id, organizationId: orgId ?? undefined } });
  if (!existing) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  const body = await req.json().catch(() => null);
  const parsed = UpdateSkillSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const updated = await db.skill.update({ where: { id }, data: parsed.data });
  return NextResponse.json(updated);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  const { id } = await params;

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "skills", "delete");
  if (forbidden) return forbidden;

  const existing = await db.skill.findFirst({ where: { id, organizationId: orgId ?? undefined } });
  if (!existing) return NextResponse.json({ error: "Introuvable" }, { status: 404 });

  await db.skill.delete({ where: { id } });
  return NextResponse.json({ success: true });
}
