import { db } from "@/lib/db";

export interface StandardMetricResult {
  /** Valeur calculée, ou null si non applicable (ex: aucune donnée). */
  value: number | null;
  /** Effectif réel ayant servi au calcul — sert au masquage des petits effectifs. */
  sampleSize: number;
}

export interface StandardMetric {
  key: string;
  name: string;
  description: string;
  unit: string;
  /**
   * En dessous de cet effectif, la valeur n'est pas stockée en clair dans
   * l'instantané (masquage des petits effectifs, PRE-F17 du CDC PREUVIA
   * 360) : un ratio calculé sur une poignée de personnes peut permettre de
   * déduire la situation d'un individu (ex: taux de réussite à une
   * formation suivie par une seule personne).
   */
  minSampleSize: number;
  compute: (orgId: string, periodStart: Date, periodEnd: Date) => Promise<StandardMetricResult>;
}

export const STANDARD_METRICS: StandardMetric[] = [
  {
    key: "critical_risks_count",
    name: "Risques critiques",
    description: "Nombre de risques classés critiques, actifs à la date du calcul.",
    unit: "count",
    // Comptage d'objets organisationnels, pas un ratio individualisable : le
    // masquage des petits effectifs ne s'applique pas ici (0 n'expose
    // personne), contrairement à training_completion_rate ci-dessous.
    minSampleSize: 0,
    async compute(orgId) {
      const [critical, total] = await Promise.all([
        db.risk.count({ where: { organizationId: orgId, riskLevel: "CRITICAL" } }),
        db.risk.count({ where: { organizationId: orgId } }),
      ]);
      return { value: critical, sampleSize: total };
    },
  },
  {
    key: "overdue_actions_count",
    name: "Actions en retard",
    description: "Nombre de plans d'action non clôturés dont l'échéance est dépassée.",
    unit: "count",
    minSampleSize: 0,
    async compute(orgId, _periodStart, periodEnd) {
      const [overdue, total] = await Promise.all([
        db.actionPlan.count({
          where: { organizationId: orgId, status: { notIn: ["DONE", "CANCELED"] }, dueDate: { lt: periodEnd } },
        }),
        db.actionPlan.count({ where: { organizationId: orgId } }),
      ]);
      return { value: overdue, sampleSize: total };
    },
  },
  {
    key: "open_incidents_count",
    name: "Incidents ouverts",
    description: "Nombre d'incidents au statut déclaré, non encore clôturés.",
    unit: "count",
    minSampleSize: 0,
    async compute(orgId) {
      const [open, total] = await Promise.all([
        db.incident.count({ where: { organizationId: orgId, status: "DECLARED" } }),
        db.incident.count({ where: { organizationId: orgId } }),
      ]);
      return { value: open, sampleSize: total };
    },
  },
  {
    key: "training_completion_rate",
    name: "Taux de formation",
    description: "Pourcentage d'inscriptions de formation menées à 100% de progression.",
    unit: "%",
    // Seuil volontairement plus élevé que les métriques de comptage : un
    // pourcentage calculé sur très peu d'inscrits expose directement le
    // résultat individuel (ex: 1 inscrit = 0% ou 100%).
    minSampleSize: 5,
    async compute(orgId) {
      const [total, certified] = await Promise.all([
        db.trainingEnrollment.count({ where: { course: { organizationId: orgId } } }),
        db.trainingEnrollment.count({ where: { course: { organizationId: orgId }, progress: 100 } }),
      ]);
      const value = total > 0 ? Math.round((certified / total) * 100) : null;
      return { value, sampleSize: total };
    },
  },
  {
    key: "compliance_score",
    name: "Score conformité",
    description: "Estimation globale pénalisant les risques critiques et les actions en retard.",
    unit: "%",
    minSampleSize: 0,
    async compute(orgId, _periodStart, periodEnd) {
      const [criticalRisksCount, overdueActions, totalRisks, totalActions] = await Promise.all([
        db.risk.count({ where: { organizationId: orgId, riskLevel: "CRITICAL" } }),
        db.actionPlan.count({
          where: { organizationId: orgId, status: { notIn: ["DONE", "CANCELED"] }, dueDate: { lt: periodEnd } },
        }),
        db.risk.count({ where: { organizationId: orgId } }),
        db.actionPlan.count({ where: { organizationId: orgId } }),
      ]);
      const value = Math.max(0, Math.min(100, 100 - criticalRisksCount * 5 - overdueActions * 3));
      return { value, sampleSize: totalRisks + totalActions };
    },
  },
  {
    key: "audits_scheduled_count",
    name: "Audits planifiés",
    description: "Nombre d'audits planifiés dont la date prévue tombe dans la période.",
    unit: "count",
    minSampleSize: 0,
    async compute(orgId, periodStart, periodEnd) {
      const count = await db.audit.count({
        where: { organizationId: orgId, scheduledAt: { gte: periodStart, lte: periodEnd } },
      });
      return { value: count, sampleSize: count };
    },
  },
];

export function getCurrentMonthPeriod(now: Date = new Date()): { periodStart: Date; periodEnd: Date } {
  const periodStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const periodEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
  return { periodStart, periodEnd };
}

export interface SnapshotComputationResult {
  key: string;
  name: string;
  unit: string | null;
  status: "locked" | "refreshed" | "created";
  value: number | null;
  masked: boolean;
  sampleSize: number;
  minSampleSize: number;
}

/**
 * Calcule (ou réutilise, si la période est close) l'instantané du mois en
 * cours pour chaque métrique standard d'une organisation, et le fige en
 * base. Factorisé ici pour être appelé aussi bien par
 * `POST /api/analytics/snapshot` (déclenché par un administrateur) que par
 * la tâche planifiée d'envoi de rapport (`/api/cron/analytics-reports`,
 * sans session utilisateur — d'où `computedBy: string | null`).
 */
export async function computeAndPersistSnapshots(
  orgId: string,
  computedBy: string | null
): Promise<{ periodStart: Date; periodEnd: Date; results: SnapshotComputationResult[] }> {
  const { periodStart, periodEnd } = getCurrentMonthPeriod();
  const now = new Date();

  const results = await Promise.all(
    STANDARD_METRICS.map(async (metric): Promise<SnapshotComputationResult> => {
      const definition = await db.metricDefinition.upsert({
        where: { organizationId_key_version: { organizationId: orgId, key: metric.key, version: 1 } },
        update: { name: metric.name, description: metric.description, unit: metric.unit, minSampleSize: metric.minSampleSize },
        create: {
          organizationId: orgId,
          key: metric.key,
          name: metric.name,
          description: metric.description,
          unit: metric.unit,
          minSampleSize: metric.minSampleSize,
          version: 1,
        },
      });

      const existing = await db.metricSnapshot.findUnique({
        where: {
          organizationId_metricDefinitionId_periodStart_periodEnd: {
            organizationId: orgId,
            metricDefinitionId: definition.id,
            periodStart,
            periodEnd,
          },
        },
      });

      if (existing && periodEnd < now) {
        // Période déjà close : l'instantané existant est définitif.
        return {
          key: metric.key,
          name: metric.name,
          unit: metric.unit,
          status: "locked",
          value: existing.value,
          masked: existing.masked,
          sampleSize: existing.sampleSize,
          minSampleSize: metric.minSampleSize,
        };
      }

      const { value, sampleSize } = await metric.compute(orgId, periodStart, periodEnd);
      const masked = sampleSize < metric.minSampleSize;

      const snapshot = await db.metricSnapshot.upsert({
        where: {
          organizationId_metricDefinitionId_periodStart_periodEnd: {
            organizationId: orgId,
            metricDefinitionId: definition.id,
            periodStart,
            periodEnd,
          },
        },
        update: { value: masked ? null : value, sampleSize, masked, computedAt: now, computedBy },
        create: {
          organizationId: orgId,
          metricDefinitionId: definition.id,
          periodStart,
          periodEnd,
          value: masked ? null : value,
          sampleSize,
          masked,
          computedBy,
        },
      });

      return {
        key: metric.key,
        name: metric.name,
        unit: metric.unit,
        status: existing ? "refreshed" : "created",
        value: snapshot.value,
        masked: snapshot.masked,
        sampleSize: snapshot.sampleSize,
        minSampleSize: metric.minSampleSize,
      };
    })
  );

  return { periodStart, periodEnd, results };
}
