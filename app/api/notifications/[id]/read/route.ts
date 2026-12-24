import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

/**
 * Marque une notification comme lue — scope strict sur `userId` dans le
 * `updateMany` lui-même (pas un `findUnique` suivi d'un `update` séparé) :
 * aucune fenêtre où l'existence d'une notification d'un autre utilisateur
 * pourrait être révélée ou modifiée par son seul id.
 */
export async function PATCH(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  const userId = session.user.id!;
  const { id } = await params;

  const result = await db.notification.updateMany({
    where: { id, userId, readAt: null },
    data: { readAt: new Date() },
  });

  if (result.count === 0) {
    return NextResponse.json({ error: "Notification introuvable." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
