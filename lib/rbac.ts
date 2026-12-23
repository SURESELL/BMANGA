import { NextResponse } from "next/server";
import type { UserRole } from "@/types";

// Role hierarchy: higher index = more permissions
const ROLE_HIERARCHY: UserRole[] = [
  "VIEWER",
  "LEARNER",
  "EMPLOYEE",
  "TRAINER",
  "AUDITOR",
  "CONSULTANT",
  "SITE_MANAGER",
  "ORG_ADMIN",
  "SUPER_ADMIN",
];

export function hasRole(userRole: UserRole, requiredRole: UserRole): boolean {
  return ROLE_HIERARCHY.indexOf(userRole) >= ROLE_HIERARCHY.indexOf(requiredRole);
}

export type Module =
  | "duerp" | "risks" | "incidents" | "action_plans"
  | "documents" | "training" | "quiz" | "certificates"
  | "audits" | "audit_programs" | "qualiopi" | "regulation" | "haccp"
  | "environment" | "tmd" | "esg" | "settings"
  | "billing" | "users" | "organizations" | "sites" | "work_units"
  | "epi" | "non_conformities"
  | "external_companies" | "work_permits"
  | "job_risk_sheets" | "safety_communications"
  | "skills" | "analytics" | "gdpr" | "safety_observations" | "chemical" | "data";

export type Action = "view" | "create" | "update" | "delete" | "export" | "validate";

const PERMISSIONS: Record<Module, Record<Action, UserRole[]>> = {
  duerp:         { view: ["VIEWER"], create: ["SITE_MANAGER"], update: ["SITE_MANAGER"], delete: ["ORG_ADMIN"], export: ["EMPLOYEE"], validate: ["ORG_ADMIN"] },
  risks:         { view: ["VIEWER"], create: ["EMPLOYEE"], update: ["EMPLOYEE"], delete: ["SITE_MANAGER"], export: ["EMPLOYEE"], validate: ["SITE_MANAGER"] },
  incidents:     { view: ["VIEWER"], create: ["EMPLOYEE"], update: ["EMPLOYEE"], delete: ["SITE_MANAGER"], export: ["SITE_MANAGER"], validate: ["SITE_MANAGER"] },
  action_plans:  { view: ["VIEWER"], create: ["EMPLOYEE"], update: ["EMPLOYEE"], delete: ["SITE_MANAGER"], export: ["SITE_MANAGER"], validate: ["SITE_MANAGER"] },
  documents:     { view: ["VIEWER"], create: ["EMPLOYEE"], update: ["EMPLOYEE"], delete: ["SITE_MANAGER"], export: ["EMPLOYEE"], validate: ["SITE_MANAGER"] },
  training:      { view: ["LEARNER"], create: ["TRAINER"], update: ["TRAINER"], delete: ["ORG_ADMIN"], export: ["TRAINER"], validate: ["ORG_ADMIN"] },
  quiz:          { view: ["LEARNER"], create: ["TRAINER"], update: ["TRAINER"], delete: ["TRAINER"], export: ["TRAINER"], validate: ["TRAINER"] },
  certificates:  { view: ["LEARNER"], create: ["TRAINER"], update: ["ORG_ADMIN"], delete: ["ORG_ADMIN"], export: ["LEARNER"], validate: ["TRAINER"] },
  audits:        { view: ["VIEWER"], create: ["AUDITOR"], update: ["AUDITOR"], delete: ["ORG_ADMIN"], export: ["AUDITOR"], validate: ["ORG_ADMIN"] },
  // Planification pluriannuelle : décision de pilotage, réservée au-dessus
  // de l'auditeur de terrain (qui exécute un programme, ne le décide pas).
  audit_programs: { view: ["VIEWER"], create: ["ORG_ADMIN"], update: ["ORG_ADMIN"], delete: ["ORG_ADMIN"], export: ["ORG_ADMIN"], validate: ["ORG_ADMIN"] },
  qualiopi:      { view: ["VIEWER"], create: ["ORG_ADMIN"], update: ["ORG_ADMIN"], delete: ["ORG_ADMIN"], export: ["ORG_ADMIN"], validate: ["ORG_ADMIN"] },
  // "create"/"update" portent ici sur la copie propre à l'organisation
  // (annotation de statut d'applicabilité), jamais sur le référentiel
  // réglementaire global (organizationId null, hors de portée de ces
  // routes) — aligné sur haccp/environment/tmd, pas sur une action de
  // curation de bibliothèque globale.
  regulation:    { view: ["VIEWER"], create: ["SITE_MANAGER"], update: ["SITE_MANAGER"], delete: ["SUPER_ADMIN"], export: ["VIEWER"], validate: ["SUPER_ADMIN"] },
  haccp:         { view: ["VIEWER"], create: ["SITE_MANAGER"], update: ["SITE_MANAGER"], delete: ["ORG_ADMIN"], export: ["SITE_MANAGER"], validate: ["ORG_ADMIN"] },
  environment:   { view: ["VIEWER"], create: ["SITE_MANAGER"], update: ["SITE_MANAGER"], delete: ["ORG_ADMIN"], export: ["SITE_MANAGER"], validate: ["ORG_ADMIN"] },
  tmd:           { view: ["VIEWER"], create: ["SITE_MANAGER"], update: ["SITE_MANAGER"], delete: ["ORG_ADMIN"], export: ["SITE_MANAGER"], validate: ["ORG_ADMIN"] },
  esg:           { view: ["VIEWER"], create: ["ORG_ADMIN"], update: ["ORG_ADMIN"], delete: ["ORG_ADMIN"], export: ["ORG_ADMIN"], validate: ["ORG_ADMIN"] },
  settings:      { view: ["ORG_ADMIN"], create: ["ORG_ADMIN"], update: ["ORG_ADMIN"], delete: ["ORG_ADMIN"], export: ["ORG_ADMIN"], validate: ["ORG_ADMIN"] },
  billing:       { view: ["ORG_ADMIN"], create: ["ORG_ADMIN"], update: ["ORG_ADMIN"], delete: ["SUPER_ADMIN"], export: ["ORG_ADMIN"], validate: ["SUPER_ADMIN"] },
  users:         { view: ["SITE_MANAGER"], create: ["ORG_ADMIN"], update: ["ORG_ADMIN"], delete: ["ORG_ADMIN"], export: ["ORG_ADMIN"], validate: ["ORG_ADMIN"] },
  organizations: { view: ["ORG_ADMIN"], create: ["SUPER_ADMIN"], update: ["ORG_ADMIN"], delete: ["SUPER_ADMIN"], export: ["ORG_ADMIN"], validate: ["SUPER_ADMIN"] },
  sites:         { view: ["VIEWER"], create: ["ORG_ADMIN"], update: ["ORG_ADMIN"], delete: ["ORG_ADMIN"], export: ["ORG_ADMIN"], validate: ["ORG_ADMIN"] },
  // Mêmes seuils que "sites" : une unité de travail est une subdivision
  // organisationnelle au même titre, utilisée pour rattacher les risques.
  work_units:    { view: ["VIEWER"], create: ["ORG_ADMIN"], update: ["ORG_ADMIN"], delete: ["ORG_ADMIN"], export: ["ORG_ADMIN"], validate: ["ORG_ADMIN"] },
  epi:               { view: ["VIEWER"], create: ["SITE_MANAGER"], update: ["SITE_MANAGER"], delete: ["ORG_ADMIN"], export: ["SITE_MANAGER"], validate: ["ORG_ADMIN"] },
  non_conformities:  { view: ["VIEWER"], create: ["AUDITOR"], update: ["AUDITOR"], delete: ["ORG_ADMIN"], export: ["AUDITOR"], validate: ["ORG_ADMIN"] },
  external_companies: { view: ["VIEWER"], create: ["SITE_MANAGER"], update: ["SITE_MANAGER"], delete: ["ORG_ADMIN"], export: ["SITE_MANAGER"], validate: ["ORG_ADMIN"] },
  // "validate" = émission d'un permis (DRAFT -> ISSUED) ou suspension/reprise :
  // décisions de sécurité, réservées au responsable de site au minimum.
  work_permits:       { view: ["VIEWER"], create: ["SITE_MANAGER"], update: ["SITE_MANAGER"], delete: ["ORG_ADMIN"], export: ["SITE_MANAGER"], validate: ["SITE_MANAGER"] },
  job_risk_sheets:        { view: ["VIEWER"], create: ["SITE_MANAGER"], update: ["SITE_MANAGER"], delete: ["ORG_ADMIN"], export: ["SITE_MANAGER"], validate: ["ORG_ADMIN"] },
  safety_communications:  { view: ["VIEWER"], create: ["SITE_MANAGER"], update: ["SITE_MANAGER"], delete: ["ORG_ADMIN"], export: ["SITE_MANAGER"], validate: ["ORG_ADMIN"] },
  // "validate" = confirmer qu'une compétence/habilitation déclarée est
  // acquise. Le rôle autorise l'action ; la garde "validateur distinct du
  // déclarant" (voir /api/worker-skills/[id]/validate) l'empêche en plus de
  // s'auto-valider, quel que soit le rôle.
  skills:                 { view: ["VIEWER"], create: ["SITE_MANAGER"], update: ["SITE_MANAGER"], delete: ["ORG_ADMIN"], export: ["SITE_MANAGER"], validate: ["SITE_MANAGER"] },
  // "create" = déclencher le calcul d'un instantané de métriques (figé pour
  // les périodes déjà closes, voir /api/analytics/snapshot) ; réservé à
  // ORG_ADMIN car ces instantanés nourrissent les tableaux de bord utilisés
  // en preuve lors d'un audit externe.
  analytics:              { view: ["VIEWER"], create: ["ORG_ADMIN"], update: ["ORG_ADMIN"], delete: ["SUPER_ADMIN"], export: ["ORG_ADMIN"], validate: ["ORG_ADMIN"] },
  // Registre des traitements (RGPD art. 30) : document juridique engageant
  // l'organisation, réservé à l'administrateur comme les autres pages de
  // "settings" — pas de rôle intermédiaire habilité à le modifier.
  gdpr:                   { view: ["ORG_ADMIN"], create: ["ORG_ADMIN"], update: ["ORG_ADMIN"], delete: ["ORG_ADMIN"], export: ["ORG_ADMIN"], validate: ["ORG_ADMIN"] },
  // Remontée de terrain sans incident formel : volontairement ouverte à
  // tout collaborateur en création (même seuil que "incidents"), pour ne
  // pas décourager le signalement ; traitement (revue/escalade) réservé
  // au responsable de site comme pour un incident.
  safety_observations:    { view: ["VIEWER"], create: ["EMPLOYEE"], update: ["SITE_MANAGER"], delete: ["ORG_ADMIN"], export: ["SITE_MANAGER"], validate: ["SITE_MANAGER"] },
  // Risque chimique / FDS : même seuil que "epi"/"environment" (gestion de
  // terrain). "validate" = conclure une revue de substitution ou marquer un
  // produit substitué, décision de prévention réservée à l'administrateur.
  chemical:               { view: ["VIEWER"], create: ["SITE_MANAGER"], update: ["SITE_MANAGER"], delete: ["ORG_ADMIN"], export: ["SITE_MANAGER"], validate: ["ORG_ADMIN"] },
  // Parcours DATA : dépôt/invalidation de source réservés au site manager,
  // mais la validation d'une proposition (impact potentiel sur du contenu
  // métier déjà publié) remonte à l'administrateur de l'organisation.
  data:                   { view: ["VIEWER"], create: ["SITE_MANAGER"], update: ["SITE_MANAGER"], delete: ["SITE_MANAGER"], export: ["SITE_MANAGER"], validate: ["ORG_ADMIN"] },
};

export function canAccess(userRole: UserRole, module: Module, action: Action): boolean {
  const requiredRole = PERMISSIONS[module]?.[action];
  if (!requiredRole) return false;
  return hasRole(userRole, requiredRole[0]);
}

/**
 * Garde d'autorisation pour les routes API : retourne une réponse 403 si le
 * rôle n'a pas la permission requise, ou `null` si l'appel peut continuer.
 * Le rôle doit toujours venir de la session serveur, jamais d'un paramètre
 * client. Usage : `const forbidden = requirePermission(role, "risks", "delete"); if (forbidden) return forbidden;`
 */
export function requirePermission(role: UserRole | undefined, module: Module, action: Action): NextResponse | null {
  if (!role || !canAccess(role, module, action)) {
    return NextResponse.json({ error: "Permissions insuffisantes pour cette action." }, { status: 403 });
  }
  return null;
}

export function getRoleLabel(role: UserRole): string {
  const labels: Record<UserRole, string> = {
    SUPER_ADMIN:  "Super Administrateur",
    ORG_ADMIN:    "Administrateur",
    SITE_MANAGER: "Responsable site",
    EMPLOYEE:     "Employé",
    TRAINER:      "Formateur",
    LEARNER:      "Apprenant",
    CONSULTANT:   "Consultant QHSE",
    AUDITOR:      "Auditeur",
    VIEWER:       "Lecteur",
  };
  return labels[role] ?? role;
}
