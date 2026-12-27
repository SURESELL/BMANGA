import { db } from "@/lib/db";

/**
 * Le provider Credentials vérifie déjà `isActive`/`deletedAt` dans
 * `authorize()` (lib/auth.ts), mais le provider Google (adapter Prisma) ne
 * passe jamais par `authorize()` — sans ce garde-fou appelé depuis le
 * callback `signIn`, un compte désactivé/supprimé mais toujours lié à un
 * compte Google pourrait se reconnecter à volonté et obtenir une session
 * valide. Extrait de lib/auth.ts (qui importe next-auth, incompatible avec
 * Vitest en dehors du runtime Next) pour rester testable en isolation.
 */
export async function isUserAllowedToSignIn(userId: string): Promise<boolean> {
  const dbUser = await db.user.findUnique({
    where: { id: userId },
    select: { isActive: true, deletedAt: true },
  });
  return Boolean(dbUser && dbUser.isActive && !dbUser.deletedAt);
}
