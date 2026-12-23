import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string }).organizationId;
  // Prisma ignore un filtre `undefined` : sans ce garde-fou, un compte sans
  // organisation (consultant, super admin) atteindrait toutes les organisations.
  if (!orgId) return NextResponse.json({ error: "Aucune organisation" }, { status: 400 });

  const { id } = await params;

  // `select` et `include` ne peuvent pas être combinés sur la même relation
  // (questions) — Prisma rejette la requête avec une erreur de validation,
  // qui n'était jamais levée avant (aucun test d'intégration n'appelait
  // cette route sur un quiz contenant une vraie question en base, seulement
  // via un client Prisma simulé) : un quiz non vide aurait fait échouer cette
  // route en production avec une 500.
  const quiz = await db.quiz.findUnique({
    where: { id },
    include: {
      questions: {
        orderBy: { order: "asc" },
        select: {
          id: true, text: true, type: true, points: true, order: true,
          answers: { orderBy: { order: "asc" }, select: { id: true, text: true, order: true } },
        },
      },
      module: { select: { title: true, course: { select: { id: true, title: true, organizationId: true, isPublic: true } } } },
    },
  });

  // Un quiz n'a pas d'organizationId direct (porté par module -> course) :
  // sans ce contrôle, n'importe quelle organisation pouvait lire le quiz
  // (questions et libellés de réponses) d'une autre, par simple connaissance
  // de l'identifiant. Même convention que GET /api/training/[id] (catalogue
  // public via isPublic, sinon organisation propriétaire).
  if (!quiz || (quiz.module.course.organizationId !== orgId && !quiz.module.course.isPublic)) {
    return NextResponse.json({ error: "Quiz introuvable" }, { status: 404 });
  }

  return NextResponse.json(quiz);
}
