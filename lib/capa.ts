// CAPA formel (PRE-F02 du CDC PREUVIA 360) : règles de passage d'étape,
// séparées des routes API pour rester testables sans base de données.

// Partagé entre les routes GET/PATCH et la revue d'efficacité : le client
// remplace l'intégralité de l'objet NonConformity à chaque réponse, donc
// toute route qui le renvoie doit inclure exactement les mêmes relations
// sous peine de faire disparaître capaActions/audit du state React.
export const NC_DETAIL_INCLUDE = {
  audit: { select: { title: true, type: true } },
  capaActions: { orderBy: { createdAt: "asc" as const }, include: { owner: { select: { name: true, email: true } } } },
  effectivenessReviewer: { select: { name: true, email: true } },
};

interface CapaActionLike {
  status: string;
}

interface GuardResult {
  allowed: boolean;
  reason?: string;
}

/**
 * Une revue d'efficacité ne peut être soumise que si au moins une action
 * CAPA existe et que toutes sont terminées (DONE) ou annulées (CANCELED) :
 * on ne juge pas l'efficacité d'actions qui n'ont pas encore été menées.
 */
export function canSubmitEffectivenessReview(actions: CapaActionLike[]): GuardResult {
  if (actions.length === 0) {
    return {
      allowed: false,
      reason: "Ajoutez au moins une action corrective ou préventive avant de soumettre la revue d'efficacité.",
    };
  }
  const pending = actions.filter((a) => a.status !== "DONE" && a.status !== "CANCELED");
  if (pending.length > 0) {
    return {
      allowed: false,
      reason: "Toutes les actions CAPA doivent être terminées ou annulées avant la revue d'efficacité.",
    };
  }
  return { allowed: true };
}

/**
 * La clôture d'une non-conformité (status DONE) exige une revue
 * d'efficacité déjà enregistrée et favorable — jamais la simple existence
 * d'une revue, ni un verdict défavorable.
 */
export function canCloseNonConformity(nc: { effectivenessVerdict: string | null }): GuardResult {
  if (nc.effectivenessVerdict !== "EFFECTIVE") {
    return {
      allowed: false,
      reason: "La clôture nécessite une revue d'efficacité favorable (CAPA, PRE-F02) avant de marquer cette non-conformité comme terminée.",
    };
  }
  return { allowed: true };
}
