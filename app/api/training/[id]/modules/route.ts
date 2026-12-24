import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { z } from "zod";
import { requirePermission } from "@/lib/rbac";
import type { UserRole } from "@/types";

const CreateModuleSchema = z.object({
  title: z.string().min(2).max(200),
  description: z.string().optional(),
  order: z.number().int().min(0).default(0),
  duration: z.number().int().min(1).optional(),
  content: z.string().optional(),
  videoUrl: z.string().url().optional(),
  pdfUrl: z.string().url().optional(),
});

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  // Prisma ignore un filtre `undefined` : sans ce garde-fou, un compte sans
  // organisation (consultant, super admin) atteindrait toutes les organisations.
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const course = await db.trainingCourse.findFirst({ where: { id, organizationId: orgId } });
  if (!course) return NextResponse.json({ error: "Formation introuvable" }, { status: 404 });

  const modules = await db.trainingModule.findMany({
    where: { courseId: id },
    orderBy: { order: "asc" },
  });

  return NextResponse.json(modules);
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });
  const { id } = await params;

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "training", "update");
  if (forbidden) return forbidden;

  const course = await db.trainingCourse.findFirst({ where: { id, organizationId: orgId } });
  if (!course) return NextResponse.json({ error: "Formation introuvable" }, { status: 404 });

  const body = await req.json().catch(() => null);
  const parsed = CreateModuleSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides", details: parsed.error.flatten() }, { status: 400 });

  // Auto-assign order if not provided
  if (!parsed.data.order) {
    const lastModule = await db.trainingModule.findFirst({
      where: { courseId: id },
      orderBy: { order: "desc" },
      select: { order: true },
    });
    parsed.data.order = (lastModule?.order ?? 0) + 1;
  }

  const trainingModule = await db.trainingModule.create({
    data: { ...parsed.data, courseId: id },
  });

  return NextResponse.json(trainingModule, { status: 201 });
}
