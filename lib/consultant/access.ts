import { db } from "@/lib/db";
import type { Module } from "@/lib/rbac";

type MandateLike = {
  status: string;
  validUntil: Date | null;
};

/**
 * Un mandat ACTIVE dont la date de fin (validUntil) est dépassée est traité
 * comme révoqué dans tous les contrôles d'accès, sans jamais supprimer les
 * données historiques du client (PREUVIA_360_PROMPT_CLAUDE_CODE.md §2 :
 * "mandats bornés par dates"). Point de contrôle unique — toute vérification
 * d'accès consultant doit passer par cette fonction plutôt que relire
 * `status === "ACTIVE"` directement.
 */
export function isConsultantAccessActive(access: MandateLike): boolean {
  if (access.status !== "ACTIVE") return false;
  if (access.validUntil && access.validUntil.getTime() < Date.now()) return false;
  return true;
}

/**
 * Un mandat sans périmètre déclaré (tableau vide) autorise tous les modules.
 * Sinon, seuls les modules listés sont autorisés.
 */
export function hasModuleAccess(access: { allowedModules: string[] }, module: Module): boolean {
  return access.allowedModules.length === 0 || access.allowedModules.includes(module);
}

/**
 * Un mandat sans sites déclarés (tableau vide) autorise tous les sites du
 * client. Sinon, seuls les sites listés sont autorisés.
 */
export function hasSiteAccess(access: { allowedSiteIds: string[] }, siteId: string): boolean {
  return access.allowedSiteIds.length === 0 || access.allowedSiteIds.includes(siteId);
}

/**
 * Retourne l'espace consultant (cabinet) de l'utilisateur, ou null s'il n'en
 * a pas. Ne fait jamais confiance à un consultancyWorkspaceId fourni par le
 * client HTTP — toujours dérivé de la session/DB.
 */
export async function getUserConsultancyWorkspaceId(userId: string): Promise<string | null> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { consultancyWorkspaceId: true },
  });
  return user?.consultancyWorkspaceId ?? null;
}

/**
 * Vérifie qu'un cabinet a un accès ACTIF et non expiré à une organisation
 * cliente donnée. C'est le seul point de contrôle qui doit gater tout accès
 * consultant à des données d'un client — jamais un simple organizationId
 * passé en paramètre.
 */
export async function hasActiveClientAccess(
  consultancyWorkspaceId: string,
  organizationId: string
): Promise<boolean> {
  const access = await db.consultantClientAccess.findUnique({
    where: {
      consultancyWorkspaceId_organizationId: {
        consultancyWorkspaceId,
        organizationId,
      },
    },
  });
  return !!access && isConsultantAccessActive(access);
}

/**
 * Récupère le mandat (accès) d'un cabinet à une organisation cliente, pour
 * vérification de périmètre (module/site) au-delà de la simple validité.
 * Retourne null si l'accès n'existe pas ou n'est pas actif.
 */
export async function getActiveClientAccess(
  consultancyWorkspaceId: string,
  organizationId: string
) {
  const access = await db.consultantClientAccess.findUnique({
    where: {
      consultancyWorkspaceId_organizationId: {
        consultancyWorkspaceId,
        organizationId,
      },
    },
  });
  if (!access || !isConsultantAccessActive(access)) return null;
  return access;
}

/** Liste les organisations clientes actuellement accessibles (actives, non expirées) à un cabinet. */
export async function listAccessibleOrganizationIds(consultancyWorkspaceId: string): Promise<string[]> {
  const rows = await db.consultantClientAccess.findMany({
    where: {
      consultancyWorkspaceId,
      status: "ACTIVE",
      OR: [{ validUntil: null }, { validUntil: { gt: new Date() } }],
    },
    select: { organizationId: true },
  });
  return rows.map((r) => r.organizationId);
}
