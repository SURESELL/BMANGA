import crypto from "crypto";

// Contrat de l'export (CDC PREUVIA 360 V2.2, "parcours témoin") : règles
// pures et testables, séparées de la génération PDF elle-même.

export const MAX_EXPORT_ACTIONS = 5;

interface ActionPlanLike {
  id: string;
  title: string;
  priority: number;
  dueDate: Date | null;
  createdAt: Date;
}

/**
 * Sélectionne au plus MAX_EXPORT_ACTIONS actions "distinctes et justifiées"
 * (titre renseigné) parmi celles disponibles, les plus prioritaires
 * d'abord. Ne complète jamais artificiellement en dessous de 5 : si moins
 * d'actions existent, on exporte ce qui existe (voir `missingCount`).
 */
export function selectActionsForExport<T extends ActionPlanLike>(actions: T[]): {
  selected: T[];
  totalEligible: number;
  missingCount: number;
} {
  const justified = actions.filter((a) => a.title.trim().length > 0);
  const sorted = [...justified].sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    const aDue = a.dueDate?.getTime() ?? Infinity;
    const bDue = b.dueDate?.getTime() ?? Infinity;
    if (aDue !== bDue) return aDue - bDue;
    return a.createdAt.getTime() - b.createdAt.getTime();
  });
  const selected = sorted.slice(0, MAX_EXPORT_ACTIONS);
  return {
    selected,
    totalEligible: justified.length,
    missingCount: Math.max(0, MAX_EXPORT_ACTIONS - justified.length),
  };
}

export function sha256Hex(buffer: Buffer): string {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}
