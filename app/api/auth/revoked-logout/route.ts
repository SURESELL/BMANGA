import { NextRequest, NextResponse } from "next/server";
import { signOut } from "@/lib/auth";

/**
 * Déconnexion déclenchée par le serveur, pas par un clic utilisateur.
 *
 * `middleware.ts` tourne en Edge Runtime (pas de Prisma, voir
 * lib/auth.config.ts) : il décode le jeton tel quel et ne peut jamais savoir
 * qu'un compte a été désactivé/supprimé entre-temps — seule l'instance Node
 * (lib/auth.ts, utilisée par les Server Components et les routes API) le
 * revérifie contre la base. Sans cette route, le layout du tableau de bord
 * qui détecte la révocation (`if (!session?.user) redirect(...)`) ne ferait
 * que rediriger vers /login — que le middleware, lui, renvoie aussitôt vers
 * /dashboard puisqu'il croit toujours le jeton valide : boucle de
 * redirection infinie. Cette route vide réellement le cookie de session
 * (signOut, contexte Route Handler — seul endroit où une Server Component
 * ne peut pas le faire elle-même) avant de rediriger, pour que la requête
 * suivante vers /login soit enfin vue comme non authentifiée par le
 * middleware aussi.
 */
export async function GET(req: NextRequest) {
  await signOut({ redirect: false });
  return NextResponse.redirect(new URL("/login", req.url));
}
