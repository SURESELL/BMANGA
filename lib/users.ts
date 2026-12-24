import { db } from "@/lib/db";
import { revokeActivationToken } from "@/lib/activation";

export type DeleteOrgUserResult = { ok: true } | { ok: false; error: string; status: number };

/**
 * Retrait d'un utilisateur par un administrateur de l'organisation. Anonymise
 * les données personnelles et libère l'adresse e-mail (même principe que
 * `app/api/rgpd/delete/route.ts`, droit à l'effacement) pour qu'une nouvelle
 * invitation puisse être envoyée plus tard à la même adresse sans conflit —
 * demande explicite de Bertrand. Les contributions historiques de
 * l'utilisateur (incidents déclarés, audits menés...) restent rattachées à
 * cette ligne pour préserver la traçabilité, seule la ligne reste "vide".
 */
export async function deleteOrganizationUser(
  actingUserId: string,
  targetUserId: string,
  orgId: string
): Promise<DeleteOrgUserResult> {
  if (targetUserId === actingUserId) {
    return {
      ok: false,
      status: 400,
      error: "Vous ne pouvez pas supprimer votre propre compte depuis cet écran. Utilisez vos paramètres de compte.",
    };
  }

  const target = await db.user.findFirst({ where: { id: targetUserId, organizationId: orgId, deletedAt: null } });
  if (!target) return { ok: false, status: 404, error: "Utilisateur introuvable." };

  if (target.role === "ORG_ADMIN") {
    const adminCount = await db.user.count({
      where: { organizationId: orgId, role: "ORG_ADMIN", isActive: true, deletedAt: null },
    });
    if (adminCount <= 1) {
      return {
        ok: false,
        status: 400,
        error: "Impossible de supprimer le dernier administrateur de l'organisation. Désignez d'abord un autre administrateur.",
      };
    }
  }

  const originalEmail = target.email;

  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: targetUserId },
      data: {
        name: "[Supprimé]",
        email: `deleted-${targetUserId}@preuvia-duerp.invalid`,
        avatarUrl: null,
        isActive: false,
        deletedAt: new Date(),
      },
    });

    // Nettoyage des lignes Session : sous la stratégie JWT (session.strategy,
    // voir lib/auth.config.ts), NextAuth ne consulte jamais cette table pour
    // valider une session, donc ceci ne révoque rien par soi-même. La
    // révocation réelle vient de isActive/deletedAt mis à jour ci-dessus,
    // revérifiés périodiquement dans le callback jwt de lib/auth.ts.
    await tx.session.deleteMany({ where: { userId: targetUserId } });

    await tx.auditLog.create({
      data: {
        userId: actingUserId,
        action: "ADMIN_DELETE_USER",
        resource: "User",
        resourceId: targetUserId,
        organizationId: orgId,
        details: { deletedUserEmail: originalEmail, deletedUserRole: target.role },
      },
    });
  });

  await revokeActivationToken(targetUserId);

  return { ok: true };
}
