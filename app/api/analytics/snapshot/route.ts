import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { requirePermission } from "@/lib/rbac";
import { STANDARD_METRICS, getCurrentMonthPeriod } from "@/lib/metrics";
import type { UserRole } from "@/types";

/**
 * Calcule et fige un instantané (MetricSnapshot) pour la période en cours,
 * pour chaque métrique standard (PRE-F17 du CDC PREUVIA 360). Une période
 * déjà close (periodEnd < maintenant) ne peut plus être recalculée : son
 * instantané existant est définitif, à l'image du verrouillage des preuves
 * documentaires du module Evidence. Seule la période en cours peut être
 * rafraîchie (utile pour voir l'effet immédiat d'une correction de données).
 */
export async function POST() {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });

  const orgId = (session.user as { organizationId?: string })?.organizationId;
  const userId = session.user.id;
  if (!orgId || !userId) return NextResponse.json({ error: "Organisation requise" }, { status: 400 });

  const forbidden = requirePermission((session.user as { role?: UserRole }).role, "analytics", "create");
  if (forbidden) return forbidden;

  const { periodStart, periodEnd } = getCurrentMonthPeriod();
  const now = new Date();

  const results = await Promise.all(
    STANDARD_METRICS.map(async (metric) => {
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
        return { key: metric.key, status: "locked", snapshot: existing };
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
        update: { value: masked ? null : value, sampleSize, masked, computedAt: now, computedBy: userId },
        create: {
          organizationId: orgId,
          metricDefinitionId: definition.id,
          periodStart,
          periodEnd,
          value: masked ? null : value,
          sampleSize,
          masked,
          computedBy: userId,
        },
      });

      return { key: metric.key, status: existing ? "refreshed" : "created", snapshot };
    })
  );

  return NextResponse.json({ periodStart, periodEnd, results });
}
