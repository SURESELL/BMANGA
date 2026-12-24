import { db } from "@/lib/db";

const RENEWAL_WINDOW_MS = 30 * 24 * 60 * 60 * 1000; // 30 jours

export interface ConsultantPortfolioEntry {
  id: string;
  name: string;
  siret: string | null;
  sector: string | null;
  accessGrantedAt: Date;
  validUntil: Date | null;
  allowedModules: string[];
  openIncidentCount: number;
  upcomingRenewalCount: number;
  pendingInvitationCount: number;
  incomplete: boolean;
  lastReviewAt: Date | null;
}

/**
 * Tableau cabinet (§2) : urgences, renouvellements, invitations en attente,
 * dossiers incomplets, dernière revue — pour chaque client actif du cabinet.
 * Utilisé à la fois par la page `/consultant` (rendu serveur initial) et par
 * `GET /api/consultant/clients` (rafraîchissement côté client) : une seule
 * implémentation, pour ne jamais les laisser diverger.
 *
 * Les six métriques sont calculées en une poignée de requêtes groupées pour
 * l'ensemble des clients, jamais une par client : pour un cabinet gérant
 * plusieurs dizaines de clients migrés depuis le papier, N clients × 6
 * requêtes individuelles aurait fini par saturer le pool de connexions
 * Postgres à mesure que le portefeuille grandit.
 */
export async function getConsultantPortfolio(workspaceId: string): Promise<ConsultantPortfolioEntry[]> {
  const now = new Date();
  const renewalCutoff = new Date(now.getTime() + RENEWAL_WINDOW_MS);

  const access = await db.consultantClientAccess.findMany({
    where: {
      consultancyWorkspaceId: workspaceId,
      status: "ACTIVE",
      OR: [{ validUntil: null }, { validUntil: { gt: now } }],
    },
    include: {
      organization: {
        select: { id: true, name: true, siret: true, sector: true },
      },
    },
    orderBy: { grantedAt: "desc" },
  });

  if (access.length === 0) return [];

  const organizationIds = access.map((a) => a.organization.id);

  // Certificate et ActivationToken ne portent pas organizationId directement
  // (seulement userId) : il faut d'abord résoudre quels utilisateurs
  // appartiennent à ces organisations avant de pouvoir les grouper.
  const [incidentGroups, verificationGroups, siteGroups, users, duerps] = await Promise.all([
    db.incident.groupBy({
      by: ["organizationId"],
      where: { organizationId: { in: organizationIds }, status: { in: ["DECLARED", "UNDER_INVESTIGATION"] } },
      _count: { _all: true },
    }),
    db.periodicVerification.groupBy({
      by: ["organizationId"],
      where: { organizationId: { in: organizationIds }, nextVerificationAt: { lte: renewalCutoff, gte: now } },
      _count: { _all: true },
    }),
    db.site.groupBy({
      by: ["organizationId"],
      where: { organizationId: { in: organizationIds }, deletedAt: null },
      _count: { _all: true },
    }),
    db.user.findMany({
      where: { organizationId: { in: organizationIds } },
      select: { id: true, organizationId: true },
    }),
    db.dUERP.findMany({
      where: { organizationId: { in: organizationIds } },
      select: { organizationId: true, year: true, version: true, validatedAt: true },
    }),
  ]);

  const userIds = users.map((u) => u.id);
  const [certificateGroups, tokenGroups] = await Promise.all([
    userIds.length === 0
      ? []
      : db.certificate.groupBy({
          by: ["userId"],
          where: { userId: { in: userIds }, expiresAt: { lte: renewalCutoff, gte: now } },
          _count: { _all: true },
        }),
    userIds.length === 0
      ? []
      : db.activationToken.groupBy({
          by: ["userId"],
          where: { userId: { in: userIds }, usedAt: null, revokedAt: null, expiresAt: { gt: now } },
          _count: { _all: true },
        }),
  ]);

  const userIdToOrgId = new Map(users.map((u) => [u.id, u.organizationId]));
  const incidentByOrg = new Map(incidentGroups.map((g) => [g.organizationId, g._count._all]));
  const verificationByOrg = new Map(verificationGroups.map((g) => [g.organizationId, g._count._all]));
  const siteByOrg = new Map(siteGroups.map((g) => [g.organizationId, g._count._all]));

  const certificateByOrg = new Map<string, number>();
  for (const group of certificateGroups) {
    const orgId = userIdToOrgId.get(group.userId);
    if (!orgId) continue;
    certificateByOrg.set(orgId, (certificateByOrg.get(orgId) ?? 0) + group._count._all);
  }

  const tokenByOrg = new Map<string, number>();
  for (const group of tokenGroups) {
    const orgId = userIdToOrgId.get(group.userId);
    if (!orgId) continue;
    tokenByOrg.set(orgId, (tokenByOrg.get(orgId) ?? 0) + group._count._all);
  }

  // Dernier DUERP par organisation — "dernier" au sens (année, version)
  // décroissantes, comme l'ancien `findFirst({ orderBy: [{year:"desc"},{version:"desc"}] })`.
  const latestDuerpByOrg = new Map<string, { year: number; version: number; validatedAt: Date | null }>();
  for (const d of duerps) {
    const current = latestDuerpByOrg.get(d.organizationId);
    if (!current || d.year > current.year || (d.year === current.year && d.version > current.version)) {
      latestDuerpByOrg.set(d.organizationId, d);
    }
  }

  return access.map((a) => {
    const organizationId = a.organization.id;
    const openIncidentCount = incidentByOrg.get(organizationId) ?? 0;
    const upcomingVerificationCount = verificationByOrg.get(organizationId) ?? 0;
    const expiringCertificateCount = certificateByOrg.get(organizationId) ?? 0;
    const pendingInvitationCount = tokenByOrg.get(organizationId) ?? 0;
    const siteCount = siteByOrg.get(organizationId) ?? 0;
    const latestDuerp = latestDuerpByOrg.get(organizationId);

    return {
      id: a.organization.id,
      name: a.organization.name,
      siret: a.organization.siret,
      sector: a.organization.sector,
      accessGrantedAt: a.grantedAt,
      validUntil: a.validUntil,
      allowedModules: a.allowedModules,
      openIncidentCount,
      upcomingRenewalCount: upcomingVerificationCount + expiringCertificateCount,
      pendingInvitationCount,
      incomplete: siteCount === 0,
      lastReviewAt: latestDuerp?.validatedAt ?? null,
    };
  });
}
