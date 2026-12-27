import type { IncidentSeverity } from "@prisma/client";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { escapeHtml } from "@/lib/api-utils";
import { resolveNotificationPreferences } from "@/lib/notification-preferences";

const ALERT_SEVERITIES: IncidentSeverity[] = ["SERIOUS", "CRITICAL", "FATAL"];

const SEVERITY_LABELS: Record<IncidentSeverity, string> = {
  NEAR_MISS: "Presqu'accident",
  MINOR: "Mineur",
  SIGNIFICANT: "Significatif",
  SERIOUS: "Grave",
  CRITICAL: "Critique",
  FATAL: "Mortel",
};

/**
 * Alerte les ORG_ADMIN de l'organisation (email + notification in-app,
 * selon leurs préférences dans `/settings/notifications`) à la déclaration
 * d'un incident grave (SERIOUS/CRITICAL/FATAL) — la seule des quatre
 * catégories de préférences de notification branchée sur un envoi réel à
 * ce jour (voir docs/HANDOFF.md). Jamais appelée pour un incident mineur.
 */
export async function notifyCriticalIncident(incident: {
  id: string;
  organizationId: string;
  title: string;
  severity: IncidentSeverity;
  occurredAt: Date;
}): Promise<void> {
  if (!ALERT_SEVERITIES.includes(incident.severity)) return;

  try {
    await sendCriticalIncidentAlerts(incident);
  } catch (err) {
    // L'incident est déjà créé en base à ce stade : une panne de l'alerte
    // (email ou notification in-app) ne doit jamais faire échouer la
    // déclaration elle-même.
    console.error(`[critical-incident-alert] incidentId=${incident.id}`, err);
  }
}

async function sendCriticalIncidentAlerts(incident: {
  id: string;
  organizationId: string;
  title: string;
  severity: IncidentSeverity;
  occurredAt: Date;
}): Promise<void> {
  const admins = await db.user.findMany({
    where: { organizationId: incident.organizationId, role: "ORG_ADMIN", isActive: true, deletedAt: null },
    select: { id: true, email: true, name: true, notificationPreferences: true, emailVerified: true },
  });
  if (admins.length === 0) return;

  const severityLabel = SEVERITY_LABELS[incident.severity];
  const link = `/incidents/${incident.id}`;

  await Promise.all(
    admins.map(async (admin) => {
      const prefs = resolveNotificationPreferences(admin.notificationPreferences);

      const tasks: Promise<unknown>[] = [];

      // `admin.emailVerified` : sans ce contrôle, créer un incident grave
      // dans une organisation dont un ORG_ADMIN n'a jamais prouvé
      // contrôler son adresse (inscription libre avec l'e-mail de
      // quelqu'un d'autre, invitation jamais ouverte) enverrait quand même
      // l'alerte à cette adresse — un bombardement d'e-mails "légitimes"
      // vers une victime n'ayant rien demandé (trouvaille Vercel du
      // 2026-12-27, voir lib/email-verification.ts). N'affecte que
      // l'e-mail : la notification in-app, elle, n'est visible que par
      // quelqu'un déjà connecté à ce compte et ne constitue donc aucun
      // vecteur de bombardement.
      if (prefs.email.incidents && admin.emailVerified) {
        tasks.push(
          sendEmail({
            to: admin.email,
            subject: `Incident ${severityLabel.toLowerCase()} déclaré — ${incident.title}`,
            html: `<p>Bonjour,</p><p>Un incident <strong>${escapeHtml(severityLabel)}</strong> vient d'être déclaré dans votre organisation :</p><p><strong>${escapeHtml(incident.title)}</strong><br/>Survenu le ${incident.occurredAt.toLocaleString("fr-FR")}</p><p>Connectez-vous à PREUVIA DUERP pour consulter le détail et engager les actions nécessaires.</p>`,
          })
        );
      }

      if (prefs.inapp.incidents) {
        tasks.push(
          db.notification.create({
            data: {
              organizationId: incident.organizationId,
              userId: admin.id,
              type: "CRITICAL_INCIDENT_DECLARED",
              title: `Incident ${severityLabel.toLowerCase()} déclaré`,
              message: incident.title,
              link,
            },
          })
        );
      }

      await Promise.all(tasks);
    })
  );
}
