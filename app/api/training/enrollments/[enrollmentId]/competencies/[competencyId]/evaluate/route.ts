import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/rbac";
import { checkAndIssueCertificates } from "@/lib/academy/certificate-triggers";
import type { UserRole } from "@/types";

const bodySchema = z.object({
  status: z.enum(["NOT_OBSERVED", "TO_REDO", "ACQUIRED"]),
  evidenceRef: z.string().nullable().optional(),
  comment: z.string().nullable().optional(),
});

/**
 * Évaluation d'une compétence pédagogique (C1-C5) pour une inscription
 * donnée — PREUVIA_Claude_Code_5_0.md §4 : "aucune acquisition individuelle
 * à l'import", seul un visa humain daté fait passer une compétence à
 * ACQUIRED. Même principe que /api/worker-skills/[id]/validate : le
 * déclarant (l'apprenant) ne peut pas s'auto-évaluer, et chaque évaluation
 * est une nouvelle ligne immuable (jamais une réécriture de l'historique).
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ enrollmentId: string; competencyId: string }> }
) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  const evaluatorId = session.user.id;
  if (!orgId || !evaluatorId) return NextResponse.json({ error: "Organisation introuvable" }, { status: 403 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "skills", "validate");
  if (forbidden) return forbidden;

  const { enrollmentId, competencyId } = await params;

  const body = await req.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Données invalides" }, { status: 400 });

  const enrollment = await db.trainingEnrollment.findUnique({
    where: { id: enrollmentId },
    include: { course: { select: { organizationId: true } } },
  });
  if (!enrollment || enrollment.course.organizationId !== orgId) {
    return NextResponse.json({ error: "Inscription introuvable" }, { status: 404 });
  }

  if (enrollment.userId === evaluatorId) {
    return NextResponse.json({ error: "L'apprenant ne peut pas évaluer lui-même sa propre compétence." }, { status: 403 });
  }

  const competency = await db.academyCompetency.findFirst({ where: { id: competencyId, courseId: enrollment.courseId } });
  if (!competency) return NextResponse.json({ error: "Compétence introuvable pour cette formation" }, { status: 404 });

  const evaluation = await db.academyCompetencyEvaluation.create({
    data: {
      enrollmentId,
      competencyId,
      status: parsed.data.status,
      evidenceRef: parsed.data.evidenceRef ?? null,
      comment: parsed.data.comment ?? null,
      evaluatorId,
    },
  });

  await db.auditLog.create({
    data: {
      organizationId: orgId,
      userId: evaluatorId,
      action: "EVALUATE_ACADEMY_COMPETENCY",
      resource: "AcademyCompetencyEvaluation",
      resourceId: evaluation.id,
      details: { enrollmentId, competencyId, status: parsed.data.status },
    },
  });

  // Une compétence ACQUIRED peut compléter le "dossier des acquis" si c'était
  // la dernière restante de la formation.
  await checkAndIssueCertificates(enrollmentId);

  return NextResponse.json(evaluation, { status: 201 });
}

/** État courant (dernière évaluation) de chaque compétence de la formation pour cette inscription. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ enrollmentId: string; competencyId: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const { enrollmentId, competencyId } = await params;
  const userId = session.user.id!;
  const orgId = (session.user as { organizationId?: string })?.organizationId;

  const enrollment = await db.trainingEnrollment.findUnique({
    where: { id: enrollmentId },
    include: { course: { select: { organizationId: true } } },
  });
  if (!enrollment || (enrollment.userId !== userId && enrollment.course.organizationId !== orgId)) {
    return NextResponse.json({ error: "Inscription introuvable" }, { status: 404 });
  }

  const history = await db.academyCompetencyEvaluation.findMany({
    where: { enrollmentId, competencyId },
    orderBy: { evaluatedAt: "desc" },
  });

  return NextResponse.json({ current: history[0] ?? null, history });
}
