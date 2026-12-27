import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const { id: courseId } = await params;
  const userId = session.user.id!;
  const orgId = (session.user as { organizationId?: string }).organizationId;

  // Sans ce filtre, n'importe quel compte authentifié pouvait s'inscrire à
  // la formation CONFIDENTIELLE d'une autre organisation en connaissant son
  // identifiant (aucun contrôle d'organisation ni de catalogue public).
  // Même convention que GET /api/training/[id] — y compris son garde-fou
  // contre `organizationId: undefined` (compte sans organisation), qui
  // réduirait sinon la branche OR à `{}` et la rendrait toujours vraie.
  const course = await db.trainingCourse.findFirst({
    where: orgId ? { id: courseId, OR: [{ organizationId: orgId }, { isPublic: true }] } : { id: courseId, isPublic: true },
  });
  if (!course) return NextResponse.json({ error: "Formation introuvable" }, { status: 404 });

  const existing = await db.trainingEnrollment.findUnique({
    where: { userId_courseId: { userId, courseId } },
  });

  if (existing) return NextResponse.json({ error: "Déjà inscrit" }, { status: 409 });

  const enrollment = await db.trainingEnrollment.create({
    data: { userId, courseId, progress: 0 },
  });

  return NextResponse.json(enrollment, { status: 201 });
}
