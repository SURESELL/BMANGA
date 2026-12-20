# HANDOFF.md — reprise de session

Dernière session : nuit du 18 au 19/12/2026 — travail **autonome**
pendant que Bertrand dormait ("fais tout ce que tu peux en transversale
sans ma présence pendant 8 heures"). Quatre chantiers réalisés dans la
même nuit : PRE-F03 Safety (entité `Investigation`), le registre des
traitements RGPD (CORE-16..21), `SafetyObservation` (remontées terrain,
dernier manque de PRE-F03), puis AIPD + consentement versionné (derniers
manques sur CORE-16..21). **Mise à jour du 2026-12-19, après le réveil
de Bertrand** : les quatre scripts Neon ont été exécutés avec succès par
Bertrand (confirmé par capture d'écran) et le déploiement vers `main` a
été fait avec son autorisation explicite ("Oui, déploie maintenant") —
fast-forward `c456235..bf51301` sur `SURESELL/Preuvia-360`, confirmé sur
GitHub.

**Incident du 2026-12-20 (résolu)** : lors de sa première vérification
navigateur, Bertrand a trouvé `/gdpr/register` cassé en production
("Application error: a server-side exception has occurred"). Diagnostic
par lecture directe (lecture seule, via la chaîne de connexion déjà
partagée par Bertrand, avec son accord explicite pour l'accès réseau
nécessaire) de la structure réelle de la base Neon : **le 4e script
(`neon_migration_aipd_consent.sql`) n'avait en réalité jamais été
appliqué**, malgré un historique Neon qui donnait l'impression du
contraire — colonne `processing_activities.requiresAipd` et les 3
tables `data_protection_impact_assessments`/`consent_versions`/
`consent_records` absentes. Toute lecture de la liste des traitements
RGPD par Prisma plantait donc (colonne attendue par le schéma mais
inexistante en base). Bertrand a réexécuté le script, réellement cette
fois (vérifié par relecture directe de la base : les 3 tables et la
colonne existent désormais, migration bien enregistrée dans
`_prisma_migrations`). **Leçon retenue : l'historique de l'éditeur SQL
Neon peut laisser croire qu'un script a été exécuté alors qu'il ne l'a
pas été — toujours vérifier le résultat réel (navigateur ou requête
directe), pas seulement l'historique.**

**Seule action restante : la vérification en navigateur réel, en
production, des quatre fonctionnalités** — voir "⚠️ ACTION REQUISE"
ci-dessous, désormais réduite à cette seule étape (à refaire pour
`/gdpr/register` suite à l'incident ci-dessus). Lire ensuite
`docs/ETAT_PROJET.md` (court) puis `docs/AUDIT_PREUVIA_360_GAP_MATRIX.md`
(sections "5ter", "5quater", "5quinquies" et "5sexies") pour le détail.

Dépôt de référence : `SURESELL/Preuvia-360`, branche `main`, Vercel
`preuvia-360` → https://preuvia-360.vercel.app. Le dépôt `SURESELL/BMANGA`
reste synchronisé en miroir sur `claude/preuvia-duerp-saas-build-3h6emb`.

MFA (CORE-13), CAPA (PRE-F02), contrat de l'export (CDC V2.2), unités de
travail (DEC-09), PRE-F07 Audit et PRE-F17 `report_schedule` sont
confirmées fonctionnelles en production — plus aucune action en attente à
ces sujets. PRE-F03, `SafetyObservation`, le registre RGPD et l'AIPD +
consentement versionné sont codés, testés **et déployés** en production
depuis le 2026-12-19 ; reste uniquement leur vérification en navigateur
réel (voir ci-dessous) avant de les compter comme définitivement clos.

## ⚠️ ACTION REQUISE — vérification navigateur des quatre chantiers déployés le 2026-12-19

Pendant que Bertrand dormait, quatre chantiers ont été construits,
testés et poussés **uniquement sur la branche de développement**
`claude/preuvia-duerp-saas-build-3h6emb` du dépôt `SURESELL/BMANGA` par
prudence (schéma Prisma nécessitant des migrations Neon non encore
appliquées) :

1. **PRE-F03** : l'entité `Investigation` (enquête formelle sur un
   incident, cycle de vie `OPEN → IN_PROGRESS → COMPLETED → CLOSED`) —
   178/178 tests, build vert, 11/11 E2E Playwright.
2. **Registre RGPD** (CORE-16..21) : le modèle `ProcessingActivity`
   (registre des traitements art. 30, cycle `DRAFT → ACTIVE → ARCHIVED`,
   publication bloquée tant que les mentions obligatoires manquent),
   page `/gdpr/register` — 196/196 tests, build vert, 12/12 E2E
   Playwright.
3. **`SafetyObservation`** (dernier manque de PRE-F03) : remontée de
   terrain sans incident formel, signalement possible anonymement
   (identité jamais enregistrée en base dans ce cas), cycle `OPEN →
   REVIEWED → CLOSED` avec une branche `ESCALATED` qui crée un vrai
   `Incident` lié, page `/safety-observations` — 209/209 tests, build
   vert, 13/13 E2E Playwright.
4. **AIPD + consentement versionné** (derniers manques sur CORE-16..21) :
   `ProcessingActivity.requiresAipd` (indicateur manuel, décision
   juridique du client) bloque la publication tant qu'une
   `DataProtectionImpactAssessment` validée n'existe pas (cycle
   `DRAFT → VALIDATED`, définitif) ; `ConsentVersion`/`ConsentRecord`
   avec supersession automatique d'une version par la suivante sans
   effacer les consentements déjà donnés, don/révocation en
   libre-service par tout utilisateur authentifié, pages
   `/gdpr/register/[id]/aipd` et `/gdpr/register/[id]/consent` — 237/237
   tests, build vert, 14/14 E2E Playwright.

**Mise à jour du 2026-12-19** : les deux premières étapes prévues ici
sont désormais faites.

1. ~~Exécuter les quatre scripts dans l'éditeur SQL de Neon~~ — **fait**.
   Bertrand a exécuté `neon_migration_investigation.sql`,
   `neon_migration_gdpr.sql`, `neon_migration_safety_observation.sql`
   et `neon_migration_aipd_consent.sql` dans Neon → SQL Editor ; les
   quatre ont affiché "Statement executed successfully" avec COMMIT
   (confirmé par capture d'écran). Aucune table existante n'a été
   supprimée ou modifiée en type.
2. ~~Fusionner/déployer la branche vers `main`~~ — **fait**. Avec
   l'autorisation explicite de Bertrand ("Oui, déploie maintenant"), la
   branche `claude/preuvia-duerp-saas-build-3h6emb` a été poussée en
   fast-forward vers `SURESELL/Preuvia-360` / `main`
   (`c456235..bf51301`), confirmé sur GitHub. Vercel redéploie
   automatiquement.
3. **Reste à faire, par Bertrand** — vérifier dans le navigateur, en
   production (https://preuvia-360.vercel.app) :
   - Incidents : ouvrir un incident, démarrer une enquête, tenter de la
     terminer sans causes racines/conclusions (doit être refusé), les
     renseigner, terminer puis clôturer. Confirmer que l'incident passe
     bien en "En investigation".
   - RGPD : depuis `/gdpr/register`, créer un traitement, tenter de le
     publier incomplet (doit être refusé avec le message exact
     manquant), compléter les mentions obligatoires, publier, puis
     archiver. Confirmer qu'un traitement archivé ne propose plus aucune
     action de modification.
   - Remontées terrain : depuis `/safety-observations`, signaler une
     situation anonymement, la revoir avec un commentaire, puis
     l'escalader — confirmer qu'un vrai incident est créé et lié, et
     qu'une remontée escaladée ne propose plus aucune action.
   - AIPD/consentement : sur un traitement, cocher "nécessite une
     AIPD", vérifier que la publication est refusée tant qu'elle n'est
     pas validée, créer et valider l'AIPD depuis
     `/gdpr/register/[id]/aipd`, publier le traitement, puis depuis
     `/gdpr/register/[id]/consent` publier une version de consentement,
     donner son consentement, le révoquer, puis publier une seconde
     version et confirmer que la première passe bien en "Remplacée".
4. Une fois vérifié, mettre à jour `docs/ETAT_PROJET.md` et
   `docs/AUDIT_PREUVIA_360_GAP_MATRIX.md` pour marquer les quatre
   chantiers comme réellement clos (pas seulement déployés), puis
   reprendre le gap-matrix pour décider du chantier suivant — avec AIPD
   et consentement traités, il ne reste plus de candidat évident sur
   CORE-16..21 hors international (bloqué par DEC-06, non tranché), ni
   de nouveau module P2/P3 sans demande explicite de Bertrand.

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
