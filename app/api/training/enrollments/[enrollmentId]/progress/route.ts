import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getProgressSnapshot } from "@/lib/academy/progression";

/**
 * Instantané de progression à 3 niveaux (chapitre → module → formation,
 * ces deux derniers dérivés à la lecture — voir lib/academy/progression.ts)
 * pour alimenter les barres de la page de formation et le tableau de bord
 * "Reprendre exactement ici".
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ enrollmentId: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const { enrollmentId } = await params;
  const userId = session.user.id!;

  const enrollment = await db.trainingEnrollment.findUnique({ where: { id: enrollmentId } });
  if (!enrollment || enrollment.userId !== userId) {
    return NextResponse.json({ error: "Inscription introuvable" }, { status: 404 });
  }

  const snapshot = await getProgressSnapshot(enrollmentId);
  return NextResponse.json(snapshot);
}
