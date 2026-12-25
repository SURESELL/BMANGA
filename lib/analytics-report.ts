import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { computeAndPersistSnapshots, type SnapshotComputationResult } from "@/lib/metrics";
import { formatDate } from "@/lib/utils";

/**
 * Compose le corps HTML du rapport mensuel envoyé par e-mail (PRE-F17 du
 * CDC PREUVIA 360, "report_schedule"). Fonction pure, testée isolément :
 * un effectif masqué reste affiché comme tel, jamais remplacé par une
 * valeur devinée.
 */
export function buildReportEmailHtml(
  orgName: string,
  periodStart: Date,
  periodEnd: Date,
  metrics: SnapshotComputationResult[]
): string {
  const rows = metrics
    .map((m) => {
      const valueCell = m.masked
        ? `Masqué (effectif &lt; ${m.minSampleSize})`
        : m.value === null
          ? "—"
          : `${m.value}${m.unit === "%" ? "%" : ""}`;
      return `<tr><td style="padding:6px 10px;border-bottom:1px solid #eee;">${m.name}</td><td style="padding:6px 10px;border-bottom:1px solid #eee;text-align:right;">${valueCell}</td></tr>`;
    })
    .join("");

  return `
<div style="font-family:Arial,sans-serif;color:#1a1a1a;max-width:560px;">
  <h2 style="color:#145B8C;">Rapport mensuel PREUVIA DUERP — ${orgName}</h2>
  <p style="color:#555;font-size:13px;">Période : ${formatDate(periodStart)} → ${formatDate(periodEnd)}</p>
  <table style="width:100%;border-collapse:collapse;font-size:14px;">${rows}</table>
  <p style="color:#999;font-size:11px;margin-top:16px;">
    Les valeurs marquées « Masqué » protègent un effectif trop faible pour être affiché sans
    risquer d'identifier une personne. Ce rapport automatisé ne remplace pas l'export PDF
    officiel du DUERP.
  </p>
</div>`.trim();
}

export interface ReportScheduleRunResult {
  organizationId: string;
  recipients: number;
  sent: number;
  simulated: number;
  failed: number;
  skipped?: "already-sent-this-period" | "no-recipients";
  /** Exception inattendue pour cette organisation (ex: données incohérentes) —
   * capturée pour ne jamais bloquer l'envoi des autres organisations du lot. */
  error?: string;
}

/**
 * Envoie le rapport mensuel à chaque organisation dont le calendrier
 * (`ReportSchedule`) est actif, sauf si la période en cours a déjà été
 * envoyée (`lastSentPeriodStart`) — relancer cette fonction plusieurs fois
 * pour la même période (ex: tâche planifiée quotidienne par sécurité,
 * voir `app/api/cron/analytics-reports/route.ts`) ne renvoie donc jamais
 * deux fois le même rapport avec succès. À l'inverse, si un envoi échoue
 * pour au moins un destinataire, la période n'est PAS marquée envoyée :
 * le prochain passage de la tâche planifiée réessaie automatiquement.
 */
export async function runDueReportSchedules(now: Date = new Date()): Promise<ReportScheduleRunResult[]> {
  const schedules = await db.reportSchedule.findMany({
    where: { isActive: true },
    include: { organization: { select: { id: true, name: true } } },
  });

  const results: ReportScheduleRunResult[] = [];

  for (const schedule of schedules) {
    try {
      const { periodStart, periodEnd, results: metrics } = await computeAndPersistSnapshots(
        schedule.organizationId,
        null
      );

      if (schedule.lastSentPeriodStart && schedule.lastSentPeriodStart.getTime() === periodStart.getTime()) {
        results.push({
          organizationId: schedule.organizationId,
          recipients: schedule.recipientEmails.length,
          sent: 0,
          simulated: 0,
          failed: 0,
          skipped: "already-sent-this-period",
        });
        continue;
      }

      if (schedule.recipientEmails.length === 0) {
        results.push({
          organizationId: schedule.organizationId,
          recipients: 0,
          sent: 0,
          simulated: 0,
          failed: 0,
          skipped: "no-recipients",
        });
        continue;
      }

      const html = buildReportEmailHtml(schedule.organization.name, periodStart, periodEnd, metrics);
      const subject = `Rapport mensuel PREUVIA DUERP — ${formatDate(periodStart)}`;

      let sent = 0;
      let simulated = 0;
      let failed = 0;
      for (const to of schedule.recipientEmails) {
        const outcome = await sendEmail({ to, subject, html });
        if (outcome.sent) sent++;
        else if (outcome.simulated) simulated++;
        else failed++;
      }

      if (failed === 0) {
        await db.reportSchedule.update({
          where: { id: schedule.id },
          data: { lastSentAt: now, lastSentPeriodStart: periodStart },
        });
      }

      results.push({ organizationId: schedule.organizationId, recipients: schedule.recipientEmails.length, sent, simulated, failed });
    } catch (err) {
      // Une organisation en échec (données incohérentes, panne DB
      // transitoire...) ne doit jamais empêcher l'envoi du rapport aux
      // autres organisations du lot — la tâche planifiée est quotidienne
      // et idempotente par période, donc celle-ci sera retentée demain.
      console.error(`[analytics-report] organizationId=${schedule.organizationId}`, err);
      results.push({
        organizationId: schedule.organizationId,
        recipients: schedule.recipientEmails.length,
        sent: 0,
        simulated: 0,
        failed: 0,
        error: err instanceof Error ? err.message : "Erreur inconnue",
      });
    }
  }

  return results;
}
