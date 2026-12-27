import { expect, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import * as OTPAuth from "otpauth";
import { randomBytes, createHash } from "crypto";
// Import relatif (et non l'alias "@/lib/password") : voir la note ci-dessus
// sur l'alias non résolu dans le processus de test Playwright. lib/password.ts
// ne dépend que de "argon2"/"crypto", donc un chemin relatif suffit.
import { hashPassword } from "../../lib/password";

// Client Prisma dédié aux tests E2E : les specs tournent dans le processus
// de test de Playwright, pas dans l'application Next.js, donc l'alias de
// chemin "@/lib/db" n'est pas résolu ici.
export const e2eDb = new PrismaClient();

export interface RegisteredAccount {
  email: string;
  password: string;
  orgName: string;
}

/**
 * Inscrit un nouveau compte (administrateur de sa propre organisation) en
 * passant par le vrai formulaire multi-étapes de /register, puis attend la
 * redirection vers /login.
 */
export async function registerViaUI(page: Page, suffix: string): Promise<RegisteredAccount> {
  const account: RegisteredAccount = {
    email: `e2e-${suffix}@preuvia.test`,
    password: "TestPass123",
    orgName: `E2E Org ${suffix}`,
  };

  await page.goto("/register");
  // getByPlaceholder fait une recherche de sous-chaîne insensible à la casse
  // par défaut : "Jean" matcherait aussi le placeholder de l'email
  // ("jean.dupont@entreprise.fr") sans `exact: true`.
  await page.getByPlaceholder("Jean", { exact: true }).fill("Test");
  await page.getByPlaceholder("Dupont", { exact: true }).fill("E2E");
  await page.getByPlaceholder("jean.dupont@entreprise.fr").fill(account.email);
  await page.getByPlaceholder("8+ caractères").fill(account.password);
  await page.getByRole("button", { name: "Continuer" }).click();

  await page.getByPlaceholder("Mon Entreprise SAS").fill(account.orgName);
  const selects = page.locator("select");
  await selects.nth(0).selectOption("BTP");
  await selects.nth(1).selectOption("10-49");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();

  await page.waitForURL("**/login", { timeout: 10_000 });
  return account;
}

export function totpCodeFor(secretBase32: string): string {
  return new OTPAuth.TOTP({
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(secretBase32),
  }).generate();
}

/**
 * Connexion via /login. Si `totp` est fourni, le code à 6 chiffres (calculé
 * côté test à partir du secret, comme le ferait une vraie application
 * d'authentification) est soumis après l'étape "mfa_required". Sans `totp`,
 * un compte ORG_ADMIN/SUPER_ADMIN pas encore enrôlé en MFA est redirigé par
 * le middleware vers /settings/security plutôt que /dashboard (CORE-13) :
 * c'est une destination valide, pas un échec.
 */
export async function loginViaUI(page: Page, email: string, password: string, totp?: string): Promise<void> {
  await page.goto("/login");
  await page.getByPlaceholder("nom@entreprise.fr").fill(email);
  await page.getByPlaceholder("••••••••").fill(password);
  await page.getByRole("button", { name: "Se connecter" }).click();

  if (totp) {
    const totpInput = page.getByPlaceholder("000000");
    await totpInput.waitFor({ state: "visible", timeout: 5_000 });
    await totpInput.fill(totp);
    await page.getByRole("button", { name: "Se connecter" }).click();
    await page.waitForURL("**/dashboard", { timeout: 10_000 });
  } else {
    await page.waitForURL(/\/(dashboard|settings\/security)/, { timeout: 10_000 });
  }
}

/**
 * Enrôle la MFA pour l'utilisateur déjà authentifié sur `page` (supposée sur
 * /settings/security, qu'elle y arrive via la redirection forcée du
 * middleware ou par navigation directe) : active, confirme avec un vrai
 * code TOTP calculé à partir du secret affiché, récupère les codes de
 * secours affichés une seule fois, puis termine le parcours réel de
 * reconnexion forcée par l'application. Revient avec la page sur /dashboard.
 */
export async function completeMfaEnrollmentViaUI(
  page: Page,
  email: string,
  password: string
): Promise<{ secret: string; backupCodes: string[] }> {
  if (!/\/settings\/security/.test(page.url())) {
    await page.goto("/settings/security");
  }

  await page.getByRole("button", { name: "Activer la double authentification" }).click();
  const secret = await page.locator("code.font-mono").innerText();

  const confirmInput = page.getByPlaceholder("000000");
  await confirmInput.fill(totpCodeFor(secret));
  await page.getByRole("button", { name: "Confirmer et activer" }).click();

  await expect(page.getByText("Codes de secours")).toBeVisible({ timeout: 10_000 });
  const backupCodes = await page.locator("span.select-all").allInnerTexts();

  await page.getByRole("button", { name: "J'ai noté mes codes, me reconnecter" }).click();
  await page.waitForURL("**/login", { timeout: 10_000 });

  await loginViaUI(page, email, password, totpCodeFor(secret));
  return { secret, backupCodes };
}

/**
 * Déconnexion via le vrai menu utilisateur de l'en-tête (pas l'appel direct
 * à /api/auth/signout) : `displayName` est le nom affiché dans ce menu
 * ("Test E2E" pour un compte créé par registerViaUI).
 */
export async function logoutViaUI(page: Page, displayName: string): Promise<void> {
  await page.getByRole("button", { name: displayName }).click();
  await page.getByRole("button", { name: "Déconnexion" }).click();
  await page.waitForURL("**/login", { timeout: 10_000 });
}

/** registerViaUI + premier login forcé + enrôlement MFA réel : revient avec
 * la page authentifiée sur /dashboard, prête pour le reste du test. */
export async function registerAndEnrollAdminViaUI(
  page: Page,
  suffix: string
): Promise<RegisteredAccount & { mfaSecret: string; backupCodes: string[] }> {
  const account = await registerViaUI(page, suffix);
  await loginViaUI(page, account.email, account.password);
  const { secret, backupCodes } = await completeMfaEnrollmentViaUI(page, account.email, account.password);
  return { ...account, mfaSecret: secret, backupCodes };
}

/**
 * Connexion d'un utilisateur invité : la première connexion avec le mot de
 * passe temporaire est redirigée par le middleware vers /change-password
 * (mustChangePassword=true). Ce helper franchit cette étape obligatoire et
 * revient avec une session normale sur /dashboard.
 */
export async function loginAndChangePasswordViaUI(
  page: Page,
  email: string,
  temporaryPassword: string,
  newPassword: string
): Promise<void> {
  await page.goto("/login");
  await page.getByPlaceholder("nom@entreprise.fr").fill(email);
  await page.getByPlaceholder("••••••••").fill(temporaryPassword);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.waitForURL("**/change-password", { timeout: 10_000 });

  // Les <label> de /change-password ne portent pas de `htmlFor` (pas
  // d'association accessible) : getByLabel ne les résout pas. On cible donc
  // les champs par leur attribut `autocomplete`, qui est unique pour le mot
  // de passe actuel et partagé (ordre : nouveau, puis confirmation) pour les
  // deux autres.
  await page.locator('input[autocomplete="current-password"]').fill(temporaryPassword);
  const newPasswordInputs = page.locator('input[autocomplete="new-password"]');
  await newPasswordInputs.nth(0).fill(newPassword);
  await newPasswordInputs.nth(1).fill(newPassword);
  await page.getByRole("button", { name: "Définir mon mot de passe" }).click();

  await page.waitForURL("**/login", { timeout: 10_000 });
  await page.getByPlaceholder("nom@entreprise.fr").fill(email);
  await page.getByPlaceholder("••••••••").fill(newPassword);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.waitForURL("**/dashboard", { timeout: 10_000 });
}

export interface SuperAdminFixture {
  email: string;
  password: string;
  mfaSecret: string;
}

/**
 * Crée directement en base un compte SUPER_ADMIN avec la MFA déjà enrôlée.
 * Nécessaire car /register ne peut créer qu'un ORG_ADMIN : aucun parcours
 * public ne permet d'obtenir SUPER_ADMIN, seul rôle autorisé à provisionner
 * un cabinet consultant via /admin/consultancy-workspaces. L'enrôlement MFA
 * lui-même (déjà réel, pas simulé) est couvert par mfa.spec.ts — on le
 * pré-renseigne ici pour rester concentré sur les droits consultant.
 */
export async function createSuperAdminDirect(suffix: string): Promise<SuperAdminFixture> {
  const email = `e2e-superadmin-${suffix}@preuvia.test`;
  const password = "TestPass123";
  const mfaSecret = new OTPAuth.Secret({ size: 20 }).base32;
  await e2eDb.user.create({
    data: {
      email,
      name: "E2E Super Admin",
      role: "SUPER_ADMIN",
      passwordHash: await hashPassword(password),
      mfaEnabled: true,
      mfaSecret,
      isActive: true,
    },
  });
  return { email, password, mfaSecret };
}

/**
 * Simule la réception du lien d'activation envoyé par e-mail à l'utilisateur
 * donné. L'environnement de test n'a pas de clé Resend : lib/email.ts se
 * contente de journaliser le message côté serveur (jamais exposé dans une
 * réponse HTTP ni dans l'UI, conformément à "jamais de mot de passe
 * transmis" — voir ConsultantPortfolio.tsx/WorkspaceManager.tsx, qui
 * n'affichent plus que invitationSent/invitationSimulated). Un test
 * navigateur ne peut donc pas lire le jeton réellement généré par le
 * parcours applicatif (son empreinte seule est stockée, non réversible) :
 * ce helper révoque ce jeton et le remplace par un jeton dont le test
 * connaît la valeur en clair, haché exactement comme
 * lib/activation.ts#hashActivationToken, pour exercer la vraie route
 * /api/auth/activate et la vraie page /activate avec une ligne ActivationToken
 * réelle. Limite assumée (voir rapport final) : ne prouve pas le contenu de
 * l'e-mail réellement expédié par Resend en production, seulement le
 * mécanisme de jeton à usage unique lui-même.
 */
export async function captureActivationToken(email: string): Promise<string> {
  const user = await e2eDb.user.findUniqueOrThrow({ where: { email: email.toLowerCase().trim() } });
  await e2eDb.activationToken.updateMany({
    where: { userId: user.id, usedAt: null, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  await e2eDb.activationToken.create({
    data: { userId: user.id, tokenHash, expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) },
  });
  return token;
}

/**
 * Comme captureActivationToken, mais émet un jeton déjà expiré — pour tester
 * le rejet d'une invitation expirée (scénario T01) sans attendre 7 jours.
 */
export async function captureExpiredActivationToken(email: string): Promise<string> {
  const user = await e2eDb.user.findUniqueOrThrow({ where: { email: email.toLowerCase().trim() } });
  await e2eDb.activationToken.updateMany({
    where: { userId: user.id, usedAt: null, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  await e2eDb.activationToken.create({
    data: { userId: user.id, tokenHash, expiresAt: new Date(Date.now() - 60_000) },
  });
  return token;
}

/**
 * Recharge la page jusqu'à ce que le texte attendu apparaisse (ou que le
 * nombre d'essais soit épuisé). Nécessaire pour toute route API toute
 * nouvelle fraîchement ajoutée : le tout premier appel à une route encore
 * jamais sollicitée depuis le démarrage du process `next start` (que
 * Playwright relance pour chaque exécution de la suite) peut, de façon
 * ponctuelle, ne pas refléter immédiatement une écriture qui vient tout
 * juste d'être validée par une requête précédente — un artefact de
 * démarrage à froid côté connexion base de données, jamais observé une
 * fois la route "réchauffée". Un simple rechargement répété quelques fois
 * absorbe ce délai sans masquer une vraie régression (qui, elle, ne se
 * résorbe jamais après plusieurs tentatives).
 */
export async function reloadUntilVisible(page: Page, text: string, maxAttempts = 5): Promise<void> {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    await page.reload();
    const visible = await page.getByText(text).isVisible().catch(() => false);
    if (visible) return;
    await page.waitForTimeout(300);
  }
  // Dernière tentative : laisse l'assertion de l'appelant échouer avec un
  // message Playwright clair plutôt que de masquer silencieusement l'échec.
  await expect(page.getByText(text)).toBeVisible();
}

export async function cleanupOrgByName(orgNamePrefix: string): Promise<void> {
  const orgs = await e2eDb.organization.findMany({ where: { name: { startsWith: orgNamePrefix } } });
  for (const org of orgs) {
    await e2eDb.auditLog.deleteMany({ where: { organizationId: org.id } });
    await e2eDb.workerSkill.deleteMany({ where: { organizationId: org.id } });
    await e2eDb.jobRequirement.deleteMany({ where: { organizationId: org.id } });
    await e2eDb.skill.deleteMany({ where: { organizationId: org.id } });
    await e2eDb.subscription.deleteMany({ where: { organizationId: org.id } });
    // ActionPlan référence Risk sans cascade ; Risk/DUERP sans cascade vers
    // Organization : à supprimer explicitement avant l'organisation (la
    // table de jointure implicite DUERP↔Risk est, elle, nettoyée
    // automatiquement par Prisma dès que l'une des deux lignes disparaît).
    await e2eDb.actionPlan.deleteMany({ where: { organizationId: org.id } });
    await e2eDb.risk.deleteMany({ where: { organizationId: org.id } });
    await e2eDb.dUERP.deleteMany({ where: { organizationId: org.id } });
    // Investigation référence Incident (onDelete: Cascade, donc supprimée
    // automatiquement avec lui, mais on le fait explicitement pour rester
    // cohérent avec le reste de ce nettoyage) ; Incident référence
    // Organization sans cascade : à supprimer avant elle. ActionPlan,
    // seule autre table à référencer Incident, est déjà supprimé ci-dessus.
    await e2eDb.investigation.deleteMany({ where: { organizationId: org.id } });
    await e2eDb.incident.deleteMany({ where: { organizationId: org.id } });
    // Audit référence Site (siteId) et AuditProgram (programId) : à
    // supprimer avant eux/Organization. AuditProgram référence Organization
    // directement, donc après Audit mais toujours avant Organization.
    await e2eDb.audit.deleteMany({ where: { organizationId: org.id } });
    await e2eDb.auditProgram.deleteMany({ where: { organizationId: org.id } });
    // MetricSnapshot référence MetricDefinition : à supprimer avant elle.
    // ReportSchedule référence Organization directement (relation @unique).
    await e2eDb.metricSnapshot.deleteMany({ where: { organizationId: org.id } });
    await e2eDb.metricDefinition.deleteMany({ where: { organizationId: org.id } });
    await e2eDb.reportSchedule.deleteMany({ where: { organizationId: org.id } });
    // ProcessingActivity référence Organization directement : à supprimer
    // avant elle (pas de cascade déclarée sur cette relation). Son AIPD et
    // ses versions de consentement sont en cascade depuis ProcessingActivity
    // (et les enregistrements de consentement en cascade depuis leur
    // version), donc ils disparaissent automatiquement ici, avant la
    // suppression des utilisateurs plus bas (ConsentRecord→User est en
    // RESTRICT : l'ordre importe).
    await e2eDb.processingActivity.deleteMany({ where: { organizationId: org.id } });
    // SafetyObservation référence Organization directement (RESTRICT) : à
    // supprimer avant elle. Ses autres relations (Site, User, Incident)
    // sont en SET NULL, donc leur ordre de suppression respectif importe
    // peu ici.
    await e2eDb.safetyObservation.deleteMany({ where: { organizationId: org.id } });
    // ChemicalProduct référence Organization directement : à supprimer
    // avant elle. Ses enfants (SafetyDataSheet, ExposureAssessment,
    // SubstitutionReview) sont en cascade depuis ChemicalProduct, donc ils
    // disparaissent automatiquement ici.
    await e2eDb.chemicalProduct.deleteMany({ where: { organizationId: org.id } });
    // DataProposition référence DataExtract (RESTRICT implicite) : à
    // supprimer avant lui ; DataExtract référence DataSource : même
    // raisonnement. Les trois référencent aussi Organization directement.
    await e2eDb.dataProposition.deleteMany({ where: { organizationId: org.id } });
    await e2eDb.dataExtract.deleteMany({ where: { organizationId: org.id } });
    await e2eDb.dataSource.deleteMany({ where: { organizationId: org.id } });
    // Document référence Organization directement (pas de cascade) et se
    // référence lui-même (previousVersionId, pour l'historique de version) :
    // un seul deleteMany supprime tout le lot d'un coup, donc la contrainte
    // NO ACTION sur previousVersionId (vérifiée en fin d'instruction par
    // Postgres, pas ligne par ligne) ne bloque pas même si une version
    // référence une autre version supprimée dans le même appel.
    await e2eDb.document.deleteMany({ where: { organizationId: org.id } });
    // EPIItem et PeriodicVerification référencent Organization directement
    // (pas de cascade) : à supprimer avant elle. Leurs Evidence éventuelles
    // référencent l'EPI/la vérification sans cascade déclarée non plus,
    // donc à nettoyer en premier si elles existent.
    await e2eDb.evidence.deleteMany({ where: { OR: [{ epiItem: { organizationId: org.id } }, { verification: { organizationId: org.id } }] } });
    await e2eDb.ePIItem.deleteMany({ where: { organizationId: org.id } });
    await e2eDb.periodicVerification.deleteMany({ where: { organizationId: org.id } });
    // CCP et PRPo référencent HACCPPlan (pas de cascade déclarée) : à
    // supprimer avant lui, qui référence Organization directement.
    await e2eDb.cCP.deleteMany({ where: { plan: { organizationId: org.id } } });
    await e2eDb.pRPo.deleteMany({ where: { plan: { organizationId: org.id } } });
    await e2eDb.hACCPPlan.deleteMany({ where: { organizationId: org.id } });
    // WorkUnit référencé par Risk (déjà supprimé ci-dessus) et par Site :
    // à supprimer avant Site/Organization.
    await e2eDb.workUnit.deleteMany({ where: { organizationId: org.id } });
    await e2eDb.site.deleteMany({ where: { organizationId: org.id } });
    // ConsultantClientAccess référence Organization directement (pas de
    // cascade déclarée) : à supprimer avant elle. ActivationToken est en
    // cascade depuis User, donc nettoyé automatiquement par la suppression
    // des utilisateurs juste en dessous.
    await e2eDb.consultantClientAccess.deleteMany({ where: { organizationId: org.id } });
    await e2eDb.user.deleteMany({ where: { organizationId: org.id } });
    await e2eDb.organization.delete({ where: { id: org.id } });
  }
}
