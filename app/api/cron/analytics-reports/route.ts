import { NextRequest, NextResponse } from "next/server";
import { runDueReportSchedules } from "@/lib/analytics-report";
import { safeCompare } from "@/lib/api-utils";

/**
 * Tâche planifiée (Vercel Cron, voir `vercel.json`) : envoie le rapport
 * mensuel à chaque organisation ayant activé un calendrier d'envoi
 * (PRE-F17 du CDC PREUVIA 360, "report_schedule"). Protégée par
 * `CRON_SECRET` — jamais exécutée sans ce secret configuré, même par
 * erreur. Vercel ajoute automatiquement `Authorization: Bearer
 * <CRON_SECRET>` à l'appel planifié dès que la variable est définie côté
 * projet ; sans elle, personne (y compris Vercel) ne peut déclencher cette
 * route. `runDueReportSchedules` est elle-même idempotente par période :
 * une exécution quotidienne (sécurité en cas d'échec un jour donné) ne
 * renvoie jamais deux fois le même rapport mensuel une fois réussi.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "CRON_SECRET non configuré sur cet environnement." }, { status: 503 });
  }

  const authHeader = req.headers.get("authorization") ?? "";
  if (!safeCompare(authHeader, `Bearer ${secret}`)) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  }

  const results = await runDueReportSchedules();
  return NextResponse.json({ results });
}
