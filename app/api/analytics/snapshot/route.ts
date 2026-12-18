import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { requirePermission } from "@/lib/rbac";
import { computeAndPersistSnapshots } from "@/lib/metrics";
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

  const { periodStart, periodEnd, results } = await computeAndPersistSnapshots(orgId, userId);

  return NextResponse.json({ periodStart, periodEnd, results });
}
