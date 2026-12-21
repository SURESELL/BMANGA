# HANDOFF.md — reprise de session

## ⚠️ ACTION REQUISE À TON RETOUR — Tranche P0 "droits et non-régression" (construite, pas déployée)

Suite à ton message "Reprends le développement actuel de PREUVIA 360" et à
la lecture intégrale de `PREUVIA_360_PROMPT_CLAUDE_CODE.md` +
`DUERP_2026_v2.pdf`, un audit en lecture seule a d'abord été produit
(`docs/AUDIT_PROMPT_CLAUDE_CODE_2026_12.md`), puis la tranche **P0 — droits
et non-régression** (§2 du prompt) a été construite, testée et poussée sur
la branche de développement (`claude/preuvia-duerp-saas-build-3h6emb`).
**Rien n'a touché `main`/Preuvia-360 ni la base Neon de production** —
discipline habituelle de ce projet.

Ce qui a été construit (détail dans `docs/AUDIT_PROMPT_CLAUDE_CODE_2026_12.md`
§2) :
1. **Mandats bornés par dates + granularité module/site** sur
   `ConsultantClientAccess` (`validUntil`, `allowedModules`, `allowedSiteIds`).
   Un mandat expiré est traité comme révoqué partout, sans supprimer
   l'historique du client.
2. **Fin du mot de passe temporaire affiché à l'écran**, remplacé par un
   lien d'activation à usage unique (e-mail via Resend, page `/activate`) —
   sur les trois parcours qui créaient un utilisateur (invitation interne,
   création de client par un cabinet, provisionnement d'un cabinet par le
   Super Admin).
3. **Filtres du tableau cabinet** (`/consultant`) : actions échues,
   renouvellements ≤30j, invitations en attente, dossiers incomplets.

Vérifications déjà faites ici, sans ta présence : `npx tsc --noEmit`,
`npx eslint . --max-warnings=0`, `npx vitest run` (277 tests, 0 régression),
`npm run build`, et la suite E2E Playwright complète (16 specs, dont le
nouveau `tests/e2e/consultant-rights.spec.ts`) rejouée avec succès sur une
base PostgreSQL locale jetable — jamais contre Neon.

**Trois choses à faire à ton retour, dans cet ordre :**
1. **Exécuter le script de migration Neon** préparé (et validé par rejeu
   complet de l'historique sur deux bases PostgreSQL jetables, jamais
   contre Neon) — demande-moi son contenu exact si tu ne le retrouves pas,
   je ne l'envoie jamais tout seul. Il ajoute 3 colonnes à
   `consultant_client_access` et crée la table `activation_tokens` ; aucune
   table existante n'est modifiée ni supprimée.
2. **Tester toi-même le parcours dans un navigateur** une fois la migration
   appliquée, idéalement d'abord sur la branche de développement avant
   toute fusion : créer un cabinet, créer un client depuis ce cabinet
   ("Préparer les accès" → récapitulatif → "Confirmer et envoyer"), suivre
   le lien d'activation reçu (simulé si `RESEND_API_KEY` n'est pas
   configuré en local), définir un mot de passe, se connecter.
3. **Me donner ton accord explicite avant toute fusion vers `main`** —
   comme toujours, je ne fusionne jamais tout seul.

---

## ✅ Module Chemical (PRE-F12) : clos et vérifié en production (2026-12-21)

Module **PRE-F12 Chemical — Risques chimiques et FDS** construit sur
demande explicite ("Module P2 et la suite. sans mon intervention car je
vais m'absenter" → choix "Chemical — Risques chimiques"), puis
entièrement vérifié de bout en bout :

1. Script `neon_migration_chemical.sql` exécuté par Bertrand dans Neon
   → SQL Editor, puis vérifié par lecture directe (lecture seule) de la
   base de production — les 4 tables et la ligne `_prisma_migrations`
   confirmées présentes (pas seulement l'historique de l'éditeur,
   leçon de l'incident du 2026-12-20 décrit plus bas).
2. Fusion de la branche de développement vers `main` (Preuvia-360)
   autorisée explicitement par Bertrand ("oui"), poussée
   (`bf51301..81308e8`), déploiement Vercel déclenché.
3. Vérification en navigateur réel sur `/chemical` par Bertrand :
   création d'un produit, dépôt FDS v1 puis v2 (v1 passée en
   "Remplacée"), évaluation d'exposition ajoutée, revue de substitution
   "Substitution planifiée" ajoutée (bouton "Marquer substitué" resté
   désactivé, confirmé), seconde revue concluant à "Substitué" ajoutée
   (bouton débloqué), clic réussi — produit passé au statut
   `SUBSTITUTED`.

Les quatre composants du module (inventaire, FDS versionnées,
évaluation d'exposition, verrou de substitution) sont confirmés
fonctionnels de bout en bout en production. **Chantier définitivement
clos.** Détail complet dans `docs/AUDIT_PREUVIA_360_GAP_MATRIX.md`
(§5septies).

---

Dernière session avant celle-ci : nuit du 18 au 19/12/2026 — travail **autonome**
pendant que Bertrand dormait ("fais tout ce que tu peux en transversale
sans ma présence pendant 8 heures"). Quatre chantiers réalisés dans la
même nuit : PRE-F03 Safety (entité `Investigation`), le registre des
traitements RGPD (CORE-16..21), `SafetyObservation` (remontées terrain,
dernier manque de PRE-F03), puis AIPD + consentement versionné (derniers
manques sur CORE-16..21). Les quatre scripts Neon ont été exécutés par
Bertrand, la branche de développement poussée vers `main` avec son
autorisation explicite ("Oui, déploie maintenant") le 2026-12-19
(fast-forward `c456235..bf51301` sur `SURESELL/Preuvia-360`), puis
**les quatre chantiers vérifiés en navigateur réel, en production, le
2026-12-20 — tous définitivement clos**. Détail dans
`docs/AUDIT_PREUVIA_360_GAP_MATRIX.md` (§5ter à §5sexies).

**Incident du 2026-12-20 (résolu)** : lors de la première vérification
navigateur, `/gdpr/register` était cassé en production ("Application
error: a server-side exception has occurred"). Diagnostic par lecture
directe (lecture seule, via la chaîne de connexion déjà partagée par
Bertrand, avec son accord explicite pour l'accès réseau nécessaire) de
la structure réelle de la base Neon : **le 4e script
(`neon_migration_aipd_consent.sql`) n'avait en réalité jamais été
appliqué**, malgré un historique Neon qui donnait l'impression du
contraire — colonne `processing_activities.requiresAipd` et les 3
tables `data_protection_impact_assessments`/`consent_versions`/
`consent_records` absentes. Toute lecture de la liste des traitements
RGPD par Prisma plantait donc (colonne attendue par le schéma mais
inexistante en base). Bertrand a réexécuté le script, réellement cette
fois (vérifié par relecture directe de la base), puis a refait et
terminé sa vérification navigateur avec succès. **Leçon retenue :
l'historique de l'éditeur SQL Neon peut laisser croire qu'un script a
été exécuté alors qu'il ne l'a pas été — toujours vérifier le résultat
réel (navigateur ou requête directe), pas seulement l'historique.**

Dépôt de référence : `SURESELL/Preuvia-360`, branche `main`, Vercel
`preuvia-360` → https://preuvia-360.vercel.app. Le dépôt `SURESELL/BMANGA`
reste synchronisé en miroir sur `claude/preuvia-duerp-saas-build-3h6emb`.

MFA (CORE-13), CAPA (PRE-F02), contrat de l'export (CDC V2.2), unités de
travail (DEC-09), PRE-F07 Audit, PRE-F17 `report_schedule`, PRE-F03
(`Investigation`/`SafetyObservation`), le registre RGPD, l'AIPD +
consentement versionné, et désormais **Chemical (PRE-F12)** sont tous
**confirmés fonctionnels en production** — plus aucune action en
attente sur ces sujets.

**Prochaine étape** : aucun chantier n'est autorisable sans une
nouvelle décision de Bertrand — pas de second module P2/P3 sans sa
demande explicite, international toujours bloqué par DEC-06 (non
tranché), Phase 7/IA toujours désactivée. En attendant son retour,
seules des tâches d'entretien sans risque (documentation, vérifications
locales) sont poursuivies, par souci d'économie de budget.

## PRE-F17 `report_schedule` : clos, y compris côté exploitation (2026-12-18)

Les deux actions qui restaient (script SQL Neon, variables Vercel) ont
été faites par Bertrand et vérifiées en conditions réelles :

- Script `neon_migration_report_schedule.sql` exécuté dans Neon (table
  `report_schedules` créée, aucune autre table touchée).
- `CRON_SECRET`, `RESEND_API_KEY` et `EMAIL_FROM` configurées sur Vercel
  (projet `preuvia-360` → Settings → Environment Variables), puis
  redéployé.
- Bertrand avait déjà acheté le domaine `preuvia360.com` directement via
  Vercel (DNS géré dans l'éditeur de domaine Vercel, pas dans les
  variables d'environnement du projet). Il l'a vérifié dans Resend
  (DKIM/SPF/DMARC) pour envoyer depuis `@preuvia360.com` plutôt que depuis
  le domaine de test `onboarding@resend.dev`.
- Destinataire configuré et envoi activé depuis `/analytics`.
- Tâche planifiée déclenchée manuellement en production pour valider
  l'envoi réel (pas un test local, pas une simulation) :
  `{"results":[{"organizationId":"cmxst0saa0001yxqshw0y6ih5","recipients":1,"sent":1,"simulated":0,"failed":0}]}`.
  Bertrand a confirmé avoir reçu l'e-mail "Rapport mensuel PREUVIA DUERP".

Aucune action en attente sur ce chantier.

## Ce chantier : PRE-F17 Analytics — envoi mensuel automatisé (`report_schedule`)

Dernier manque identifié sur le module Analytics (PRE-F09 Skills, CAPA,
MFA, contrat d'export et unités de travail déjà clos ; PRE-F07 Audit clos
juste avant celui-ci dans cette même session) : les métriques standard
(`MetricDefinition`/`MetricSnapshot`, déjà versionnées et protégées par
un masquage des petits effectifs) n'étaient jamais envoyées
automatiquement — seul un clic manuel sur "Figer un instantané du mois"
dans `/analytics` les calculait.

**Choix de conception assumés** :

- Un calendrier par organisation (MVP), pas plusieurs destinataires par
  catégorie de métrique — cohérent avec le niveau d'usage actuel.
- La tâche planifiée Vercel Cron tourne **quotidiennement**, pas
  seulement le 1er du mois : `runDueReportSchedules` est idempotente par
  période (elle ne renvoie jamais deux fois le même rapport une fois
  réussi), ce qui transforme cette fréquence quotidienne en filet de
  sécurité automatique — si l'envoi échoue un jour (panne Resend, etc.),
  il est retenté le lendemain sans intervention.
- Si au moins un destinataire échoue, la période n'est **pas** marquée
  envoyée : tous les destinataires sont retentés au prochain passage,
  plutôt que de risquer qu'un destinataire ne reçoive jamais son rapport.

## Fichiers créés/modifiés cette session (PRE-F17, après la clôture de PRE-F07)

- `prisma/schema.prisma` + migration `20261218223922_p1_analytics_report_schedule`
  — nouveau modèle `ReportSchedule` (purement additif, aucune colonne
  existante touchée).
- `lib/metrics.ts` — nouvelle fonction exportée `computeAndPersistSnapshots`
  qui factorise la logique déjà existante de calcul/verrouillage des
  instantanés (identique au comportement précédent, juste partagée).
- `app/api/analytics/snapshot/route.ts` — simplifiée pour appeler
  `computeAndPersistSnapshots` au lieu de dupliquer sa logique ; réponse
  HTTP inchangée.
- `lib/analytics-report.ts` (nouveau) — `buildReportEmailHtml` (jamais de
  valeur devinée pour un effectif masqué) et `runDueReportSchedules`
  (idempotence par période, décrite ci-dessus).
- `app/api/cron/analytics-reports/route.ts` (nouveau) — tâche planifiée,
  protégée par `CRON_SECRET`.
- `app/api/analytics/report-schedule/route.ts` (nouveau) — GET/PUT pour
  lire/modifier le calendrier de l'organisation (réservé aux comptes
  ORG_ADMIN, module `analytics`/action `update`).
- `app/(dashboard)/analytics/ReportScheduleForm.tsx` (nouveau) + intégration
  dans `app/(dashboard)/analytics/page.tsx` — ajout/retrait de
  destinataires, activation, affichage du dernier envoi.
- `vercel.json` (nouveau) — déclare la tâche planifiée quotidienne
  (`0 6 * * *`, 6h UTC).
- `.env.example` — ajout de `CRON_SECRET` (documentation).
- `tests/e2e/helpers.ts` — bug de nettoyage trouvé et corrigé (même
  classe que celui trouvé pour `Audit` à la passe précédente) :
  `cleanupOrgByName` ne supprimait ni `MetricSnapshot`/`MetricDefinition`
  ni `ReportSchedule` avant l'organisation.
- `tests/unit/analytics-report.test.ts` (nouveau, 5 tests) — composition
  de l'e-mail, effectifs masqués jamais remplacés par une valeur devinée.
- `tests/integration/analytics-report-schedule.test.ts` (nouveau, 5 tests)
  — calendrier inactif ignoré, aucun destinataire = rien envoyé,
  idempotence par période.
- `tests/e2e/report-schedule.spec.ts` (nouveau) — navigateur réel :
  configuration depuis `/analytics`, persistance après rechargement, la
  tâche planifiée refuse tout appel sans `CRON_SECRET` valide (401 sans
  en-tête, 401 avec un mauvais secret, 200 avec le bon), idempotence
  vérifiée sur un second appel.

## Tests réellement exécutés et résultats

- `npx tsc --noEmit` → 0 erreur.
- `npx eslint . --max-warnings=0` → 0 avertissement.
- `npx audit-ci --config ./audit-ci.jsonc` → passé (seule exception :
  zod, déjà documentée et différée, voir DEC-03).
- `npx vitest run` → **163/163 tests passants** (153 + 10 nouveaux).
- `npm run build` → build production vert.
- `npx playwright test` (navigateur Chromium réel) → **10/10 tests E2E
  passants**, y compris le nouveau scénario `report_schedule`.
- Migration testée par rejeu complet des 18 migrations sur une base
  Postgres jetable (`preuvia_replay_test`), puis le script SQL destiné à
  Neon appliqué tel quel sur cette même base : `prisma migrate status`
  confirme ensuite « up to date » — aucune surprise attendue côté
  Bertrand.
- Poussé sur `main` (BMANGA et Preuvia-360) ; Vercel redéploie
  automatiquement depuis Preuvia-360.

## Anomalies et blocages

Aucun blocage technique côté code. Blocage opérationnel attendu et décrit
en haut de ce fichier (script SQL + deux variables Vercel) — sans lui, le
code est fonctionnel mais invisible en production (aucune tâche
planifiée ne s'exécute, aucun e-mail n'est réellement délivré).

## Coûts engagés et prévisionnels

Aucune nouvelle dépendance de code ajoutée. **Coût potentiel nouveau** :
un compte Resend (email) est nécessaire pour un envoi réel — vérifier le
coût de son offre gratuite/payante selon le volume d'organisations avant
d'activer largement cette fonctionnalité pour plusieurs clients.

## Décisions en attente de Bertrand

| ID | Problème | Options | Recommandation | Coût | Risques | Retour arrière |
|---|---|---|---|---|---|---|
| ~~DEC-11~~ | ~~`CRON_SECRET`/`RESEND_API_KEY` pas encore configurées sur Vercel~~ | **Clos** : configuré, domaine `preuvia360.com` vérifié dans Resend, envoi réel confirmé par Bertrand (e-mail reçu) | — | — | — | — |
| DEC-03 | `zod` v3→v4 (vulnérabilité haute, migration cassante) | Différé, voir `audit-ci.jsonc` | Toujours différé | 0 € direct, plusieurs heures si migré | Dette de sécurité mineure | Oui |
| DEC-05 | Produit IONOS (preuvia-qhse.com, React/Vite) vs version Next.js | Abandon implicite de l'IONOS déjà acté en pratique | Confirmer explicitement | Coût hébergement IONOS à vérifier | Confusion commerciale si coexistence publique | Oui |
| DEC-06 | Décisions business du gap-matrix §5 (entité juridique, hébergement données, budget, SLA, archivage, support) | Voir `docs/AUDIT_PREUVIA_360_GAP_MATRIX.md` §5 | — | Variable | Bloque le travail international (INT-xx) | Variable |

## Prochain jalon

PRE-F17 clos de bout en bout. Reprendre le gap-matrix pour choisir le
prochain chantier. Candidats déjà identifiés : PRE-F03 Safety (entité
d'enquête dédiée au lieu d'un simple champ texte), ou le registre RGPD
formel (CORE-16..21).
