import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

const RECENT_NOTIFICATIONS_LIMIT = 20;

/**
 * Notifications de l'utilisateur connecté — jamais celles d'un autre
 * (scope strictement sur `session.user.id`, jamais un paramètre fourni par
 * le client). Le nombre total de non-lues est renvoyé séparément du top 20
 * affiché, pour que le badge reste correct même au-delà de la liste visible.
 */
export async function GET() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  const userId = session.user.id!;

  const [notifications, unreadCount] = await Promise.all([
    db.notification.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: RECENT_NOTIFICATIONS_LIMIT,
    }),
    db.notification.count({ where: { userId, readAt: null } }),
  ]);

  return NextResponse.json({ notifications, unreadCount });
}
