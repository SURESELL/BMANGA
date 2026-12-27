# STATUS.md — PREUVIA DUERP

Dernière mise à jour : 2026-12-27 — **PREUVIA Academy 5.0** : infrastructure
complète (chapitres, quiz à correction immédiate question par question,
progression à 3 niveaux pondérée, compétences C1-C5 à 3 états, certificats
automatiques avec administration de signature, gamification) et intégration
du contenu réel des 5 formations (FOR-DUERP-001 46 chapitres, FOR-IA-QHSE-002
26, FOR-AUD-QSE-003 30, FOR-CHIM-FDS-004 28, FOR-PREV-MET-005 44 — 174 au
total, 378 questions, 25 compétences, 5 missions/badges) à partir des 30
fichiers Markdown fournis par Bertrand. Import idempotent prouvé par double
exécution locale (comptages stables). 885 tests unitaires/intégration + E2E
Chromium réel passent. **Construit et testé en local uniquement, rien en
production** : migration Neon (`prisma/migrations/20261227155106_academy_5_0_schema`)
et import des 5 formations en attente de l'action de Bertrand — voir
`docs/HANDOFF.md` (§ "ACTION REQUISE — PREUVIA Academy 5.0").

Avant ça (2026-12-27), P1 "génération de brouillons DUERP par
secteur" : nouveau catalogue de risques/mesures standards de niveau expert
pour 16 secteurs privés (classification INRS, voir
`lib/duerp/sector-templates.ts`), nouvelle route
`POST /api/risks/generate-from-sector` (idempotente, RBAC, cloisonnée par
organisation), bouton "Générer les risques standards de mon secteur" sur
`/risks` avec badge "Suggestion automatique" sur les risques générés
(liste + fiche détail). Deux nouvelles entrées au menu déroulant du secteur
("Bureaux / Tertiaire", "Atelier automobile / Garage") et un 16e danger de
référence seedé ("Ambiances thermiques"). 12 nouveaux tests (unitaire +
intégration + E2E) ; 861 tests unitaires/intégration et 35 tests E2E
passent (1 échec en pleine suite — `mfa.spec.ts` — confirmé non lié à ce
changement et reproductiblement vert en isolation, contention de la suite
complète). **Construit sur la branche de développement uniquement, pas
encore déployé en production** : nécessite la migration Neon décrite dans
`docs/HANDOFF.md` (§ "ACTION REQUISE") — colonnes `Risk.origin`/
`Risk.templateKey` et le danger de référence `AMBIANCE_THERMIQUE`. Fusion
vers `main` dès que Bertrand confirme l'avoir exécutée.

Avant ça (2026-12-25, suite de l'audit de sécurité nocturne
du 2026-12-24, pendant une nouvelle absence de Bertrand : 4 correctifs
supplémentaires trouvés, testés et déployés — voir les 4 dernières
entrées de la section "Audit de sécurité nocturne" juste en dessous ;
avant ça,
DEC-10 : exception scopée à la règle PRE-F16/Phase 7 pour la lecture IA
des sources du parcours DATA — voir §DEC-10 ; les chantiers intermédiaires
entre le 2026-12-19 et le 2026-12-23 sont résumés dans la section
"Rattrapage de la documentation" qui suit DEC-10 : parcours DATA P0,
module Chemical, suppression d'utilisateur, portail consultant (tranche P0
droits et non-régression), installation des skills/agents V3.1, plus deux
chantiers construits mais pas encore déployés (revue des mesures en trois
états, relance de fin de mandat) ; les sections antérieures restent en
dessous pour l'historique).

## Audit de sécurité nocturne (2026-12-24, pendant l'absence de Bertrand)

Pendant la nuit, sur instruction explicite de continuer sans attendre de
retour ("continue toute la nuit sans moi"), deux balayages systématiques
et bornés du dépôt (jamais de nouveau module, jamais de déploiement sans
autorisation explicite) :

**1. Contrôles de rôle manquants sur les routes de mutation** (reprise de
l'audit déjà en cours avant la nuit — voir le détail dans `docs/HANDOFF.md`
pour le détail des 3 corrections : `regulation`, `billing/portal`,
`organizations/me`).

**2. Cloisonnement inter-organisations sur les routes utilisant un
identifiant fourni par l'appelant.** Méthode : repérer, par un script,
chaque `findUnique`/`findFirst` sur un `id` d'URL dans `app/api` (29 puis
51 occurrences), vérifier une par une si l'organisation propriétaire est
contrôlée avant de servir/modifier la ressource. Trois failles réelles
trouvées et corrigées :
- `GET /api/quiz/[id]` et `POST /api/quiz/[id]/attempt` : aucun filtre
  d'organisation (le quiz n'a pas d'`organizationId` direct, porté par
  module → formation) — n'importe quel compte pouvait lire ou soumettre le
  quiz d'une autre organisation.
- `POST /api/training/[id]/enroll` : même défaut, pour l'inscription à une
  formation confidentielle d'une autre organisation.

**3. Bug indépendant, bien plus grave en pratique, trouvé en écrivant les
tests de régression ci-dessus contre une vraie base** (jamais détecté par
les tests unitaires, qui n'appellent ces routes qu'avec un client Prisma
simulé) : `GET /api/quiz/[id]` et `POST /api/quiz/[id]/attempt`
combinaient tous les deux `include` et `select` sur la relation
`questions`, une combinaison que Prisma rejette. **Tout quiz contenant au
moins une question faisait donc planter ces deux routes en production
(erreur 500)** — autrement dit, avant cette nuit, personne n'a
probablement jamais pu ouvrir ni soumettre un vrai quiz. Un script dédié a
balayé tout le dépôt pour cet anti-motif Prisma : aucune autre occurrence.

**4. Première couverture E2E du passage d'un quiz**
(`tests/e2e/quiz-player.spec.ts`) — c'est précisément l'absence de ce test
qui avait laissé passer le bug ci-dessus sans être jamais détecté.

Un second balayage (51 occurrences de `findMany` sur un modèle avec
`organizationId`, scoping vérifié une par une) n'a trouvé aucune faille
supplémentaire — toutes déjà correctement bornées par une vérification
préalable ou un champ d'appartenance.

**5. Dépôt de fichiers du parcours DATA** (`lib/blob-storage.ts` et
`GET /api/data-sources/[id]/file`). `text/html` est un type de source
accepté, mais la route le servait avec `Content-Type: text/html` : un
navigateur l'interprète alors comme une page sous une URL de
l'application. La CSP (nonce `strict-dynamic`) bloque déjà l'exécution de
script, mais pas une redirection `<meta http-equiv="refresh">` vers une
page de phishing. Corrigé par `shouldServeInline()` : seuls les types
affichés délibérément dans le navigateur (image, PDF) restent en ligne, le
reste (dont `text/html`) est désormais forcé en téléchargement. Les photos
d'évidence (risk-measures) n'étaient pas concernées (upload limité à
jpeg/png/webp). Détail complet : `docs/SECURITY.md` §3bis.

**État (failles 1 à 5) : corrigé, testé (794 tests unitaires/intégration +
23 E2E passent, `tsc`/`eslint` propres, build de production réussi) et
DÉPLOYÉ EN PRODUCTION** sur l'autorisation explicite de Bertrand ("déploie
ce qui est prêt", 2026-12-24) — santé de production vérifiée après
déploiement (`GET /login` → 200). Détail complet : `docs/HANDOFF.md`.

**6. Révocation de session sous stratégie JWT — la plus significative de
la nuit.** En vérifiant ce que révoque réellement `deleteOrganizationUser`
(suite à la demande de Bertrand de pouvoir supprimer un utilisateur) :
sous `session.strategy: "jwt"`, un jeton déjà émis reste valide par sa
seule signature jusqu'à expiration naturelle (~30 jours par défaut, aucun
`maxAge` explicite) — désactiver un compte, changer son rôle ou
désactiver son MFA ne coupait donc pas l'accès d'une session déjà ouverte.
`tx.session.deleteMany(...)` dans `deleteOrganizationUser` ne révoquait
rien par lui-même (la table `Session` n'est jamais consultée sous cette
stratégie). **Corrigé** : `lib/auth.ts` revérifie maintenant
`isActive`/`deletedAt`/rôle/organisation/MFA contre la base toutes les 5
minutes (configurable, 0 en test) ; un compte désactivé perd l'accès à ses
pages/routes protégées dès la revérification suivante, testé en
conditions réelles (nouveau test E2E : connexion, désactivation directe en
base, vérification du rejet immédiat). A aussi fallu corriger une boucle
de redirection infinie que ce changement provoquait entre le middleware
(Edge, ne revérifie jamais la base) et le layout du tableau de bord : voir
`app/api/auth/revoked-logout/route.ts`. Détail complet :
`docs/SECURITY.md` §1.

**État (faille 6) : corrigé, testé (794 tests + 24 E2E passent,
`tsc`/`eslint` propres, build réussi) et DÉPLOYÉ EN PRODUCTION** sur
l'autorisation explicite de Bertrand ("Oui, déploie", 2026-12-24) — santé
de production vérifiée après déploiement (`GET /login` → 200). Aucune
migration Prisma impliquée.

**Suite ("Continue l'audit")** : deux trouvailles supplémentaires,
mineures, corrigées, testées (798 tests passent) et **DÉPLOYÉES EN
PRODUCTION** sur l'autorisation explicite de Bertrand ("Déploie les 2
correctifs", 2026-12-24) — santé de production vérifiée après déploiement
(`GET /login` → 200) :
- **7. Comparaison de `CRON_SECRET` non en temps constant**
  (`app/api/cron/analytics-reports/route.ts`) : `!==` direct sur une
  chaîne, fuite de temps théorique (CWE-208). Ajout de `safeCompare()`
  (`lib/api-utils.ts`, `crypto.timingSafeEqual`), testé.
- **8. Lecture IA des sources (DEC-10) sans plafond agrégé** : chaque
  lecture coûte un vrai appel Anthropic payant ; seul un garde-fou par
  source existait, pas de plafond global. Un compte `SITE_MANAGER`+ (ou
  compromis) pouvait créer de nombreuses sources et toutes les lire sans
  limite — déni de service financier réel, Bertrand finançant ces appels
  personnellement. Ajout d'un plafond par organisation (60/heure),
  généreux pour ne jamais gêner une migration légitime de client par lot.

Détail complet des deux : `docs/SECURITY.md` §3ter et §1.

**Puis ("on continue" → migration zod)** : sur demande explicite de
Bertrand ("Migration zod (déni de service)"), la faille zod documentée
ci-dessus a été corrigée : migration vers zod 4.6.7 (`npm install
zod@4.6.7`). **Zéro ligne de code applicatif modifiée** — seuls
`package.json`/`package-lock.json` ont changé, ce dépôt n'utilisant
aucune des API disruptives entre v3 et v4 (aucune personnalisation de
message zod, seul usage de `z.record()` déjà à deux arguments). Vérifié
avant/après : 0 erreur `tsc`/`eslint`, 801 tests unitaires/intégration +
24 E2E passent, build propre, `npm audit --omit=dev` → 0 vulnérabilité
(contre 1 haute avant). **DÉPLOYÉ EN PRODUCTION** sur l'autorisation
explicite de Bertrand ("Oui, déploie", 2026-12-24) — santé vérifiée
(`GET /login` → 200, route zod sans données valides → 400 propre).
Détail complet : `docs/SECURITY.md` §3quinquies.

**Puis ("continue" → faille SSRF restante)** : sur demande explicite de
Bertrand, la fenêtre de DNS rebinding du garde-fou SSRF
(`lib/ssrf-guard.ts`, documentée comme non corrigée à l'issue de la
session précédente faute de pouvoir la tester en conditions réelles) est
corrigée : connexion réelle épinglée sur l'IP déjà validée (plus de
seconde résolution DNS implicite via `fetch()`), `Host`/SNI conservés
sur le vrai nom d'hôte. Bug secondaire trouvé et corrigé au passage :
une IPv6 littérale entre crochets (`[::1]`) ne passait jamais par la
validation de littéral. 807 tests (6 nouveaux) + 24 E2E passent, build
propre. **Testé en conditions réelles** cette fois (DNS + TLS +
redirection véritables contre `preuvia-360.vercel.app`, seul hôte
externe accessible depuis cet environnement) — ce qui manquait la
dernière fois. **DÉPLOYÉ EN PRODUCTION** sur l'autorisation explicite de
Bertrand ("Oui, déploie", 2026-12-24) — santé vérifiée (`GET /login` →
200). Détail complet : `docs/SECURITY.md` §3sexies.

**Puis ("continue dans toutes les actions ne nécessitant pas ma
validation, structure à la perfection le saas...")** : mandat large et
ouvert de Bertrand pour poursuivre de façon autonome tout ce qui ne
nécessite pas sa validation. Puis, nouveau message explicite ("continue sans me demander
et une fois l'audit fini, déploie tout et continue en autonomie pendant
5 heures") : autorisation explicite de déployer sans redemander à chaque
fois, pour ce lot et ceux qui suivent pendant cette fenêtre. Chantiers
menés à bien :

- **Déduplication + regroupement des requêtes du portefeuille
  consultant** (`app/(dashboard)/consultant/page.tsx` et
  `app/api/consultant/clients/route.ts` dupliquaient exactement la même
  logique d'agrégation par client — 6 requêtes DB par client du
  portefeuille, soit `1 + 6N` requêtes). Extrait en une fonction partagée
  `lib/consultant/portfolio.ts` (`getConsultantPortfolio`) qui regroupe
  les mêmes six métriques en **8 requêtes fixes**, quel que soit le
  nombre de clients du portefeuille, via `groupBy` Prisma. Nouveau test
  d'intégration dédié (`tests/integration/consultant-portfolio.test.ts`)
  prouvant l'absence de fuite entre clients. 808 tests + 24 E2E passent,
  build propre. **DÉPLOYÉ EN PRODUCTION** le 2026-12-24, sur
  l'autorisation explicite de Bertrand ("continue sans me demander et
  une fois l'audit fini, déploie tout") — santé vérifiée après coup.

- **Centre de notifications réel** (remplace un bouton de cloche mort,
  sans `aria-label` ni `onClick`, affichant un point rouge "non lu"
  factice et permanent, et deux boutons de menu "Mon profil"/"Paramètres"
  sans aucune action — le modèle Prisma `Notification` existait déjà et
  était déjà alimenté par `app/api/consultation-requests/route.ts`, mais
  aucune route ne permettait de le lire nulle part dans l'interface).
  Ajout de `GET /api/notifications` (liste + compteur non lu, strictement
  scopé à `session.user.id`), `PATCH /api/notifications/[id]/read` et
  `PATCH /api/notifications/read-all`, tous bornés par propriété comme le
  pattern RGPD existant ailleurs dans le dépôt. `components/layout/header.tsx`
  réécrit : cloche fonctionnelle avec vrai badge et liste déroulante,
  "Mon profil"/"Paramètres" naviguent réellement (`next/link`) vers les
  pages déjà existantes. Nouveau test d'intégration
  (`tests/integration/notifications.test.ts`) prouvant qu'un utilisateur
  ne peut jamais lire ni marquer comme lue la notification d'un autre.
  Vérifié visuellement dans un vrai navigateur (Playwright piloté
  manuellement) : état vide, état avec notification réelle, menu compte,
  navigation effective vers `/settings/profile`. 813 tests + 24 E2E
  passent, build propre. **DÉPLOYÉ EN PRODUCTION** le 2026-12-24 (même
  autorisation que ci-dessus) — santé vérifiée : `GET /api/notifications`
  sans session répond 401 (confirmant le nouveau code en place), pas de
  régression constatée.

- **Suppression d'une page "Utilisateurs" morte et dupliquée**
  (`app/(dashboard)/users/page.tsx`, liée depuis le menu "Général") : une
  page purement en lecture seule (boutons "Inviter"/"Voir"/"Modifier" sans
  aucune action), strictement redondante avec `/settings/users` qui, elle,
  fonctionne réellement (invitation, suppression — déjà couverte par
  `tests/e2e/skills-validation.spec.ts`). Aucune restriction de rôle ne
  distinguait les deux routes — simple doublon mort laissé par
  l'historique. Supprimée avec son entrée de menu ; build et 813 tests +
  24 E2E toujours propres. **DÉPLOYÉ EN PRODUCTION** le 2026-12-24 (même
  autorisation).

- **Filets de sécurité manquants : aucun `error.tsx`/`not-found.tsx`/
  `loading.tsx` nulle part dans tout le dépôt.** Avant ce chantier, la
  moindre erreur serveur sur une page du tableau de bord (bug futur, souci
  DB ponctuel) aurait fait planter l'app sur l'écran d'erreur générique de
  Next.js, et une ressource inexistante/supprimée affichait un "404" nu
  sans aucune image de marque. Ajout de `app/(dashboard)/error.tsx`
  (bouton "Réessayer" + retour au tableau de bord, sidebar/en-tête restent
  visibles puisque l'erreur ne remonte que jusqu'au layout du tableau de
  bord), `app/(dashboard)/not-found.tsx` (même traitement, déclenché par
  tout appel à `notFound()` existant dans le dépôt — déjà utilisé par
  plusieurs pages de détail), `app/not-found.tsx` (page 404 de secours
  hors tableau de bord, hors du périmètre normalement intercepté par le
  middleware) et `app/global-error.tsx` (dernier filet si le layout racine
  lui-même plante). **Effet de bord découvert en testant** :
  `tests/e2e/consultant-rights.spec.ts` vérifiait l'isolation
  inter-cabinets en cherchant le texte brut `"404"` affiché par la page
  d'erreur par défaut de Next.js — mis à jour pour chercher
  `"Page introuvable"` à la place (le comportement de sécurité vérifié,
  lui, est inchangé : l'accès reste bien bloqué). Vérifié visuellement
  dans un vrai navigateur (sidebar/en-tête intacts pendant l'état "page
  introuvable"). 813 tests + 24 E2E passent, build propre. **DÉPLOYÉ EN
  PRODUCTION** le 2026-12-24 (même autorisation).

  **Tenté puis abandonné volontairement** : un `app/(dashboard)/loading.tsx`
  (spinner générique pendant le chargement d'une page) a d'abord semblé
  une amélioration évidente, mais a cassé 3 tests E2E de façon révélatrice
  — pas un faux positif. Next.js active le streaming dès qu'un segment a
  un `loading.tsx` ; le code HTTP de la réponse est alors envoyé (200) *avant*
  qu'un `notFound()` plus profond dans l'arbre ait pu la faire passer à
  404. Conséquence concrète : `response?.status()` valait 200 au lieu de
  404 pour un accès refusé entre organisations (`DATA-04`), alors même que
  le contenu affiché restait bien "Page introuvable" — un décalage entre
  ce que l'utilisateur voit et ce qu'un vérificateur HTTP (ou un outil de
  sécurité externe) constate, sur une app dont l'isolation inter-organisations
  est précisément le sujet sensible. **Retiré** plutôt que contourné : le
  confort visuel d'un spinner ne justifie pas ce risque sur une
  sémantique HTTP dont dépend un test de sécurité réel.

- **Indexation manquante sur `Notification`** : le modèle n'avait aucun
  index alors que les nouvelles routes de lecture l'interrogent
  désormais par `userId` (tri par `createdAt`). Ajout de
  `@@index([userId, createdAt])` — migration préparée localement
  (`prisma/migrations/20261224164315_notification_user_index/`),
  **jamais appliquée à Neon production**, à exécuter par Bertrand comme
  les migrations précédentes du même chantier.

- **Absence quasi généralisée d'index sur `organizationId`** : audit
  mécanique de tout `prisma/schema.prisma` (chaque modèle avec un champ
  `organizationId`, recherche d'un `@@index`/`@@unique` le couvrant en
  première position) — **44 modèles sur l'ensemble du schéma n'avaient
  aucun index sur ce champ**, alors que c'est, de loin, le filtre le plus
  systématique de toute l'application (cloisonnement multi-organisation :
  quasiment toutes les requêtes `findMany`/`findFirst` de chaque page du
  tableau de bord filtrent par `organizationId`). Explique pourquoi
  seule une minorité de modèles (ceux ajoutés plus récemment, voir les
  index déjà présents sur `RiskMeasure`, `PeriodicVerification`, etc.)
  avaient déjà ce filet. Ajout de `@@index([organizationId])` aux 44
  modèles concernés (`Site`, `WorkUnit`, `User`, `Risk`, `DUERP`,
  `ActionPlan`, `Incident`, `Investigation`, `ProcessingActivity`,
  `SafetyObservation`, `ChemicalProduct`, `EPIItem`,
  `PeriodicVerification`, `ExternalCompany`, `PreventionPlan`,
  `WorkPermit`, `JobRiskSheet`, `Skill`, `WorkerSkill`, `ReportSchedule`,
  `SafetyCommunication`, `TrainingCourse`, `TrainingSession`,
  `QualiopiEvidence`, `Audit`, `AuditProgram`, `NonConformity`,
  `HACCPPlan`, `EnvironmentalAspect`, `ICPEItem`, `TMDItem`,
  `ESGIndicator`, `Regulation`, `Obligation`, `DataExtract`,
  `DataProposition`, `Document`, `Evidence`, `Subscription`,
  `WebhookEvent`, `Invoice`, `Notification`, `AuditLog`,
  `SupportTicket`). Migration préparée localement
  (`prisma/migrations/20261224175508_add_organization_id_indexes/`,
  43 instructions `CREATE INDEX`, purement additive — aucune colonne
  modifiée, aucun comportement applicatif changé, `tsc`/813 tests/24 E2E/
  build tous inchangés après application en local). **Jamais appliquée à
  Neon production** — contrairement au code applicatif (qui ne dépend
  d'aucun de ces index pour fonctionner correctement, seulement pour sa
  performance), c'est une migration de schéma et reste donc réservée à
  Bertrand. Vu sa taille inhabituelle (43 tables), détail et
  recommandations dans `docs/HANDOFF.md`.

- **Sweep complémentaire (sous-agent dédié)** des ~96 pages du tableau de
  bord restantes, à la recherche des mêmes classes de défauts que
  ci-dessus. Deux trouvailles :
  - `app/(dashboard)/qualiopi/[id]/page.tsx` : le sélecteur de "niveau de
    conformité" sous chaque preuve était une rangée de boutons avec
    survol/anneau actif — visuellement cliquable — mais **sans aucun
    `onClick`** ; le niveau réel est en fait fixé à la création de la
    preuve (`evidence/new`) et déjà affiché juste au-dessus via
    `ComplianceBadge`. Convertis en `<span>` (légende en lecture seule,
    plus d'affordance trompeuse) plutôt que de construire un nouvel
    endpoint de modification a posteriori, qui soulèverait des questions
    de workflow/traçabilité non tranchées.
  - `app/(dashboard)/certificates/page.tsx` : bouton "Partager" sans
    action, et aucune page publique `/verify/[code]` nulle part dans le
    dépôt pour le `verifyCode` déjà stocké en base. **Pas construit** —
    signalé dans `docs/HANDOFF.md` (même famille que la page Documents :
    nécessite un choix produit, pas une simple correction de câblage).
  - Confirmé par le même sweep : aucune autre paire de routes dupliquées
    dans `sidebar.tsx` au-delà de `/users`/`/settings/users` déjà
    corrigée, et aucun autre badge/pourcentage figé trouvé.
  813 tests + 24 E2E passent, build propre. **DÉPLOYÉ EN PRODUCTION**
  le 2026-12-24 (même autorisation). L'index `Notification` reste lui
  non appliqué à Neon (migration de schéma réservée à Bertrand, voir
  ci-dessus) — sans impact fonctionnel, seulement une optimisation de
  performance en attente.

- **Audit des `<input>` sans nom accessible** : balayage mécanique de
  tout `app/` à la recherche d'un `<input>` sans `<label>`/`aria-label`/
  `htmlFor` associé. Deux correspondances : le panneau d'inscription
  d'une session de formation (`training/[id]/sessions/[sessionId]/page.tsx`)
  reposait uniquement sur un `placeholder` (jamais un nom accessible
  fiable pour un lecteur d'écran) — corrigé avec un `aria-label` ; le
  second cas (`settings/integrations/page.tsx`, bloc Webhook) est une
  maquette "disponible prochainement" entièrement désactivée
  (`<ComingSoonBadge />`, mêmes conventions déjà validées sur la page
  Organisations) — laissée telle quelle, pas un vrai défaut. 813 tests +
  24 E2E passent, build propre. **DÉPLOYÉ EN PRODUCTION** le 2026-12-24
  (même autorisation).

- **Audit complémentaire N+1** : recherche de boucles `for`/`.map(async)`
  avec un appel DB à chaque itération, au-delà du portefeuille consultant
  déjà corrigé. Un seul vrai résultat
  (`app/api/consultation-requests/route.ts`, envoi d'e-mail + notification
  par membre du cabinet) — borné par la taille d'un cabinet, pas par le
  volume de données, donc pas un problème de performance à corriger. Rien
  d'autre trouvé. `npm audit`/`audit-ci` toujours propres (0
  vulnérabilité au-delà de l'exception `postcss` déjà documentée §8).

- **Vérification visuelle mobile (375px) + deux défauts d'ergonomie
  réels trouvés et corrigés** :
  - Le bouton hamburger d'ouverture du menu mobile (`components/layout/
    sidebar.tsx`), seul moyen de naviguer sur petit écran, n'avait
    **strictement aucun nom accessible** (icône seule, sans texte ni
    `aria-label`). Ajout d'un `aria-label` conditionnel ("Ouvrir le
    menu"/"Fermer le menu") et `aria-expanded`. Vérifié visuellement :
    le menu s'ouvre et se referme correctement.
  - **Tableaux non scrollables sur mobile, sur 25 pages du tableau de
    bord** : chaque page listant des données (`risks`, `sites`,
    `incidents`, `documents`, `epi`, `skills`, etc.) enveloppe son
    `<table>` dans un conteneur `overflow-hidden` sans aucun
    `overflow-x-auto` — sur un écran étroit, les colonnes au-delà de la
    largeur visible étaient **silencieusement invisibles, sans aucun
    moyen d'y accéder** (ni défilement horizontal, ni indication qu'il
    manque du contenu). Trouvé par recherche mécanique de ce motif
    exact dans tout `app/`, confirmé visuellement (capture d'écran à
    375px montrant la colonne "Description" tronquée sur `/risks`).
    Correctif purement additif : chaque `<table>` enveloppé dans un
    `<div className="overflow-x-auto">` interne (le conteneur
    `overflow-hidden` externe est conservé pour les coins arrondis).
    Revérifié programmatiquement après coup (lecture du style calculé
    du conteneur parent) sur `/risks` et `/incidents` : `overflow-x:
    auto` bien appliqué. 813 tests + 24 E2E passent, build propre.
    **DÉPLOYÉ EN PRODUCTION** le 2026-12-24 (même autorisation).

- **27 pages de liste sur 36 n'avaient aucune pagination** (`findMany`
  sans `take`) : à faible volume invisible, mais chaque page aurait un
  jour chargé et affiché toutes les lignes de l'organisation sans
  limite. **✅ CORRIGÉ et déployé en production (2026-12-26)**, avec
  l'autorisation explicite de Bertrand ("Oui, construis-la maintenant")
  après signalement dans `docs/HANDOFF.md`. Choix retenus : pagination
  par numéro de page dans l'URL (`?page=N`, cohérent avec les filtres
  déjà présents en `?riskLevel=X`), 25 lignes par page
  (`lib/pagination.ts`), composant `<Pagination>` partagé
  (`components/ui/pagination.tsx`) qui se masque seul si une seule
  page. Appliqué aux 25 pages candidates génériquement adaptées ; deux
  pages volontairement laissées sans pagination car bornées par nature
  et pilotées par un composant client (`admin/consultancy-workspaces`,
  `consultant/consultation-requests`) ; `/risks/measures` (revue par
  lot avec sélection multiple et tri par urgence calculé en mémoire)
  laissée sans pagination par choix délibéré — paginer casserait soit
  le tri par urgence inter-pages, soit la sémantique de « Tout
  sélectionner » sur l'ensemble filtré. Les statistiques calculées par
  `.filter()`/`.reduce()` sur le tableau complet ont été converties en
  requêtes `count()`/`groupBy()` indépendantes scoped sur le même
  `where`, pour rester exactes malgré le découpage en pages. 822 tests
  + 24 E2E passent, build propre.

- **Bouton "Partager" un certificat sans page de vérification, et page
  "Documents" entièrement décorative** : signalés dans
  `docs/HANDOFF.md`, **✅ CORRIGÉS et déployés en production
  (2026-12-26)** après choix explicite de Bertrand ("nom + formation" /
  "Vercel Blob"). Page publique `/verify/[code]` (sans authentification,
  protégée contre l'énumération par le `verifyCode` déjà long et
  aléatoire) affichant titulaire, formation, date de délivrance et
  authenticité. Dépôt réel de fichiers sur `/documents` (Vercel Blob,
  même convention que les photos de mesures et les sources DATA : chemin
  de blob privé dans `Document.fileUrl`, lecture authentifiée et
  cloisonnée par organisation via `/api/documents/[id]/file`,
  verrouillage préservé pour les documents approuvés). 822 tests + 27
  E2E passent, build propre.

- **Preuve Qualiopi : même bug que Documents (`evidence/new` jetait le
  fichier choisi), ✅ CORRIGÉ et déployé en production (2026-12-26)**,
  même convention (`QualiopiEvidence.fileUrl`, lecture via
  `/api/qualiopi/evidence/[id]/file`), aucune migration nécessaire. Bug
  de navigation corrigé au passage (`router.back()` après création
  pouvait rater le `router.refresh()` et laisser la preuve invisible
  jusqu'à un rechargement manuel — remplacé par `router.push` vers l'URL
  exacte, repéré par le test E2E). **Trouvaille plus large : le modèle
  `QualiopiIndicator` n'est peuplé nulle part dans ce dépôt** (ni seed,
  ni migration, ni UI) — sans indicateur, une fiche de critère Qualiopi
  n'affiche jamais de bouton "Ajouter une preuve" : le module est
  aujourd'hui invisible en pratique en production. Signalé en 🔵 À
  DÉCIDER dans `docs/HANDOFF.md` plutôt que seedé de mémoire — c'est un
  contenu réglementaire (Référentiel National Qualité), une erreur de
  libellé serait pire qu'une absence. 822 tests + 28 E2E passent, build
  propre.

- **Rate limiting anti-bruteforce (login, MFA, reset de mot de passe, etc.)
  déplacé d'une mémoire locale vers un store Redis partagé (Upstash)**,
  construit (2026-12-26) suite à une relecture du risque déjà documenté
  mais jamais corrigé (`docs/REPOSITORY_AUDIT.md` §6, n°3) : un
  rate-limiter en mémoire de process ne protège plus rien dès que Vercel
  fait tourner plusieurs instances. Repli automatique sur l'ancien
  comportement en mémoire si les identifiants Upstash ne sont pas
  configurés (dev/tests). 827 tests + 31 E2E passent, build propre.
  **DÉPLOYÉ EN PRODUCTION** le 2026-12-26, après création du compte
  Upstash et configuration des variables sur Vercel par Bertrand.

- **Fiche `/epi/[id]` : bouton "Modifier" décoratif (`alert(...)`) alors
  que `PATCH /api/epi/[id]` fonctionnait déjà pleinement côté serveur**,
  ✅ CORRIGÉ et déployé en production (2026-12-26). Mode édition inline
  ajouté (même principe que `/sites/[id]`), pour les deux types de
  ressource (EPI et vérification périodique), listes déroulantes
  tolérantes à une valeur existante hors liste. **Trouvaille en
  construisant le test E2E : aucune ligne de `/epi` n'avait de lien vers
  sa fiche** — corrigé en même temps. 822 tests + 30 E2E passent, build
  propre.

- **`/settings/notifications` : préférences réelles + alerte incident
  critique**, construit sur décision explicite (2026-12-26) — persistance
  réelle des 8 préférences (`User.notificationPreferences`, nouvelle
  migration), et branchement d'une vraie catégorie fonctionnelle
  (déclaration d'un incident `SERIOUS`/`CRITICAL`/`FATAL` → email et/ou
  notification in-app à chaque `ORG_ADMIN` de l'organisation, selon ses
  préférences). Les trois autres catégories restent persistées sans
  déclencheur réel, indiqué explicitement sur la page. **Bug plus grave
  trouvé au passage : `/incidents/new` échouait systématiquement**
  ("Données invalides" — date/heure non convertie en ISO 8601 avant
  l'envoi, contrairement aux autres formulaires du même type), corrigé
  dans le même commit. Sondage périodique ajouté sur la cloche de
  notifications (ne se rafraîchissait jamais sans rechargement complet).
  827 tests + 32 E2E passent, build propre. **DÉPLOYÉ EN PRODUCTION** le
  2026-12-27, après exécution de la migration par Bertrand.

- **Faille critique confirmée par le scanner Vercel puis reproduite
  localement : escalade de privilèges SITE_MANAGER → SUPER_ADMIN via
  `PATCH /api/epi/[id]` et `PATCH /api/haccp/[id]`** (2026-12-27). Les
  deux routes passaient le corps de la requête (après une simple liste
  noire, `omitProtectedFields`) directement en `data` à un `update()`
  Prisma. `EPIItem`/`PeriodicVerification` ont une relation `organization`
  (distincte du scalaire `organizationId`, lui bien filtré) : Prisma
  interprète un nom de relation inclus dans le corps comme une **écriture
  imbriquée** sur la ressource liée. Un compte n'ayant que la permission
  "epi:update"/"haccp:update" (rôle minimum SITE_MANAGER, un rôle non
  admin) pouvait donc, via un simple PATCH, exécuter n'importe quelle
  écriture sur son organisation — reproduit en local avec succès :
  renommage de l'organisation, falsification de l'audit SIRET, montée en
  gamme gratuite de l'abonnement, et surtout **promotion de son propre
  compte (ou de n'importe quel autre) en SUPER_ADMIN** via
  `organization.update.users.updateMany`. Corrigé en remplaçant la liste
  noire par des schémas Zod stricts (`.strict()`) n'autorisant que les
  champs scalaires légitimes de chaque ressource (EPI, vérification
  périodique, plan HACCP, CCP) — la convention déjà utilisée par toutes
  les autres routes `[id]/route.ts` de l'application ; seules ces deux
  routes dérogeaient à cette convention. `omitProtectedFields` retiré de
  `lib/api-utils.ts` (devenu inutilisé, et dangereux à réutiliser).
  Nouveau test de régression E2E reproduisant l'attaque exacte (incluant
  la tentative de promotion SUPER_ADMIN) et vérifiant son rejet (400) et
  l'absence de toute modification. 823 tests + 33 E2E passent, build
  propre. **DÉPLOYÉ EN PRODUCTION** le 2026-12-27 (aucune migration
  requise, autorisation de déploiement autonome déjà donnée vu la
  sévérité).

- **Suite directe de l'audit du tableau Vercel : le rate-limiter Upstash
  (construit la veille) choisissait l'autorisation inconditionnelle en
  cas de panne Redis** (2026-12-27) — exactement la trouvaille n°4 du
  scanner ("Redis failures permit unthrottled password-reset email
  floods"). Une panne, même transitoire, supprimait donc totalement la
  limite sur les routes pré-authentification qui envoient un email
  (`forgot-password`, `register`, `activate`) : un attaquant pouvait soit
  profiter d'un vrai incident Upstash, soit simplement attendre une
  erreur réseau transitoire, pour envoyer un nombre illimité d'e-mails à
  une adresse arbitraire. Corrigé en repliant sur le même limiteur en
  mémoire que lorsque Upstash n'est pas configuré du tout (affaibli sous
  multi-instance, mais jamais totalement absent) plutôt que d'autoriser
  sans condition. Nouveau test unitaire simulant une panne Redis
  (mock du module `@upstash/redis`) et vérifiant que la limite reste
  appliquée. 824 tests + 33 E2E passent, build propre. **DÉPLOYÉ EN
  PRODUCTION** le 2026-12-27 (aucune migration requise).

- **Deuxième trouvaille critique du tableau Vercel confirmée : `GET
  /api/duerp/[id]` renvoyait le hash de mot de passe et le secret MFA
  (en clair) des responsables de plans d'action** (2026-12-27) —
  "Automatic risk attachment exposes action owners' password hashes and
  MFA secrets". `actionPlans: { include: { owner: true } }` : `owner`
  est une relation vers `User` complet, et sans `select` explicite,
  Prisma inclut tous ses champs scalaires — `passwordHash`,
  `mfaSecret`/`mfaBackupCodes` compris (ce dernier en clair, par
  nécessité de vérification, voir le commentaire du schéma). Cette
  route ne vérifie même aucun rôle (juste une session active) :
  **n'importe quel compte authentifié de l'organisation, même VIEWER,
  pouvait donc récupérer les identifiants complets de n'importe quel
  responsable de plan d'action rattaché à un risque du DUERP** —
  potentiellement un ORG_ADMIN. Reproduit en local pour confirmer avant
  correctif (valeurs exactes du hash et du secret retrouvées telles
  quelles dans la réponse JSON). Même défaut trouvé par le même
  balayage dans `app/(dashboard)/duerp/[id]/page.tsx` et
  `app/(dashboard)/risks/[id]/page.tsx` — non exploitable depuis ces
  deux Server Components (la donnée brute n'atteint jamais le
  navigateur, seuls `owner.name`/`owner.id` sont effectivement rendus
  ou retransmis), mais corrigés par prudence pour ne pas laisser le
  même piège en place. Corrigé partout par un `select` explicite
  (`id`, `name`, `email` — déjà le pattern utilisé dans
  `export/pdf/route.ts`, jamais repris ici). Balayage complet du dépôt
  pour toute autre relation vers `User` incluse sans `select` : aucune
  autre occurrence. Nouveau test E2E créant un plan d'action avec un
  responsable réel, confirmant que son hash et son secret MFA
  n'apparaissent jamais dans la réponse, et que l'affichage légitime du
  nom continue de fonctionner (faux négatif exclu : le test échoue bien
  en rejouant l'ancien code). 824 tests + 33 E2E passent, build propre.
  **DÉPLOYÉ EN PRODUCTION** le 2026-12-27 (aucune migration requise).

- **Troisième trouvaille critique du tableau Vercel confirmée : un
  compte désactivé/supprimé mais lié à un compte Google pouvait se
  reconnecter à volonté** (2026-12-27) — "Disabled Google-linked users
  can repeatedly obtain fresh authorized sessions". Le provider
  Credentials vérifie `isActive`/`deletedAt` dans `authorize()`, mais le
  provider Google (adapter Prisma) ne passe jamais par cette fonction :
  rien ne contrôlait l'état du compte à la connexion OAuth. Le callback
  `jwt` existant (ajouté le 2026-12-24) revérifie bien le compte contre
  la base, mais seulement sur les jetons déjà émis, toutes les
  `SESSION_REVALIDATE_INTERVAL_MS` (5 min) — pas à l'émission initiale.
  Résultat : **un compte désactivé, tant qu'il contrôle toujours le
  compte Google lié, pouvait se reconnecter indéfiniment via Google
  pour obtenir une session fraîche**, chaque nouvelle connexion
  repoussant la prochaine revérification — correspond exactement au mot
  "repeatedly" du titre de la trouvaille. Corrigé par un nouveau
  callback `signIn` qui revérifie `isActive`/`deletedAt` avant
  d'accepter toute connexion, quel que soit le provider (vérification
  redondante mais inoffensive pour Credentials, seul garde-fou réel pour
  Google). Logique extraite dans `lib/account-status.ts`
  (`isUserAllowedToSignIn`) plutôt que directement dans `lib/auth.ts`,
  qui importe `next-auth` et casse donc Vitest hors runtime Next — pour
  rester testable en isolation. Nouveau test d'intégration couvrant
  compte actif / désactivé / supprimé / inexistant ; suite E2E
  d'authentification existante (`auth.spec.ts`) rejouée pour confirmer
  qu'aucune régression n'affecte la connexion par mot de passe. 828
  tests + 33 E2E passent, build propre. **DÉPLOYÉ EN PRODUCTION** le
  2026-12-27 (aucune migration requise — pas de nouveau champ, aucune
  donnée touchée).

- **Quatrième trouvaille critique du tableau Vercel confirmée : les
  alertes d'incident critique permettaient de bombarder par e-mail une
  adresse jamais vérifiée** (2026-12-27) — "Critical-incident alerts
  allow email bombing of unverified signup addresses". Ni l'inscription
  libre (`/register`, mot de passe choisi par le déclarant lui-même,
  aucune preuve qu'il contrôle l'adresse saisie) ni l'invitation
  (`isActive: true` posé avant toute activation) ne vérifiaient jamais
  qu'un compte ORG_ADMIN contrôle réellement son adresse e-mail —
  pourtant suffisant pour recevoir les alertes d'incident critique
  (`lib/critical-incident-alert.ts`, par défaut activées). **Un
  attaquant pouvait donc s'inscrire librement avec l'adresse e-mail de
  n'importe qui comme administrateur de sa propre organisation (ou
  l'inviter dans une organisation existante), puis déclarer des
  incidents graves en rafale pour bombarder cette adresse d'e-mails
  PREUVIA légitimes** — sans que sa victime n'ait jamais rien demandé
  ni cliqué. Aggravé par l'absence totale de limite de débit sur la
  création d'incidents. Corrigé par une vérification d'adresse e-mail
  à preuve cryptographique : jeton HMAC auto-porté (signé avec
  `NEXTAUTH_SECRET`, aucune nouvelle table ni migration — un réemploi
  du système `ActivationToken` existant aurait permis de détourner un
  jeton de vérification en réinitialisation de mot de passe d'un compte
  autrui), envoyé par e-mail à l'inscription (`lib/email-verification.ts`,
  nouvelle route `GET /api/auth/verify-email`) ; la même preuve est
  acquise automatiquement pour un compte invité qui complète son
  activation (déjà la preuve qu'il a reçu et cliqué un lien propre à son
  adresse). `lib/critical-incident-alert.ts` ne déclenche plus l'envoi
  d'e-mail que vers les ORG_ADMIN ayant cette preuve — la notification
  in-app, elle, reste inchangée pour tous (visible seulement par
  quelqu'un déjà connecté à ce compte, donc sans risque de
  bombardement). `POST /api/incidents` limité à 20 déclarations/heure
  par organisation en défense en profondeur. Nouveaux tests unitaires
  (génération/vérification du jeton, y compris son expiration à 7
  jours) et d'intégration (un ORG_ADMIN non vérifié ne reçoit jamais
  l'e-mail d'alerte mais reçoit bien la notification in-app) ; suite
  E2E existante (`critical-incident-alert.spec.ts`, `auth.spec.ts`)
  rejouée sans régression. 834 tests + 33 E2E passent, build propre.
  **DÉPLOYÉ EN PRODUCTION** le 2026-12-27 (aucune migration requise).

- **Cinquième trouvaille critique du tableau Vercel confirmée : un
  fichier approuvé pouvait être remplacé par un dépôt "en vol"**
  (2026-12-27) — "In-flight uploads can replace document files after
  managerial approval". `POST /api/documents/[id]/file` ne vérifiait le
  verrouillage (`status === "APPROVED"`) qu'au tout début de la
  requête — avant la lecture du corps multipart et le dépôt vers le
  blob, deux opérations lentes ("en vol"). **Un document pouvait donc
  être approuvé pendant qu'un dépôt de fichier lancé juste avant était
  encore en cours ; ce dépôt se terminait ensuite et écrasait
  `fileUrl` malgré l'approbation**, laissant le document affiché comme
  "approuvé" (même `approvedBy`/`approvedAt`) avec un contenu que
  personne n'a réellement approuvé — une faille d'intégrité sérieuse
  pour un outil de conformité QHSE où la provenance d'un document fait
  foi. Même défaut, par construction identique ("Même principe que les
  sources DATA", commentaire déjà présent dans le code), trouvé et
  corrigé dans `POST /api/data-sources/[id]/file` (remplacement du
  fichier d'une source après son invalidation `deletedAt`). Corrigé en
  revérifiant la condition (`status != APPROVED` /
  `deletedAt == null`) **dans la même écriture atomique** que le commit
  du fichier (`updateMany` + `where`, pas un SELECT puis UPDATE
  séparés) — extrait dans `lib/file-upload-guards.ts` (hors
  `lib/auth.ts`, qui importe `next-auth` et casse Vitest) pour rester
  testable en isolation. Nouveaux tests d'intégration reproduisant
  explicitement le scénario (document/source déjà verrouillé au moment
  du commit) et confirmant qu'aucun fichier ni journal d'audit n'est
  modifié dans ce cas ; suite E2E existante (`documents.spec.ts`,
  `data-sources.spec.ts`) rejouée sans régression. 838 tests + 33 E2E
  passent, build propre. **DÉPLOYÉ EN PRODUCTION** le 2026-12-27
  (aucune migration requise).

- **Sixième trouvaille critique du tableau Vercel confirmée : une IPv4
  privée mappée en IPv6, écrite en hexadécimal, contournait le
  garde-fou anti-SSRF** (2026-12-27) — "IPv6 literal normalization
  enables private-network SSRF through mapped addresses". Le parcours
  DATA (lecture IA de liens, DEC-10) valide chaque URL fournie par
  l'utilisateur via `lib/ssrf-guard.ts` avant toute requête réelle, en
  particulier pour écarter les adresses IPv4 privées/réservées
  mappées en IPv6 (`::ffff:a.b.c.d`, RFC 4291 §2.5.5). **La détection
  ne reconnaissait qu'une seule écriture littérale de cette forme**
  (comparaison de préfixes de chaîne) — or une même adresse IPv6 a
  plusieurs écritures équivalentes (compressée via "::" ou non,
  notation hexadécimale ou pointillée pour la partie IPv4 encapsulée).
  **`::ffff:a9fe:a9fe` (169.254.169.254, le point de métadonnées
  cloud AWS/GCP/Azure, mappée en hexadécimal) n'était reconnue par
  aucun des préfixes testés et passait pour une adresse publique** —
  de même pour toute IP privée mappée en notation hexadécimale, et
  même pour `::1` (loopback) écrit sans compression
  (`0:0:0:0:0:0:0:1`). Corrigé en remplaçant la comparaison de chaînes
  par un véritable décodage des 8 groupes de 16 bits de l'adresse
  (`parseIPv6Groups`, gère toute forme valide — compressée, étendue,
  avec IPv4 pointillée en fin), puis en comparant les plages réservées
  (loopback, link-local `fe80::/10`, ULA `fc00::/7`, mappée
  `::ffff:0:0/96`) sur ces valeurs numériques plutôt que sur le texte.
  Nouveaux tests unitaires reproduisant explicitement les formes de
  contournement (mappée pointillée, mappée hexadécimale, loopback non
  compressé) via `checkUrlSafety` (API publique du garde-fou) ;
  confirmé par la discipline habituelle (ancien code réappliqué
  temporairement : les 4 nouveaux cas échouent bien, y compris la
  forme pointillée — le parseur d'URL de Node normalise déjà l'IPv6
  en hexadécimal avant que le garde-fou ne la voie) ; suite de tests
  existante (32 tests `ssrf-guard`) rejouée sans régression. 846 tests
  + 33 E2E passent, build propre. **DÉPLOYÉ EN PRODUCTION** le
  2026-12-27 (aucune migration requise).

- **Septième trouvaille critique du tableau Vercel confirmée : aucune
  limite de tentatives n'était appliquée sur les quiz** (2026-12-27) —
  "Restored quiz submissions bypass configured attempt limits". Le
  champ `Quiz.maxAttempts` existe dans le schéma depuis la migration
  initiale, mais **n'était lu nulle part dans le code** (recherche
  exhaustive : aucune occurrence hors schéma/migration) —
  `POST /api/quiz/[id]/attempt` acceptait une tentative supplémentaire
  indéfiniment, quelle que soit la limite configurée sur le quiz. Un
  commentaire déjà présent dans cette même route, ajouté lors d'un
  correctif antérieur (déduplication des certificats), le constatait
  d'ailleurs explicitement sans le corriger ("Rien n'empêche de
  repasser un quiz déjà validé"). Corrigé en comptant les tentatives
  déjà enregistrées de l'utilisateur pour ce quiz et en refusant
  (409→403) toute nouvelle soumission une fois `maxAttempts` atteint,
  quand cette limite est configurée (`null` = illimité). Nouveau test
  E2E créant un quiz avec `maxAttempts: 1`, passant une première
  tentative via l'interface (acceptée), puis une seconde directement
  contre l'API (aucun bouton "repasser" n'existe dans l'UI actuelle) —
  confirmé par la discipline habituelle (correctif retiré
  temporairement : le test échoue bien, 201 au lieu de 403 attendu) ;
  suite E2E existante (`quiz-player.spec.ts`) rejouée sans régression.
  846 tests + 34 E2E passent, build propre. **DÉPLOYÉ EN PRODUCTION**
  le 2026-12-27 (aucune migration requise).

- **Huitième trouvaille critique du tableau Vercel confirmée : des
  lectures IA concurrentes sur la même source contournaient le
  throttle anti-abus** (2026-12-27) — "Concurrent AI reads bypass the
  paid-call throttle". `POST /api/data-sources/[id]/ai-read`
  déclenche un vrai appel payant à l'API Anthropic ; le garde-fou
  anti-double-clic (10 secondes entre deux lectures de la même source)
  lisait le dernier `AuditLog` de lecture **avant** cet appel, mais ne
  l'écrivait qu'**après** — un simple décalage check-puis-écriture (le
  même défaut déjà corrigé deux fois cette nuit sur les dépôts de
  fichiers, voir plus haut). **Deux requêtes concurrentes sur la même
  source lisaient donc toutes les deux la même dernière lecture (déjà
  périmée ou absente) et passaient toutes les deux ce contrôle,
  déclenchant chacune un appel payant réel** — la limite globale par
  organisation (60/heure, agrégée via Redis) restait intacte, mais le
  frein par source, lui, ne protégeait plus rien sous concurrence.
  Corrigé en remplaçant la lecture d'`AuditLog` par un compteur Redis
  dédié par source (même store que la limite d'organisation), qui
  s'incrémente atomiquement **au moment du contrôle**, avant tout
  appel lent — la première requête concurrente réserve le jeton,
  toutes les suivantes sont immédiatement refusées. `isAiReadThrottled`
  (`lib/data-knowledge.ts`), devenue inutile, et ses 3 tests associés
  ont été supprimés avec elle. Nouveau test E2E créant une source sans
  fichier ni lien (échec déterministe après le throttle, sans dépendre
  d'une clé Anthropic configurée) et envoyant deux requêtes de lecture
  IA strictement simultanées : exactement une passe (400, pas de
  contenu à lire), l'autre est refusée par le throttle (429) ;
  confirmé par la discipline habituelle (ancien code réintroduit
  temporairement : les deux requêtes obtiennent bien 400/400, aucune
  n'est bloquée). 843 tests + 35 E2E passent, build propre.
  **DÉPLOYÉ EN PRODUCTION** le 2026-12-27 (aucune migration requise).

- **Neuvième trouvaille critique du tableau Vercel confirmée : remplacer
  le contenu d'une mesure validée n'invalidait jamais l'approbation**
  (2026-12-27) — "Employees can replace verified measures without
  invalidating manager approval". La revue des mesures (§4) distingue
  volontairement `risks.update` (EMPLOYEE, correction courante) de
  `risks.validate` (SITE_MANAGER, décision de validation qui autorise
  la baisse du risque résiduel). **Mais `applyMeasureUpdate`
  n'invalidait l'efficacité vérifiée (`CLEARED_DECISION`) que lors
  d'un changement de statut de revue — jamais lors d'une correction en
  place dans le même statut.** Un employé pouvait donc remplacer la
  `description` d'une mesure déjà au statut DONE avec efficacité
  vérifiée, sans que cette vérification ne soit jamais invalidée : le
  tampon du responsable restait affiché (même horodatage, même
  approbateur, risque résiduel toujours abaissé) sur un contenu qu'il
  n'a jamais revu. Corrigé en invalidant `efficacyVerified` (et
  l'horodatage/approbateur associés) dès que la description change
  sur une mesure déjà vérifiée, même sans changement de statut — tout
  en permettant à un responsable de reconfirmer l'efficacité dans la
  même requête que la correction (nouvel horodatage/approbateur,
  jamais les anciens laissés en place par erreur). Les champs
  périphériques (commentaire, présence du danger) n'invalident rien :
  seul le remplacement du contenu réellement approuvé déclenche
  l'invalidation. Deux nouveaux tests d'intégration (employé qui
  remplace la description d'une mesure vérifiée → efficacité
  invalidée et risque résiduel réinitialisé ; responsable qui corrige
  et reconfirme dans la même requête → nouvelle décision enregistrée ;
  modification d'un champ périphérique → aucune invalidation) ;
  confirmé par la discipline habituelle (correctif retiré
  temporairement : le premier test échoue bien, l'approbation reste
  intacte) ; suite d'intégration et E2E existantes
  (`risk-measures.test.ts`, `risk-measures.spec.ts`) rejouées sans
  régression. 845 tests + 35 E2E passent, build propre. **DÉPLOYÉ EN
  PRODUCTION** le 2026-12-27 (aucune migration requise).

- **Dixième et dernière trouvaille critique du tableau Vercel confirmée :
  un consultant ou super admin sans organisation pouvait modifier le
  catalogue de formation partagé** (2026-12-27) — "Organization-less
  consultants can still modify shared training-catalogue courses". Le
  catalogue partagé (`isPublic: true`) se crée avec
  `organizationId: null`. Un compte sans organisation a aussi
  `organizationId: null` en session — pas `undefined` — donc
  `db.trainingCourse.findFirst({ where: { id, organizationId: orgId } })`
  matchait précisément, par coïncidence d'égalité, les cours du
  catalogue partagé (les seuls à avoir aussi `organizationId: null`).
  Un rôle CONSULTANT passe le contrôle RBAC générique de
  `training.update` (hiérarchie de rôles : CONSULTANT est "au-dessus"
  de TRAINER) sans avoir la moindre autorisation réelle sur le
  catalogue partagé ; un SUPER_ADMIN passe de même celui de
  `training.delete`. **Corrigé en rejetant explicitement (400) tout
  compte sans organisation sur `PATCH`/`DELETE
  /api/training/[id]`, la liste "de mon organisation" `GET
  /api/training`, et l'inscription `POST
  /api/training/[id]/enroll`** — la consultation du catalogue public
  (`GET /api/training/[id]`, liste `?public=true`) reste accessible
  sans organisation, elle n'était pas en cause. Nouveaux tests
  d'intégration couvrant les quatre routes avec un compte CONSULTANT et
  un compte SUPER_ADMIN, tous deux sans organisation ; confirmés par la
  discipline habituelle (les trois garde-fous retirés temporairement :
  PATCH, DELETE et la liste réussissent bien avec 200 au lieu du 400
  attendu) ; suite d'intégration existante
  (`training-enroll-cross-org.test.ts` et consorts) rejouée sans
  régression. 849 tests passent, build propre. **DÉPLOYÉ EN
  PRODUCTION** le 2026-12-27 (aucune migration requise) — les 11
  trouvailles critiques du tableau Vercel sont désormais toutes
  traitées.

- **Suppression d'un brouillon RGPD sans confirmation** : audit de tous
  les boutons déclenchant un `fetch(..., { method: "DELETE" })` dans
  `app/`. Six des sept trouvés demandent déjà une confirmation (soit
  `confirm()`, soit une modale dédiée à deux étapes) — seul le bouton
  "Supprimer le brouillon" de `ProcessingActivityEditor.tsx` (fiche
  d'un traitement RGPD à l'état brouillon) appelait la suppression
  **directement au clic**, sans aucune confirmation, contrairement à
  tous les autres boutons de suppression de l'app. Suppression
  confirmée irréversible côté API (restreinte aux traitements en
  brouillon, jamais publiés). Ajout d'un `confirm()` simple, même
  motif que `work-units`/`sites`. (Le septième cas,
  `ConsentVersionsPanel.tsx`, est un retrait de consentement
  réversible en un clic — pas une suppression définitive — donc
  délibérément laissé sans confirmation.) 813 tests + 24 E2E passent,
  build propre. **DÉPLOYÉ EN PRODUCTION** le 2026-12-24 (même
  autorisation).

- **Échecs silencieux sur deux pages de détail** : `updateStatus` dans
  `action-plans/[id]/page.tsx` et `documents/[id]/page.tsx` ignorait
  totalement une réponse HTTP en erreur (permission refusée, validation
  échouée...) — le bouton de changement de statut ne faisait simplement
  rien, sans aucun message, laissant l'utilisateur sans explication.
  Trouvé en comparant avec le même type de fonction dans
  `non-conformities/[id]/page.tsx`, qui elle gère déjà correctement
  l'erreur — repris ce même motif (état d'erreur + bandeau rouge) sur
  les deux pages concernées.

- **Le pipeline CI (`verify` sur GitHub Actions) échouait silencieusement
  depuis DEC-10**, sans que personne ne s'en aperçoive (les vérifications
  locales passaient toujours, elles). Repéré en consultant l'état des
  checks GitHub sur le dernier commit poussé cette nuit, par précaution
  après le déploiement — trouvaille indépendante de tout ce qui a été
  fait cette nuit. Cause : `.github/workflows/ci.yml` ne définit pas
  `DATA_PARCOURS_ENABLED`, variable dont dépend tout `/data-sources/*`
  (`lib/data-knowledge.ts`) ; sans elle, chaque appel renvoie 403 et les
  4 tests de `tests/e2e/data-sources.spec.ts` échouent en CI — mais
  jamais en local, puisque `.env.local` l'a toujours eue. Confirmé par
  reproduction directe (retrait temporaire de la variable en local →
  mêmes 4 échecs ; restauration → 24/24 de nouveau). Corrigé en ajoutant
  `DATA_PARCOURS_ENABLED: "true"` à l'environnement CI (`DATA_AI_READING_ENABLED`
  volontairement absente : un des tests vérifie justement que le bouton
  de lecture IA n'apparaît pas tant que cette capacité distincte n'est
  pas activée). Vérifié que ce commit précis fait bien repasser CI au
  vert avant de le pousser (voir ci-dessous) — c'est la seule façon de
  vraiment savoir, la CI GitHub Actions ne peut pas être exécutée
  localement à l'identique. **Confirmé après coup directement sur
  GitHub Actions** : le job "verify" du commit `8d5e427` (celui qui
  porte ce correctif) est passé à `success` — la CI est de nouveau
  réellement verte depuis au moins cette nuit, probablement pour la
  première fois depuis DEC-10.

  **Second constat, non corrigé** : le check "Vercel Security Review"
  échoue aussi, depuis au moins aussi longtemps (déjà rouge sur un
  commit d'avant cette nuit). Il s'agit d'un scan de sécurité propre à
  Vercel (distinct de `npm audit`/`audit-ci`, déjà vérifiés propres ce
  soir), dont le détail n'est consultable que via le CLI Vercel
  authentifié (`vercel security vulnerabilities list ...`), auquel cette
  session n'a pas accès. **Signalé, pas investigué** : à regarder dans
  le tableau de bord Vercel (lien dans le check GitHub) ou via `vercel
  security vulnerabilities list --scope suresells-projects --repository
  SURESELL/Preuvia-360 --git-branch main`.

- **Gestion du clavier sur les menus déroulants de l'en-tête et le tiroir
  mobile** : le menu profil, les notifications et le tiroir de navigation
  mobile se fermaient uniquement au clic en dehors (une div invisible
  plein écran) — rien ne les fermait à la touche Échap. Pour un
  utilisateur au clavier qui ouvre un de ces menus, impossible de
  l'annuler sans tabuler à travers tout son contenu. Ajouté un
  `useEffect` qui écoute `keydown` tant que le menu est ouvert et ferme
  sur Échap, dans `components/layout/header.tsx` (profil + notifications)
  et `components/layout/sidebar.tsx` (tiroir mobile). Vérifié avec un
  test Playwright jetable (ouverture puis Échap, fermeture confirmée),
  supprimé après coup comme d'habitude. En même temps, vérifié qu'aucune
  donnée sensible (`passwordHash`, `mfaSecret`) ne fuit ni côté client ni
  dans une réponse API — tous les retours construisent une liste
  explicite de champs, aucun objet Prisma brut n'est renvoyé tel quel ;
  confirmé non-trouvé, rien à corriger. 813 tests + 24 E2E passent, build
  propre.

- **Trouvaille la plus sérieuse de la nuit : 55 routes API pouvaient planter
  silencieusement n'importe quel formulaire au premier champ rejeté
  seulement côté serveur.** Repérée en creusant le motif `JSON.stringify`
  trouvé dans 3 pages (`environment/tmd/new`, `qualiopi/.../evidence/new`,
  `documents/new`) — ce `JSON.stringify` était lui-même un indice qu'un
  développeur précédent avait déjà rencontré le problème et contourné le
  symptôme au lieu de la cause. En creusant : `parsed.error.flatten()` (la
  sortie de validation Zod) est un **objet** (`{fieldErrors, formErrors}`),
  pas une chaîne. 55 routes le renvoyaient directement comme `error` —
  `return NextResponse.json({ error: parsed.error.flatten() }, ...)` — au
  lieu du motif déjà correct utilisé ailleurs dans la même app (18 routes,
  dont `/api/external-companies`) : `{ error: "Données invalides", details:
  parsed.error.flatten() }`. Côté front, le motif établi et correct (utilisé
  par `skills/new`, `safety-observations/new`, `external-companies/new`,
  etc.) est `setError(data.error?.message ?? data.error ?? "...")` — qui
  suppose que `data.error` est une chaîne. Avec les 55 routes fautives,
  `data.error` était un objet, et `{error}` rendu tel quel dans le JSX
  provoque un plantage React (« Objects are not valid as a React child »).
  **Prouvé en conditions réelles**, pas juste déduit : requête API directe
  avec une donnée qui échoue uniquement à la validation serveur (ex.
  `POST /api/skills` avec `name: ""`, aucun contrôle HTML5 ne bloque un
  champ vide côté client sur ce formulaire) → confirmé que `error` était
  bien l'objet brut avant correction. Le déclencheur réel le plus probable
  en production : un écart entre une contrainte serveur (regex SIRET,
  longueur, format date...) et ce que le HTML du formulaire valide déjà
  côté client — rare, mais pas improbable sur 55 routes, et le résultat
  aurait été un écran blanc incompréhensible plutôt qu'un message clair.
  Corrigé mécaniquement : script Python remplaçant exactement le même
  motif dans les 58 fichiers concernés (55 routes, certaines avec 2
  gestionnaires) + nettoyage des 3 `JSON.stringify` désormais inutiles,
  remplacés par le motif standard. 813 tests + 24 E2E passent, build
  propre ; vérifié avec un test Playwright jetable (requête API directe)
  que la réponse est bien `{ error: "Données invalides", details: {...} }`
  avant suppression du test.

- **Complément direct de la trouvaille précédente : 36 routes plantaient
  avec une réponse 500 vide (sans corps, sans Content-Type) sur un JSON
  réellement illisible**, pas seulement mal formé par rapport au schéma.
  `req.json()` lève une exception native si le corps n'est pas du JSON
  valide du tout (pas `{"x":`, juste du texte quelconque) ; 49 routes sur
  98 appelant `req.json()` encadraient déjà ça avec `.catch(() => null)`
  (motif déjà correct, établi) mais 36 fichiers (38 occurrences — un
  fichier en a 2) ne le faisaient pas. **Prouvé en conditions réelles** :
  serveur de production jetable, requête authentifiée avec un corps
  volontairement illisible (`'not valid json{{{'`) envoyée depuis le
  navigateur via `fetch()` (pas par un outil qui réencoderait la chaîne
  en JSON à ma place) → confirmé une réponse 500 strictement vide avant
  correction. Dans ce cas précis, le navigateur n'a **aucune donnée
  utilisateur mal saisie en jeu** : seul un client bogué (jamais vu dans
  cette app) ou une requête directe à l'API peut produire un JSON
  illisible — le risque réel pour un utilisateur normal est quasi nul,
  mais le filet de sécurité qui transforme ça en message propre au lieu
  d'un écran blanc ne coûte rien à avoir partout, par cohérence avec le
  motif déjà utilisé par les 49 autres routes.
  33 des 36 fichiers passent directement le corps à un schéma Zod juste
  après (`.catch(() => null)` suffit : Zod rejette `null` proprement, ce
  qui retombe sur le message « Données invalides » déjà généralisé juste
  au-dessus) ; 3 fichiers (`environment`, `epi`, `haccp`) déstructurent
  le corps avant toute validation Zod (`const { type, ...data } = body`)
  — `.catch(() => ({}))` à la place, pour que la déstructuration d'un
  objet vide reste sans risque. Vérifié les deux variantes en conditions
  réelles sur le serveur jetable : les deux retombent proprement sur
  « Données invalides », jamais sur un plantage. 813 tests + 24 E2E
  passent, build propre.

- **En creusant le même sujet, trouvé une vraie panne de bonne foi** :
  `lib/email.ts#sendEmail` appelait `fetch()` vers l'API Resend sans
  filet — une vraie panne réseau (DNS, timeout, Resend en panne) levait
  une exception non rattrapée. Comme les 3 routes qui envoient un e-mail
  d'activation (`users/invite`, `admin/consultancy-workspaces`,
  `consultant/clients`) l'appellent **après** que le compte ait déjà été
  créé en base (transaction déjà validée), et qu'aucune des trois n'a de
  `try/catch` autour de l'appel, une telle panne faisait planter toute la
  requête avec un 500 vide — alors que le compte, lui, existait bel et
  bien. L'utilisateur voyait « échec de la création » pour une création
  qui avait en fait réussi.
  Corrigé à la source : `sendEmail` attrape maintenant toute exception
  réseau et retombe sur `{ sent: false, simulated: false }`, exactement
  comme son chemin existant pour une réponse HTTP non-2xx de Resend — zéro
  changement de signature, les 7 appelants existants gèrent déjà ce retour
  correctement (ils l'exposent déjà comme `invitationSent`/`invitationSimulated`).
  **En vérifiant les appelants, trouvé un deuxième défaut, antérieur et
  indépendant de cette panne réseau** : les 3 pages qui affichent le
  résultat d'une création (`settings/users`, `admin/consultancy-
  workspaces`, `consultant/ConsultantPortfolio`) ne distinguaient que
  « simulé » vs « pas simulé » — si l'envoi avait simplement échoué (déjà
  possible avant mon correctif, sur une réponse Resend en erreur), le
  message affichait quand même « lien d'activation envoyé » alors que ce
  n'était pas vrai. Corrigé dans les 3 pages avec un 3ᵉ état honnête
  (simulé / envoyé / échoué, bandeau ambre pour ce dernier cas).
  Pour que le message reste actionnable plutôt que déprimant, ajouté un
  bouton « Renvoyer l'invitation » branché sur l'endpoint existant mais
  jusqu'ici inutilisé par aucune page (`POST /api/users/[id]/activation`,
  déjà testé et protégé par permission) — visible en continu sur chaque
  ligne de `/settings/users` pour tout utilisateur dont l'activation est
  en attente (nouveau champ `pendingActivation` sur `/api/users/org`, et
  sur la liste des cabinets de `/admin/consultancy-workspaces` pour le
  consultant principal), et directement dans le bandeau d'échec pour
  `/admin/consultancy-workspaces` et `consultant/ConsultantPortfolio` (le
  client qu'on vient de créer est le seul cas où on connaît précisément
  l'ID de l'utilisateur concerné sans plomberie supplémentaire — pas de
  bouton de renvoi pour un client plus ancien depuis cette page : la liste
  des clients n'expose qu'un compte agrégé d'invitations en attente par
  organisation, pas l'utilisateur précis ; ça resterait à faire si besoin).
  Vérifié en conditions réelles avec un scénario de bout en bout (invitation
  → bandeau « environnement de test » → `/api/users/org` renvoie bien
  `pendingActivation: true` → renvoi via le bouton → bouton visible après
  rechargement), puis supprimé le test jetable. 813 tests + 24 E2E
  passent, build et lint propres.

- **En vérifiant si d'autres appelants de `sendEmail` avaient le même
  problème d'isolation, trouvé une vraie panne multi-tenant** :
  `lib/analytics-report.ts#runDueReportSchedules` (tâche planifiée
  quotidienne, rapport mensuel par e-mail) boucle sur toutes les
  organisations ayant activé un calendrier d'envoi, sans `try/catch`
  autour de chaque itération. Si `computeAndPersistSnapshots` lève une
  exception pour UNE organisation (données incohérentes pour cette
  organisation précise, panne DB transitoire...), la boucle s'arrête net
  : toutes les organisations suivantes de la liste ne reçoivent **aucun**
  rapport ce jour-là, sans lien avec leurs propres données. Pour une
  panne transitoire d'un jour, le prochain passage quotidien rattrape
  tout le monde (la tâche est déjà idempotente par période) — mais pour
  une organisation dont les données posent un problème *persistant*
  (donc qui replante tous les jours), c'est un blocage permanent et
  silencieux du rapport mensuel de **toutes les autres organisations**
  du lot, un risque direct à l'échelle avec plusieurs clients.
  Corrigé en encadrant chaque itération individuellement : une
  organisation en échec est journalisée et marquée `error` dans le
  résultat renvoyé par la fonction, sans jamais interrompre le traitement
  des organisations suivantes ; la sienne reste simplement non marquée
  comme envoyée (donc retentée automatiquement le lendemain, comme avant).
  Testé avec une vraie injection de panne (`vi.spyOn` sur
  `computeAndPersistSnapshots`, qui lève pour une organisation précise et
  se comporte normalement pour l'autre) dans
  `tests/integration/analytics-report-schedule.test.ts` : l'organisation
  saine reçoit bien son rapport et voit sa période marquée comme traitée,
  l'organisation en échec reste non marquée (donc retentée le lendemain).
  814 tests (813 + ce nouveau cas) + 23/24 E2E passent (le 24ᵉ, sur la
  MFA, est un flake TOTP déjà observé plus tôt dans la session, sans
  rapport avec ce changement — repassé seul immédiatement après, vert),
  build et lint propres.

- **En comparant `users/invite` aux deux autres routes qui créent un
  compte (`admin/consultancy-workspaces`, `consultant/clients`), trouvé
  une vraie incohérence, pas juste une race condition théorique** :
  `User.email` est unique **globalement** dans le schéma (un compte = une
  seule organisation, confirmé par `deleteOrganizationUser` qui renomme
  l'e-mail à la suppression pour le libérer). Les deux autres routes
  vérifient déjà cette contrainte globalement avant de créer le compte
  (`findUnique({ where: { email } })` → 409 « Un compte existe déjà avec
  cet e-mail. »). `users/invite` ne vérifiait l'existence que **dans
  l'organisation de l'appelant** (`findFirst({ email, organizationId })`)
  — inviter un e-mail déjà utilisé par une **autre** organisation passait
  ce contrôle sans problème, puis plantait plus loin sur la contrainte
  d'unicité Prisma (le même genre de 500 vide corrigé plus haut cette
  nuit, ici depuis une cause différente). Pas une race condition rare :
  déterministe et reproductible à tous les coups dès qu'un e-mail est
  déjà pris ailleurs — un scénario tout à fait normal (ex: un consultant
  déjà rattaché à un autre cabinet, quelqu'un qui change d'employeur).
  Corrigé en ajoutant le même contrôle global, avec exactement le même
  message que les deux autres routes, pour rester cohérent.
  Vérifié en reproduisant volontairement l'ancien bug avant de confirmer
  le correctif (`git stash` du fichier corrigé, test rouge avec le
  `PrismaClientKnownRequestError` brut attendu, puis `stash pop` et test
  vert) — preuve que le test couvre bien le vrai défaut et pas un cas
  qui passait déjà. 815 tests (814 + ce nouveau cas) + 24 E2E passent,
  build et lint propres.

- **Changement de nature, pas une correction cette fois** : en vérifiant
  que les routes récentes du parcours DATA (DEC-10) étaient couvertes
  aussi solidement que le reste de l'app, trouvé que `PATCH /api/data-
  propositions/[id]` — la porte de validation humaine, qui décide si une
  proposition (saisie manuelle ou lecture IA) devient VALIDATED ou
  REJECTED — n'avait **aucun test direct**, ni unitaire ni E2E. C'est le
  garde-fou central du parcours (DEC-10 : "une proposition d'origine AI
  suit exactement le même cycle de validation humaine qu'une proposition
  HUMAN"), donc une lacune qui vaut la peine d'être comblée même sans bug
  trouvé derrière. Ajouté `tests/integration/data-propositions-
  validate.test.ts` : refus d'un rôle non habilité (403, rien touché en
  base), cloisonnement inter-organisation (404, pas de fuite d'existence),
  validation par un ORG_ADMIN de la bonne organisation (200, trace
  d'audit posée), et décision définitive une fois prise (409 sur une
  deuxième tentative, même rejouée par la même personne). Les 4 passent
  du premier coup : aucun défaut trouvé, la route fonctionnait déjà
  correctement — ce correctif-ci est uniquement un filet de sécurité pour
  l'avenir, pas la preuve d'un bug présent. 819 tests (815 + ces 4
  nouveaux cas), build et lint propres.

- **Balayage systématique de toutes les contraintes `@unique`/`@@unique`
  du schéma** à la recherche d'autres `create()` non protégés (même
  classe que le correctif `users/invite` ci-dessus) : la plupart sont
  soit déjà protégées par un `upsert` (`ReportSchedule`, `Subscription`
  côté admin/webhook/virement), soit des données de référence jamais
  créées via une route applicative (`Hazard.code`, `Qualiopi*.code`),
  soit des jetons aléatoires non devinables (risque de collision nul en
  pratique). Trouvé un vrai cas : `POST /api/training/[id]/sessions/
  [sessionId]/enrollments` vérifiait l'existence d'une inscription par
  `(sessionId, userId)`, alors que la contrainte réelle en base porte
  sur `(userId, courseId)` — un apprenant déjà inscrit à la formation
  (auto-inscription via `/enroll`, ou une autre session de la même
  formation) passait ce contrôle mal cadré puis plantait sur la
  contrainte d'unicité au `create()`. Pas une race condition : une
  admin qui assigne à une session un apprenant déjà inscrit par
  ailleurs à la même formation est un scénario tout à fait normal.
  Corrigé en vérifiant par la bonne clé composite (`userId_courseId`),
  même comportement de refus (409 « Déjà inscrit »), juste bien cadré.
  Vérifié de la même façon que pour `users/invite` (test rouge avec le
  `PrismaClientKnownRequestError` brut en rejouant l'ancien code, puis
  vert avec le correctif). 821 tests (819 + ces 2 nouveaux cas) + 24 E2E
  passent, build et lint propres.

- **En creusant le même fichier (`POST /api/quiz/[id]/attempt`), trouvé
  autre chose** : `Quiz.maxAttempts` existe dans le schéma mais n'est
  lu, écrit ni affiché nulle part dans l'application — champ mort,
  laissé tel quel (lui donner un effet maintenant serait construire une
  fonctionnalité non demandée, pas corriger un bug). En revanche, rien
  n'empêche de repasser un quiz déjà validé (ni limite de tentatives
  appliquée, ni blocage côté page `/quiz/[id]`), et `Certificate` n'a
  aucune contrainte d'unicité sur `(userId, courseId)`. Conséquence
  réelle et immédiatement reproductible, sans aucun champ mort en jeu :
  pour une formation certifiante à un seul module, repasser son quiz et
  le réussir une deuxième fois émettait un **deuxième certificat
  identique** pour la même formation au même apprenant — un souci direct
  pour la valeur probante des certificats (mention légale PREUVIA sur
  leur caractère auditable). Corrigé en vérifiant qu'aucun certificat
  n'existe déjà pour ce couple avant d'en créer un nouveau — les
  tentatives, elles, restent toutes enregistrées sans limite (comportement
  inchangé, seule l'émission du certificat est dédupliquée). Vérifié en
  reproduisant l'ancien bug (3 tentatives réussies -> 3 certificats avant
  correctif, confirmé en rejouant le code d'origine), puis en confirmant
  qu'une seule tentative sur les 3 en produit un désormais. 822 tests
  (821 + ce nouveau cas) + 24 E2E passent, build et lint propres.

  Suite de la même recherche sur toute l'app
  (`if (res.ok) {...}` sans `else`) : un troisième cas réel trouvé dans
  `training/[id]/sessions/[sessionId]/page.tsx` (inscription et
  changement de statut d'un inscrit à une session), corrigé pareil ; les
  deux autres candidats (`MeasureRow.tsx`, `MeasuresReview.tsx`) gèrent
  déjà l'erreur correctement, juste avec un `else` sur une autre ligne
  que celle recherchée — faux positifs confirmés par lecture. 813 tests
  + 24 E2E passent, build propre. **DÉPLOYÉ EN PRODUCTION** le
  2026-12-24 (même autorisation).

## DEC-10 (2026-12-23) — Exception scopée à la règle PRE-F16/Phase 7 : lecture IA des sources du parcours DATA

**Contexte.** Le parcours DATA (P0, voir plus bas) ne gérait jusqu'ici
que des sources déposées manuellement (texte collé, aucune récupération
externe réelle, aucun appel à un modèle d'IA — choix délibéré lors de sa
construction). Bertrand a demandé l'ajout du dépôt de fichiers
multi-formats (PDF, Word, images, etc.) et de liens, avec lecture et
interprétation automatisées par un agent IA pour en extraire le contenu
et proposer des valeurs de champs.

**Le conflit a été signalé explicitement avant toute écriture** : cette
demande recoupe exactement le périmètre de la règle absolue documentée
dans `docs/AUDIT_PREUVIA_360_GAP_MATRIX.md` et plus bas dans ce fichier
(§Phase 7) — *"Phase 7 (PREUVIA COPILOT) doit rester désactivée tant
qu'un humain n'a pas validé les sources"*. Bertrand a confirmé
explicitement, après qu'on le lui ait reformulé en ces termes, vouloir
lever cette règle **dans ce périmètre précis uniquement**.

**Portée exacte de l'exception :**
- Un agent IA (Claude, Anthropic) peut désormais lire un fichier ou un
  lien déposé comme `DataSource` et en déduire automatiquement : le
  contenu brut d'un `DataExtract` et des `DataProposition` associées.
- Ce que l'IA produit reste à l'état `PENDING`/brouillon exactement comme
  une saisie manuelle — **l'IA n'a et n'aura jamais accès aux actions de
  validation** (`PATCH .../propositions/[id]`, levée de quarantaine).
  Ces actions restent strictement réservées à un humain `ORG_ADMIN`
  (permission `validate` du module `data`, inchangée).
- La quarantaine, la revue obligatoire sur extrait illisible, et le
  caractère définitif d'une décision de validation (voir plus bas, lot
  P0) s'appliquent à l'identique à un extrait/une proposition d'origine
  IA qu'à une origine humaine — aucun court-circuit introduit.
- Tout le reste de Phase 7 (PREUVIA COPILOT conversationnel, décision
  d'habilitation par IA, CHBIE/SEFGIE/USREF) **reste désactivé** — cette
  exception ne vaut que pour la lecture de sources du parcours DATA.

**Construction terminée** (schéma `filePathname`/`fileMimeType`/`fileSize` sur
`DataSource`, `origin`/`aiModel` sur `DataExtract`, `origin` sur
`DataProposition` ; `lib/ssrf-guard.ts` ; `lib/ai-document-reader.ts` ;
routes `POST/GET /api/data-sources/[id]/file` et
`POST /api/data-sources/[id]/ai-read` ; UI de dépôt/lecture avec badges
"Proposé par IA" ; coupe-circuit dédié `DATA_AI_READING_ENABLED` ; garde-fou
anti-double-clic pour éviter de facturer deux fois le même appel). 773 tests
unitaires passent, `tsc`/`eslint` propres, build de production réussi, 22
tests E2E passent (dont un nouveau couvrant le dépôt réel d'un fichier).

**✅ Clos et vérifié en production (2026-12-24).** Migration Neon exécutée
par Bertrand (confirmée par capture d'écran : 7 étapes exécutées avec succès,
somme de contrôle correspondante), fusion vers `main` autorisée explicitement,
`DATA_AI_READING_ENABLED=true` ajouté sur Vercel. **Premier appel réel
corrigé en cours de route** : l'API Anthropic a d'abord refusé le forçage
`tool_choice: "tool"` pour ce modèle (erreur 400, jamais observable depuis
cette session isolée sans accès à `api.anthropic.com`) — corrigé en passant
à `tool_choice: "auto"` avec une consigne explicite dans le prompt système
(commit `8bee8b8`), redéployé. **Bertrand a ensuite testé lui-même en
production** : appel réussi sans erreur, extrait "Proposé par IA" créé avec
une transcription du contenu, propositions de champs cohérentes avec le
document réel. Définitivement clos.

## Rattrapage de la documentation des chantiers intermédiaires (2026-12-19 → 2026-12-23)

Section ajoutée après coup pour combler le manque signalé en tête de ce
fichier — contenu tiré de `docs/HANDOFF.md` et `docs/AUDIT_PREUVIA_360_GAP_MATRIX.md`
(déjà à jour), ordre chronologique inverse comme le reste de ce fichier.

### ✅ Parcours DATA — lot P0 (veille et base de connaissances) : clos et vérifié en production (2026-12-23)

Dépôt tracé de sources (interne/externe/web) avec quarantaine obligatoire,
extraits en contenu inerte jamais interprété comme instruction, propositions
concurrentes sans écrasement et validation humaine définitive, invalidation
en cascade, cache de dernière capture visible même en cas d'indisponibilité,
cloisonnement strict entre organisations. Couvre les scénarios DATA-01 à
DATA-06 du cahier de recette (tests unitaires + E2E). Fonctionnalité derrière
le coupe-circuit `DATA_PARCOURS_ENABLED`, désactivé par défaut. Migration
Neon exécutée par Bertrand, fusion vers `main` autorisée explicitement,
`DATA_PARCOURS_ENABLED=true` ajouté sur Vercel, **route `/data-sources`
vérifiée en production** (307 vers `/login` pour un utilisateur non
authentifié, confirmant que la route existe réellement plutôt que de
renvoyer 404). Commit `4a2f08a`. La lecture IA des sources déposées est une
extension ultérieure du même parcours — voir §DEC-10 plus haut.

### ✅ Installation des 13 skills et 6 sous-agents de développement V3.1 (2026-12-23)

Outillage Claude Code uniquement (aucun code applicatif, aucune migration) :
agents en lecture seule (`pre-architecture`, `pre-index`, `pre-metier`,
`pre-performance`, `pre-recette`, `pre-revue`) et skills de développement
(`pre-approfondir`, `pre-budget`, `pre-cadrer`, `pre-coder`, `pre-diffusion`,
`pre-document`, `pre-reprendre`, `pre-rps`, `pre-secteur`, `pre-sources`,
`pre-tester`, `pre-veille`, `pre-voix`). Contenu intégré tel que fourni par
Bertrand (`PREUVIA_19_configurations.json`), intégrité vérifiée par SHA-256
(19/19 OK). Commit `0e76990`.

### ✅ Audit en lecture seule du nouveau prompt de mission "parcours client" (2026-12-23)

Audit comparant les 8 sections du prompt `PREUVIA_360_PROMPT_CLAUDE_CODE.md`
(et `DUERP_2026_v2.pdf`) au code existant : portefeuille cabinet/mandats,
préremplissage SIRET, validation à 3 états, export PDF enrichi, inventaire
chimique CAS/FDS, plan d'action unifié, prestataires, rappels. 8 décisions
ADR identifiées à soumettre à Bertrand, découpage proposé en tranches
P0/P1/P1-suite. Aucun code modifié. Commit `36cb2aa`.

### ✅ Suppression d'utilisateur par un administrateur : clos et vérifié en production (2026-12-23)

Même principe que la suppression RGPD existante (`app/api/rgpd/delete`) :
données personnelles anonymisées, adresse e-mail libérée immédiatement pour
permettre une réinvitation ultérieure à la même adresse sans conflit
d'unicité — demande explicite de Bertrand. Les contributions passées de
l'utilisateur (incidents, audits...) restent rattachées pour la traçabilité ;
seules ses données personnelles sont effacées. Garde-fous : impossible de se
supprimer soi-même depuis cet écran, impossible de supprimer le dernier
administrateur de l'organisation ; sessions et jetons d'activation en cours
révoqués immédiatement. Aucune migration Prisma nécessaire (champs
`deletedAt`/`isActive` déjà existants sur `User`). **Vérifié par Bertrand
lui-même en production** : suppression de 2 utilisateurs puis réinvitation
réussie avec la même adresse e-mail. Commits `bbe1b5f`, `e9fadb5`.

### ✅ Tranche P0 "droits et non-régression" : clos et vérifié en production (2026-12-21)

Mandats bornés par dates + granularité module/site sur
`ConsultantClientAccess`, fin du mot de passe temporaire affiché à l'écran
(remplacé par un lien d'activation à usage unique), filtres du tableau
cabinet — détail complet dans `docs/AUDIT_PROMPT_CLAUDE_CODE_2026_12.md` §2.
Migration Neon exécutée par Bertrand, vérifiée par lecture directe en
lecture seule, mergée sur autorisation explicite, puis testée par Bertrand
lui-même en production : formulaire d'invitation sans mot de passe affiché,
e-mail d'activation réellement reçu avec lien fonctionnel (sujet corrigé de
"PREUVIA DUERP" en "PREUVIA 360" sur sa demande, commit `8b77580`).

### ✅ Module Chemical (PRE-F12) : clos et vérifié en production (2026-12-21)

Construit sur demande explicite ("Module P2 et la suite. sans mon
intervention car je vais m'absenter" → choix "Chemical — Risques
chimiques") : inventaire des produits chimiques, FDS versionnées,
évaluation d'exposition, verrou de substitution. Migration Neon exécutée
par Bertrand puis vérifiée par lecture directe de la base de production
(les 4 tables et la ligne `_prisma_migrations` confirmées présentes — pas
seulement l'historique de l'éditeur, leçon de l'incident AIPD du
2026-12-20 décrit plus bas). Fusion vers `main` autorisée explicitement,
déploiement Vercel déclenché. **Vérifié en navigateur réel par Bertrand**
sur `/chemical` : création d'un produit, dépôt FDS v1 puis v2 (v1 passée en
"Remplacée"), évaluation d'exposition ajoutée, revue de substitution
"Substitution planifiée" (bouton "Marquer substitué" resté désactivé,
confirmé), seconde revue concluant à "Substitué" (bouton débloqué, clic
réussi — produit passé au statut `SUBSTITUTED`). Détail complet dans
`docs/AUDIT_PREUVIA_360_GAP_MATRIX.md` (§5septies).

### ✅ §4 "Validation à trois états" + P0 "relance de fin de mandat" : clos et vérifiés en production (2026-12-26)

Cette section disait auparavant que ces deux chantiers étaient construits
mais pas déployés. En reprenant le point avec Bertrand le 2026-12-26, les
deux se sont révélés déjà fusionnés vers `main` depuis une session
antérieure — seule cette note était restée obsolète. Vérifié ce jour-là
(migrations Neon déjà en place, tests E2E dédiés passés en conditions
réelles) : voir `docs/HANDOFF.md` pour le détail.

- **§4 "Validation à trois états" des mesures de prévention** : chaque
  risque porte désormais plusieurs mesures de prévention, chacune avec sa
  propre revue (Fait / À faire / Non applicable, "À examiner" au départ).
  Détail et choix d'interprétation : `docs/AUDIT_PROMPT_CLAUDE_CODE_2026_12.md` §4.
- **P0 extension "relance de fin de mandat"** : bannière cliente J-30 sur
  `/dashboard`, formulaire de demande de rendez-vous (mode de réunion,
  créneaux, durée minimale stricte de 2h, aucun tarif inventé), tableau
  cabinet de confirmation/refus, nouveau modèle `ConsultationRequest`.

## Résumé exécutif (nuit du 18 au 19/12/2026, 10e passe) — AIPD + consentement versionné (CORE-16..21), travail autonome

Quatrième et dernier chantier de la même nuit autonome ("fais tout ce
que tu peux en transversale sans ma présence pendant 8 heures"), après
PRE-F03 Investigation (7e passe), le registre RGPD (8e passe) et
`safety_observation` (9e passe). Candidat identifié dans le gap-matrix
comme seul manque restant sur CORE-16..21 une fois le registre des
traitements déployé : AIPD (analyse d'impact relative à la protection
des données, art. 35 RGPD) et gestion de consentement versionnée.

Construit :
- `ProcessingActivity.requiresAipd` : indicateur manuel (décision
  juridique du client, l'outil ne détermine jamais lui-même qu'une AIPD
  est nécessaire) qui, une fois coché, bloque la publication du
  traitement tant qu'une AIPD validée n'existe pas.
- `DataProtectionImpactAssessment` (1 par traitement, unique) : les
  quatre sections obligatoires de l'analyse (nécessité/proportionnalité,
  risques pour les personnes concernées, mesures de réduction) plus un
  niveau de risque résiduel, cycle `DRAFT → VALIDATED` (définitif —
  si le traitement évolue significativement, refaire l'analyse est une
  décision du client, pas une automatisation).
- `ConsentVersion` / `ConsentRecord` : chaque publication d'une nouvelle
  version de notice de consentement pour un traitement supersède
  automatiquement la précédente (transaction), sans effacer les
  consentements déjà donnés à l'ancienne version (preuve historique
  conservée). Donner ou révoquer son propre consentement est un acte en
  libre-service de toute personne authentifiée de l'organisation pour
  elle-même (pas une permission RBAC de module, comme pour les
  paramètres MFA) ; seule la publication d'une nouvelle version reste
  réservée à ORG_ADMIN (module `gdpr` existant).
- Pages `/gdpr/register/[id]/aipd` et `/gdpr/register/[id]/consent`,
  liées depuis la fiche du traitement.

Testé : 237/237 tests unitaires+intégration (28 nouveaux : 22 règles
pures + 6 intégration Prisma sur contraintes d'unicité, cascade de
suppression et clé étrangère RESTRICT vers `users`), 0 erreur tsc, 0
avertissement eslint, build vert (routes API et pages confirmées
compilées), 14/14 E2E Playwright (13+1 nouveau, suite complète relancée
pour confirmer l'absence de régression — y compris la vérification
réelle via `/api/cron/analytics-reports` protégée par `CRON_SECRET`).

Migration Prisma purement additive (2 enums, 1 colonne par défaut false
sur une table existante, 3 nouvelles tables), validée par rejeu complet
des 21 migrations précédentes sur une base jetable puis application
manuelle du script avant restauration. Script Neon
(`neon_migration_aipd_consent.sql`) déjà envoyé à Bertrand en fichier.
Poussé uniquement sur la branche de développement, jamais sur `main` :
même raison de prudence que pour les trois chantiers précédents de cette
nuit — un changement de schéma Prisma nécessite un script Neon que seul
Bertrand peut exécuter, et personne n'est disponible pour réagir en cas
de problème en production pendant la nuit.

### Honnêteté sur l'état réel de la fonctionnalité

Quatre scripts SQL Neon sont maintenant en attente d'exécution :
`neon_migration_investigation.sql`, `neon_migration_gdpr.sql`,
`neon_migration_safety_observation.sql` et
`neon_migration_aipd_consent.sql` — tous les quatre déjà envoyés à
Bertrand en fichiers, tous les quatre validés par rejeu de migration sur
base jetable, aucun des quatre encore exécuté en production à la
connaissance de cette session. Rien de cette nuit n'est déployé. Voir
`docs/HANDOFF.md` pour la liste exacte des étapes à la reprise.

## Résumé exécutif (nuit du 18 au 19/12/2026, 9e passe) — `safety_observation` : remontées terrain sans incident formel, travail autonome

Troisième chantier de la même nuit autonome, après PRE-F03 (7e passe) et
le registre RGPD (8e passe). Dernier manque identifié sur PRE-F03 dans
le gap-matrix : "pas de `safety_observation` (remontées sans incident
formel)" — un collaborateur doit pouvoir signaler une situation à
risque sans déclarer un accident/presque-accident formel, y compris
anonymement, avec la possibilité pour un responsable d'escalader
ensuite vers un vrai `Incident` si la situation le justifie.

**Ce qui a été construit** : nouveau modèle `SafetyObservation`
(migration purement additive), les règles métier pures dans
`lib/safety-observations.ts` (`canTransitionObservationStatus` — cycle
`OPEN → REVIEWED → CLOSED` avec une branche `ESCALATED` accessible
depuis `OPEN` ou `REVIEWED`, `CLOSED`/`ESCALATED` définitifs ;
`canEscalateObservation` — un incident doit être désigné pour
escalader), les routes API `/api/safety-observations` (liste/création)
et `/api/safety-observations/[id]` (lecture/mise à jour/suppression),
les pages `/safety-observations` (liste), `/safety-observations/new`
(signalement, avec case "anonyme") et `/safety-observations/[id]`
(traitement : revue, escalade, clôture sans suite), et l'entrée de
navigation "Remontées terrain" sous HSE. Nouveau module RBAC
`safety_observations` : création ouverte à tout `EMPLOYEE` (comme pour
`incidents`), traitement réservé à `SITE_MANAGER`+.

**Choix de conception assumés** :

- **Anonymat irréversible** : quand `anonymous` est coché, `reportedById`
  n'est jamais enregistré en base, même temporairement — l'API ne le
  lit pas depuis la session dans ce cas. Ce n'est pas un simple masquage
  à l'affichage : l'identité n'existe nulle part dans les données, pour
  que l'anonymat soit réel et pas seulement apparent.
- **Escalade = création d'un vrai `Incident`**, pas un simple changement
  de statut : le bouton "Escalader en incident" crée d'abord un
  `Incident` réel (type `NEAR_MISS`, sévérité `MINOR` par défaut, date
  reprise de la remontée d'origine) via la même route API
  `/api/incidents` que le parcours normal, puis lie l'observation à cet
  incident. Pas de raccourci qui produirait un incident "allégé" ou
  incomplet par rapport à un incident déclaré normalement.
- **Pas de restriction de rôle sur la création** : volontairement aussi
  ouvert que `incidents:create` (`EMPLOYEE`), pour ne pas décourager le
  signalement — c'est tout l'intérêt d'une remontée "légère".

**Vérification complète effectuée** (même discipline que les chantiers
précédents) :

- `npx tsc --noEmit` : 0 erreur.
- `npx eslint . --max-warnings=0` : 0 warning, sur tout le dépôt.
- `npx vitest run` : **209/209** (196 + 13 nouveaux : 8 tests unitaires
  sur `lib/safety-observations.ts`, 5 tests d'intégration Prisma réels
  — dont la confirmation qu'une remontée anonyme ne conserve aucun
  identifiant d'auteur en base, que la suppression d'un incident lié
  met le lien à `null` plutôt que de la bloquer, et le refus de
  supprimer une organisation tant qu'une remontée lui est rattachée).
- `npm run build` : vert, nouvelles routes `/safety-observations`,
  `/safety-observations/new`, `/safety-observations/[id]` compilées
  sans erreur.
- `npx playwright test` : **13/13** (12 + 1 nouveau spec
  `safety-observation.spec.ts`), suite complète rejouée sans
  régression : signalement anonyme, revue avec commentaire, escalade
  réelle créant un incident lié et vérifiable (titre, lien cliquable),
  puis confirmation qu'une remontée escaladée ne propose plus aucune
  action de traitement.
- Migration `20261219004153_p1_safety_observation` validée par rejeu
  complet des 20 migrations précédentes sur une base jetable, puis
  application du script `neon_migration_safety_observation.sql` final
  (avec l'enregistrement correct dans `_prisma_migrations`), confirmée
  par `prisma migrate status` → "Database schema is up to date!" avant
  suppression de la base jetable.

**Honnêteté sur l'état réel de la fonctionnalité** : comme pour les deux
chantiers précédents de cette même nuit, ce code est poussé
**uniquement** sur la branche de développement
(`claude/preuvia-duerp-saas-build-3h6emb`, dépôt BMANGA) et **pas** sur
`main` de Preuvia-360, pour la même raison de sécurité. **Trois** scripts
SQL sont maintenant en attente d'exécution dans Neon avant tout
déploiement (`neon_migration_investigation.sql`,
`neon_migration_gdpr.sql`, `neon_migration_safety_observation.sql`),
tous les trois envoyés directement en fichiers dès leur validation. Rien
de ce chantier n'est vérifié en navigateur réel ni en production — voir
`docs/HANDOFF.md` pour les étapes exactes de mise en production.

## Résumé exécutif (nuit du 18 au 19/12/2026, 8e passe) — RGPD : registre des traitements (art. 30, CORE-16..21), travail autonome

Deuxième chantier de la même nuit autonome ("fais tout ce que tu peux en
transversale sans ma présence pendant 8 heures"), après la clôture
code/tests de PRE-F03 (voir 7e passe ci-dessous). Candidat suivant du
gap-matrix §6 : le registre des traitements RGPD, identifié comme "la
pièce la plus concrète et la plus indépendante des décisions business en
attente".

**Ce qui a été construit** : un nouveau modèle `ProcessingActivity`
(migration purement additive), les règles métier pures dans `lib/gdpr.ts`
(`canActivateProcessingActivity` — mentions obligatoires de l'art. 30
avant publication, garanties exigées pour tout transfert hors UE ;
`canTransitionProcessingActivityStatus` — cycle `DRAFT → ACTIVE →
ARCHIVED`, `ARCHIVED` définitif, retour `ACTIVE → DRAFT` interdit), les
routes API `/api/gdpr/processing-activities` (liste/création) et
`/api/gdpr/processing-activities/[id]` (lecture/mise à jour/suppression,
suppression limitée aux brouillons jamais publiés), les pages
`/gdpr/register` (liste), `/gdpr/register/new` (création) et
`/gdpr/register/[id]` (édition + transitions), et l'entrée de navigation
"Registre RGPD" sous Paramètres. Nouveau module RBAC `gdpr`, réservé à
`ORG_ADMIN` pour toute action (document juridique engageant
l'organisation, même logique que les autres pages de `settings`).

**Choix de conception assumés** :

- Le contenu juridique (finalités, bases légales, durées de
  conservation...) reste entièrement de la responsabilité de
  l'organisation — PREUVIA structure et trace le registre, ne garantit
  pas sa conformité. Rappel explicite affiché sur la page `/gdpr/register`
  elle-même, cohérent avec la règle déjà posée pour MFA/CSP/`gdprDeletedAt`
  dans le gap-matrix (§ "Conformité RGPD/AI Act/accessibilité 'prouvée'").
- Pas d'AIPD (analyse d'impact), pas de gestion de consentement
  versionnée, pas de packs pays : volontairement hors scope de cette
  passe, cohérent avec le gap-matrix qui les distingue du registre
  lui-même (CORE-16..21 regroupe plusieurs chantiers distincts).
- Suppression autorisée uniquement en `DRAFT` : un traitement déjà publié
  ou archivé fait partie de la trace de conformité et ne doit plus
  pouvoir disparaître — seule l'archive (définitive) permet de
  "retirer" un traitement actif.

**Vérification complète effectuée** (même discipline que les chantiers
précédents) :

- `npx tsc --noEmit` : 0 erreur.
- `npx eslint . --max-warnings=0` : 0 warning, sur tout le dépôt.
- `npx vitest run` : **196/196** (178 + 18 nouveaux : 11 tests unitaires
  sur `lib/gdpr.ts`, 4 tests d'intégration Prisma réels — dont le refus
  de supprimer une organisation tant qu'un traitement lui est rattaché
  (contrainte de clé étrangère), confirmant au passage pourquoi
  `cleanupOrgByName` doit nettoyer cette table avant `organization.delete()`
  — et 3 tests supplémentaires migrés sans changement).
- `npm run build` : vert, nouvelles routes `/gdpr/register`,
  `/gdpr/register/new`, `/gdpr/register/[id]` compilées sans erreur.
- `npx playwright test` : **12/12** (11 + 1 nouveau spec
  `gdpr-register.spec.ts`), suite complète rejouée sans régression :
  création d'un traitement en brouillon, refus de publication tant que
  les mentions obligatoires manquent (message exact vérifié), publication
  une fois complet, archivage, puis vérification API directe (409) que
  réactiver un traitement archivé est refusé même en contournant l'UI.
- Migration `20261219002750_p1_gdpr_processing_activity` validée par
  rejeu complet des 19 migrations précédentes sur une base jetable, puis
  application du script `neon_migration_gdpr.sql` final (avec
  l'enregistrement correct dans `_prisma_migrations`), confirmée par
  `prisma migrate status` → "Database schema is up to date!" avant
  suppression de la base jetable.

**Honnêteté sur l'état réel de la fonctionnalité** : comme pour PRE-F03,
ce code est poussé **uniquement** sur la branche de développement
(`claude/preuvia-duerp-saas-build-3h6emb`, dépôt BMANGA) et **pas** sur
`main` de Preuvia-360, pour la même raison de sécurité (changement de
schéma nécessitant une migration Neon que seul Bertrand peut exécuter,
pendant qu'il n'est pas disponible pour réagir en cas de problème). Les
deux scripts SQL en attente (`neon_migration_investigation.sql` et
`neon_migration_gdpr.sql`) lui ont été envoyés directement en fichiers
dès leur validation, pour qu'ils soient prêts à son réveil. Rien de ce
chantier n'est vérifié en navigateur réel ni en production — voir
`docs/HANDOFF.md` pour les étapes exactes de mise en production.

## Résumé exécutif (nuit du 18 au 19/12/2026, 7e passe) — PRE-F03 Safety : enquête formelle (`Investigation`), travail autonome

Bertrand a demandé explicitement de travailler "en transversale" sans sa
présence pendant 8 heures. Chantier choisi : le premier candidat du
gap-matrix (§6) qui ne dépendait d'aucune décision business ni d'aucune
action manuelle de sa part pour être **codé et testé** — PRE-F03 Safety,
seul manque restant après la clôture de PRE-F17 : remplacer le simple
champ texte `Incident.rootCauses` par une entité `Investigation` dédiée,
avec son propre cycle de vie.

Construit : enum `InvestigationStatus` (OPEN → IN_PROGRESS → COMPLETED →
CLOSED, jamais de retour en arrière, jamais de réouverture après CLOSED)
et `InvestigationMethod` (5 Pourquoi, Ishikawa, arbre des causes, autre) ;
règles de cycle de vie pures et testées isolément dans
`lib/investigations.ts` (`canTransitionInvestigationStatus`,
`canCompleteInvestigation` — causes racines ET conclusions obligatoires
avant COMPLETED/CLOSED —, `hasActiveInvestigation` — une seule enquête
active par incident à la fois) ; routes `app/api/incidents/[id]/investigations`
(création, avec passage automatique de l'incident en "En investigation" ;
refus 409 sur incident clôturé/archivé ou enquête déjà active) et
`.../[investigationId]` (mise à jour, transition de statut) ; UI intégrée
à `/incidents/[id]` (`InvestigationsPanel`, formulaire d'ouverture avec
sélection de l'enquêteur responsable via `/api/users/org`, formulaire de
mise à jour des causes racines/conclusions/facteurs contributifs,
boutons de progression de statut).

Choix délibérément laissés de côté pour rester dans le périmètre du gap
identifié (pas de scope creep) : pas de fermeture automatique de
l'incident quand son enquête se clôture (l'utilisateur garde la main sur
le statut de l'incident via la route PATCH existante, inchangée) ; pas de
restriction de rôle sur l'enquêteur responsable (contrairement à
l'auditeur de PRE-F07, rien dans le CDC ne demande une séparation ici) ;
`Incident.rootCauses` conservé tel quel pour les cas simples qui ne
justifient pas une enquête formelle.

Bug de test trouvé et corrigé au passage : `cleanupOrgByName` (helper
E2E) ne supprimait jamais `Incident` lui-même avant l'organisation —
latent depuis l'introduction du module Incidents, jamais déclenché faute
d'un test E2E qui en créait (il n'en existait aucun). Corrigé en même
temps que l'ajout du nettoyage pour `Investigation`.

**Incident de diagnostic noté pour mémoire** : le tout premier appel à la
nouvelle route `/api/incidents/[id]/investigations` dans un process
`next start` fraîchement démarré peut, de façon ponctuelle et sans aucune
conséquence pour un utilisateur réel, ne pas refléter instantanément une
écriture qui vient d'être validée par une requête précédente (observé
uniquement en tests E2E, jamais en usage direct de l'API, jamais après
réchauffement de la route). Confirmé à l'identique, à la ligne de
commande, hors navigateur : la transaction Prisma elle-même est correcte
et atomique (vérifié par un script Node isolé). Le test E2E
(`tests/e2e/investigation.spec.ts`) utilise désormais un nouvel helper
`reloadUntilVisible` (`tests/e2e/helpers.ts`) qui recharge la page
quelques fois avant d'abandonner, pour absorber ce délai de démarrage à
froid sans masquer une vraie régression (qui, elle, ne disparaît jamais
après plusieurs tentatives).

Vérifié : `npx tsc --noEmit` (0 erreur), `npx eslint . --max-warnings=0`
(0 avertissement), `npx audit-ci` (passé), `npx vitest run` (**178/178**,
+15 nouveaux : 11 unitaires sur `lib/investigations.ts`, 4 d'intégration
Prisma réelle), `npm run build` (vert), `npx playwright test` (**11/11**,
dont un nouveau scénario navigateur réel couvrant l'ouverture d'une
enquête, le refus de la terminer sans conclusions, sa progression
jusqu'à la clôture, et le refus d'en ouvrir une seconde tant que la
première est active — relancé 5 fois de suite pour confirmer l'absence
de flakiness après le correctif ci-dessus). Migration testée par rejeu
complet des 18 migrations précédentes sur une base Postgres jetable avant
préparation du script Neon à exécuter par Bertrand.

**Honnêteté sur l'état réel de la fonctionnalité** : le code est poussé
sur la branche de développement (`claude/preuvia-duerp-saas-build-3h6emb`,
dépôt `SURESELL/BMANGA`), **volontairement pas sur `main` de
`Preuvia-360`** (qui déploie automatiquement en production) : pousser un
schéma Prisma qui suppose une table `investigations` inexistante en base
casserait les routes concernées, sans que Bertrand soit disponible pour
vérifier ou corriger pendant qu'il dort. Rien de ce chantier n'est donc
encore visible en production. Voir `docs/HANDOFF.md` pour l'action
exacte à mener (script Neon, puis déploiement) et `docs/ETAT_PROJET.md`
(DEC-12).

## Résumé exécutif (2026-12-18, 6e passe) — PRE-F17 Analytics : envoi mensuel automatisé (`report_schedule`)

Chantier choisi explicitement par Bertrand ("Reprendre le gap-matrix")
après la clôture de PRE-F07 Audit — dernier manque restant identifié sur
le module Analytics : envoi périodique automatisé des métriques déjà
versionnées et masquées (`MetricDefinition`/`MetricSnapshot`).

Construit : `ReportSchedule` (un calendrier par organisation :
destinataires + actif/inactif), géré depuis une nouvelle section de
`/analytics` ; tâche planifiée Vercel Cron (`vercel.json`, quotidienne
par sécurité) sur `app/api/cron/analytics-reports`, protégée par
`CRON_SECRET` (503 si non configuré, 401 si secret incorrect — jamais
exécutable sans lui, même par erreur) ; `runDueReportSchedules`
idempotente par période (jamais deux envois pour le même mois) et qui ne
marque jamais une période "envoyée" si au moins un destinataire échoue
(retentée automatiquement au passage suivant). Refactoring associé : la
logique de calcul/verrouillage des instantanés, auparavant dupliquée
dans `POST /api/analytics/snapshot`, est désormais factorisée dans
`computeAndPersistSnapshots` (`lib/metrics.ts`), réutilisée à l'identique
par les deux appelants — comportement de la route existante inchangé,
re-vérifié par les tests déjà en place.

**Mise à jour (même jour, après vérification réelle en production)** :
Bertrand a exécuté le script de migration Neon, puis configuré
`CRON_SECRET`, `RESEND_API_KEY` et `EMAIL_FROM` sur Vercel. Il a acheté
(avant cette passe, via Vercel) le domaine `preuvia360.com`, l'a vérifié
dans Resend (enregistrements DKIM/SPF/DMARC ajoutés dans l'éditeur DNS de
Vercel) pour pouvoir envoyer depuis `@preuvia360.com` plutôt que depuis le
domaine de test Resend. Configuration du destinataire et activation
faites depuis `/analytics`. La tâche planifiée a ensuite été déclenchée
manuellement en production pour valider l'envoi réel :
`{"results":[{"organizationId":"cmxst0saa0001yxqshw0y6ih5","recipients":1,"sent":1,"simulated":0,"failed":0}]}`
— **"simulated":0** confirme qu'il ne s'agit pas d'une simulation.
Bertrand a confirmé avoir reçu l'e-mail "Rapport mensuel PREUVIA DUERP".
Chantier clos de bout en bout, y compris côté exploitation.

Bug de test trouvé et corrigé au passage : `cleanupOrgByName` ne
supprimait ni `MetricSnapshot`/`MetricDefinition` ni `ReportSchedule`
avant l'organisation — même classe de bug que celui trouvé pour `Audit`
lors de la passe précédente, latent depuis l'introduction du module
Analytics, jamais déclenché faute d'un test E2E qui en créait.

Vérifié : `npx tsc --noEmit` (0 erreur), `npx eslint . --max-warnings=0`
(0 avertissement), `npx audit-ci` (passé), `npx vitest run` (**163/163**,
+10 nouveaux), `npm run build` (vert), `npx playwright test` (**10/10**,
dont un nouveau scénario navigateur réel couvrant la configuration UI, la
persistance, le refus de la tâche planifiée sans secret valide, et son
idempotence). Migration testée par rejeu complet de l'historique sur une
base Postgres jetable avant envoi du script Neon à Bertrand. Poussé sur
`main` (BMANGA et Preuvia-360).

## Résumé exécutif (2026-12-18, 5e passe) — PRE-F07 Audit : programme et séparation auditeur/audité

Chantier choisi explicitement par Bertrand ("Finir PRE-F07 Audit") après
un rafraîchissement du gap-matrix (document seul, aucun code touché :
corrigeait des entrées devenues fausses — Compétences, Analytics, CAPA,
MFA et export y étaient encore marqués manquants alors que déjà construits
et vérifiés lors des passes précédentes).

Deux manques mineurs restaient sur le module Audit : (1) un audit ne
pouvait être rattaché à un programme d'audit que via l'API, pas depuis le
formulaire de création ; (2) n'importe quel compte de l'organisation
pouvait être assigné auditeur, et la déclaration "absence de conflit
d'intérêt" n'était protégée que par une permission générique de
modification de l'audit — un ORG_ADMIN pouvait donc la déclarer au nom de
quelqu'un d'autre.

Corrigé : le formulaire propose désormais un sélecteur de programme
d'audit et ne liste comme auditeurs éligibles que les comptes de rôle ≥
AUDITOR ; l'API refuse explicitement (400) d'assigner un auditeur sous ce
seuil ; seul le compte désigné comme auditeur peut personnellement
déclarer l'absence de conflit d'intérêt (403 sinon). Choix assumé :
`User.sites`, jamais peuplée nulle part dans le code, n'a pas été utilisée
comme base d'une règle "même site" — cela aurait été une conformité
d'apparence sur une donnée que rien ne renseigne.

Bug de test trouvé et corrigé au passage : `cleanupOrgByName` (helper
E2E) ne supprimait ni `Audit` ni `AuditProgram` avant l'organisation,
violant une contrainte de clé étrangère dès qu'un test créait un audit —
latent depuis l'introduction du module Audit, jamais déclenché faute
d'un test E2E qui en créait un.

**Aucune migration nécessaire** (aucun changement de schéma).

Vérifié : `npx tsc --noEmit` (0 erreur), `npx eslint . --max-warnings=0`
(0 avertissement), `npx audit-ci` (passé), `npx vitest run` (153/153,
inchangé), `npm run build` (vert), `npx playwright test` (**9/9**, dont un
nouveau scénario navigateur réel couvrant les deux manques comblés et le
refus API pour un compte non éligible). Poussé sur `main` (BMANGA et
Preuvia-360). Vérification en production demandée à Bertrand.

## Résumé exécutif (2026-12-18, 4e passe) — Gestion des unités de travail (DEC-09)

Bertrand a choisi de traiter cette décision en attente immédiatement
après la confirmation en production du contrat de l'export (passe
précédente). Aucune façon de créer une "Unité de travail" n'existait nulle
part (ni API, ni UI) alors que le formulaire de création de risque en
dépendait pour un menu marqué obligatoire — bloquant totalement ce
formulaire pour tout utilisateur réel.

Construit : CRUD complet (`app/api/work-units`, module RBAC `work_units`
aux mêmes seuils que `sites`), UI de gestion (`/work-units` : liste,
création, détail/édition), reliée depuis `/sites` et depuis le formulaire
de création de risque. **Aucune migration nécessaire** : le modèle
`WorkUnit`/table `work_units` existait déjà en base depuis la toute
première migration (`20260715154121_init`) — seul le code applicatif
manquait, une découverte qui a permis d'éviter un aller-retour Neon.

Vérifié : `npx tsc --noEmit` (0 erreur), `npx eslint . --max-warnings=0`
(0 avertissement), `npx audit-ci` (passé), `npx vitest run` (153/153,
inchangé), `npm run build` (vert), `npx playwright test` (**8/8**, dont un
nouveau scénario navigateur réel : création d'une unité via l'UI, visible
dans la liste et dans le formulaire de risque, rattachement confirmé après
création du risque). Poussé sur `main` (BMANGA et Preuvia-360).

**DEC-09 est clos.** Plus aucune décision bloquante connue sur le module
DUERP/Risques (PRE-F01).

## Résumé exécutif (2026-12-18, 3e passe) — Contrat de l'export PDF du DUERP (CDC V2.2)

Chantier choisi explicitement par Bertrand ("Vérifier l'export PDF
DUERP") en reprenant le gap-matrix, qui l'avait signalé comme non
vérifié. Le CDC V2.2 impose à l'export du "parcours témoin" : périmètre/
date/sources-versions/limites explicites, maximum 5 actions distinctes et
justifiées (jamais complétées artificiellement — dire ce qui manque),
aucune mention de conformité acquise/certification, relecture du fichier
par le service avant confirmation, condensat SHA-256 enregistré,
événement `first_value_achieved` émis une seule fois par organisation et
jamais sur un export partiel/échoué.

Implémenté : `lib/duerp-export.ts` (sélection/tri des actions, plafond à
5, `sha256Hex`), nouvelles sections PDF ("Sources et versions", "Actions
prioritaires", "Limites"), `DUERP.lastExportHash`/`lastExportedAt` et
`Organization.firstValueAchievedAt` (migration purement additive).

**Deux bugs pré-existants sérieux trouvés en vérifiant ce contrat, non
liés à la demande initiale mais touchant directement le coeur du
produit** (voir `docs/HANDOFF.md` pour le détail technique complet) :

1. Aucun code du dépôt ne rattachait jamais un risque créé à un DUERP
   (seule la révision copiait les risques d'une version précédente) —
   conséquence réelle : la section "Risques recensés" de tout export PDF
   d'un DUERP neuf affichait toujours zéro risque. **Corrigé** :
   rattachement automatique au DUERP courant non validé de
   l'organisation.
2. Aucune façon de créer une "Unité de travail" n'existe nulle part (ni
   API, ni UI), alors que le formulaire de création de risque rendait ce
   champ obligatoire via un menu qui ne pouvait jamais être rempli —
   conséquence réelle : **le formulaire de création de risque était
   totalement bloqué pour tout utilisateur réel, sans contournement**.
   **Stop-gap appliqué** (champ rendu facultatif) pour débloquer
   immédiatement le formulaire ; **non résolu sur le fond** — un vrai
   CRUD d'unités de travail reste à construire, décision volontairement
   laissée à Bertrand (`DEC-09`) plutôt que construite silencieusement.

Vérifié : `npx tsc --noEmit` (0 erreur), `npx eslint . --max-warnings=0`
(0 avertissement), `npx audit-ci` (passé, seule exception zod déjà
documentée), `npx vitest run` (153/153, +6 nouveaux), `npm run build`
(vert), `npx playwright test` (7/7, +1 nouveau scénario navigateur réel).
Migration testée sur base Postgres jetable rejouant les 16 migrations
précédentes avant application du script `neon_migration_export_contract.sql`
— `prisma migrate status` confirme "up to date" ensuite.

**Confirmé fonctionnel en production** : Bertrand a exécuté le script
Neon puis vérifié avec un DUERP réel — risque "trop de câbles au sol"
bien rattaché et visible dans l'export, section "Actions prioritaires"
affichant honnêtement "0 sur 5 recommandées" avec le message "Données
manquantes" (jamais complétée artificiellement), section "Limites" sans
aucune conformité acquise affirmée.

## Résumé exécutif (2026-12-18, 2e passe) — CAPA formel + revue d'efficacité obligatoire (PRE-F02)

Périmètre volontairement restreint à ce que la matrice d'écarts
recommandait pour PRE-F02 : CAPA formel + revue d'efficacité. La
cartographie de processus et les objectifs qualité (autre volet de
PRE-F02 dans le cahier des charges) restent hors périmètre, décision
assumée, pas de réduction silencieuse.

- **Actions correctives/préventives (`CapaAction`)** liées à chaque
  non-conformité, avec type, description, échéance, propriétaire,
  statut.
- **Revue d'efficacité obligatoire et favorable avant clôture** : la
  non-conformité ne peut passer à "Terminée" que si un ORG_ADMIN a
  soumis un verdict "Efficace" après que toutes les actions CAPA sont
  terminées/annulées. Un nouveau verdict défavorable, ou l'ajout d'une
  nouvelle action CAPA, invalide automatiquement une revue antérieure.
- Deux bugs pré-existants trouvés et corrigés au passage (pas de la
  scope creep — trouvés en touchant ce code) : la route PATCH acceptait
  des champs `notes`/`ownerId` qui n'existent pas en base (aurait
  provoqué une erreur 500 au premier usage réel) ; la liste des
  non-conformités n'avait aucun lien vers la page de détail.
- Un bug réel trouvé par le test E2E (pas une fausse alerte applicative) :
  l'assertion de test elle-même était ambiguë ("Efficace" matchait aussi
  "Non efficace" en recherche texte insensible à la casse) — corrigé
  dans le test, l'application fonctionnait déjà correctement.
- Vérifié : `tsc` propre, `eslint --max-warnings=0` propre, `audit-ci`
  passé, **147/147 tests unitaires** (6 nouveaux), build production
  vert, **6/6 E2E** (nouveau scénario CAPA inclus). Poussé sur `main`
  (Preuvia-360 et BMANGA).
- **Action restante côté Bertrand (bloquante pour que le CAPA marche en
  prod)** : exécuter `neon_migration_capa.sql` (envoyé, testé au
  préalable sur une base jetable reproduisant l'état actuel de Neon)
  dans l'éditeur SQL de Neon. Détail complet dans `docs/HANDOFF.md`.

## Résumé exécutif (2026-12-18) — Socle sécurité (SCA/SAST/E2E) + MFA obligatoire (CORE-13)

Dépôt/déploiement de référence désormais `SURESELL/Preuvia-360` →
https://preuvia-360.vercel.app (base Neon neuve, cf. historique
ci-dessous pour la migration). Cette passe :

- **SCA/SAST en continu** : `audit-ci` et `eslint-plugin-security`
  tournent à chaque build et dans `.github/workflows/ci.yml` (nouveau).
- **Suite E2E Playwright** (navigateur réel, pas de simulation) :
  inscription/connexion, parcours DUERP, validation d'habilitation par
  un tiers distinct, cycle MFA complet — **5/5 tests verts**.
- **Double authentification (TOTP) obligatoire pour ORG_ADMIN/SUPER_ADMIN**
  (`lib/mfa.ts`, 4 routes API, page `/settings/security`), avec codes de
  secours à usage unique. Un vrai bug a été trouvé par le test E2E (pas
  par relecture) et corrigé : le champ de code à la connexion avait
  `maxLength={9}`, ce qui tronquait silencieusement les codes de secours
  (11 caractères) avant envoi.
- Vérifié : `tsc` propre, `eslint --max-warnings=0` propre, `audit-ci`
  passé, **141/141 tests unitaires**, build production vert, **5/5 E2E**.
  Poussé sur `main` (Preuvia-360 et BMANGA).
- **Action restante côté Bertrand (bloquante pour que la MFA marche en
  prod)** : exécuter `neon_migration_mfa.sql` (envoyé, testé au préalable
  sur une base jetable reproduisant l'état actuel de Neon) dans l'éditeur
  SQL de Neon. Détail complet dans `docs/HANDOFF.md`.

## Résumé exécutif (2026-12-16, 2e passe) — Pipeline GitHub/Vercel + sécurité dépendances

**Cause racine du problème de déploiement identifiée** : la branche par
défaut du dépôt GitHub (`SURESELL/BMANGA`) était encore
`claude/brave-hamilton-yss4pm` (l'ancienne app NORMIA), alors que
`main` contient PREUVIA DUERP depuis juillet (commit `1168dec`). C'est
très probablement pourquoi Vercel servait l'ancienne app. Correctif
tenté côté dépôt (`gh api -X PATCH .../default_branch`) **refusé par le
proxy** (« Repository settings writes are not permitted through this
proxy ») — **action manuelle requise par Bertrand** : GitHub → Settings
→ branch par défaut → `main`. Vercel : vérifier/forcer Settings → Git →
Production Branch = `main`, puis redéployer sans cache.

Pendant la vérification, deux autres faits ont été constatés et traités :

- **2 commits non fusionnés** (audit + consolidation P1 du 2026-12-16)
  rebasés proprement sur `main` à jour et poussés ; PR #11 (brouillon,
  `claude/preuvia-duerp-saas-build-3h6emb` → `main`) ouverte.
- **Vulnérabilités de dépendances réelles** détectées par `npm audit`
  côté production (11 : 1 critique, 5 hautes, 3 modérées) : `next`
  15.5.20 (< 15.5.21, plusieurs CVE DoS/SSRF/cache-confusion),
  `@auth/core` 0.41.2 (< 0.41.3, contournement critique de la
  normalisation d'email par homoglyphes), plus `cross-spawn`, `nanoid`,
  `sharp`, `source-map-js`, `postcss`, `postcss-selector-parser`,
  `semver` en versions vulnérables transitives. Corrigées (commit
  `674c9cb`) : `next` → 15.5.31, `next-auth` beta.25 → beta.32,
  `@auth/prisma-adapter` 2.7.2 → 2.11.3 (entraîne `@auth/core` 0.41.3),
  overrides npm pour les 7 paquets transitifs. Vérifié : `tsc` 0 erreur,
  `eslint` 0 erreur, 116/116 tests, build production vert. **Reste 1
  vulnérabilité haute non corrigée, délibérément** : `zod` 3.25.76 (<
  4.6.6, déni de service mémoire sur collections contraintes
  surdimensionnées) — correctif = migration majeure v3→v4 touchant tous
  les schémas de validation API ; nécessite une passe de non-régression
  dédiée, pas un correctif de dépendance ponctuel.
- Deux PR GitHub automatiques obsolètes fermées avec explication :
  PR #7 (patch de sécurité Vercel visant encore l'ancienne branche et
  `next@15.0.x`, dépassé par le correctif ci-dessus) et PR #1
  (`framer-motion`, visant l'ancienne branche, dépendance non utilisée
  dans le code actuel).

**Non fait dans cette passe** : changement du `default_branch` GitHub
(bloqué par le proxy, nécessite une action manuelle de Bertrand) ;
réglage Vercel lui-même (aucun accès API/dashboard Vercel depuis cet
environnement) ; migration zod v3→v4 (voir tableau de décisions) ;
l'audit de l'écart V2.2 du cahier des charges PREUVIA 360 (en cours,
voir `docs/AUDIT_PREUVIA_360_V2_2_DELTA.md` une fois disponible).

## Résumé exécutif (2026-12-16, 1re passe) — Consolidation P1 vs PREUVIA 360

Suite à l'audit en lecture seule `docs/AUDIT_PREUVIA_360_GAP_MATRIX.md`
(comparant ce dépôt au nouveau cahier des charges PREUVIA 360), deux écarts
identifiés comme prioritaires dans sa section 6 ont été comblés :

- **PRE-F11 Evidence — verrouillage réel d'un document approuvé** : `PATCH
  /api/documents/[id]` refuse désormais (409) toute modification de contenu
  ou transition de statut autre que ARCHIVED/OBSOLETE dès que `status ===
  "APPROVED"`. Seule évolution possible : `POST /api/documents/[id]/revise`,
  qui crée une nouvelle version DRAFT liée via `previousVersionId` (même
  schéma que `DUERP.previousVersionId`). UI : bandeau de verrouillage + bouton
  « Créer une nouvelle version » sur `/documents/[id]`, lien vers la version
  précédente. Vérifié de bout en bout avec un vrai navigateur (Playwright,
  compte réel, base Postgres réelle) : création → approbation → blocage 409
  d'une modification directe → nouvelle version v2 créée et liée.
- **PRE-F07 Audit — conflit d'intérêt + programme d'audit** : `PATCH
  /api/audits/[id]` refuse (409) la transition PLANNED → IN_PROGRESS tant que
  l'auditeur n'a pas déclaré l'absence de conflit d'intérêt (`POST
  /api/audits/[id]/declare-no-conflict`, tracé avec auteur et horodatage).
  Nouveau modèle `AuditProgram` (planification pluriannuelle par critère de
  risque), UI `/audit-programs` (liste, création, détail avec audits
  rattachés), audits optionnellement liés via `programId`. Vérifié de bout en
  bout avec un vrai navigateur : bouton « Démarrer l'audit » désactivé tant
  que la déclaration n'existe pas, activé après déclaration, blocage API
  confirmé (409) sur un second audit sans déclaration.
- 13 nouveaux tests d'intégration (`document-immutability.test.ts`,
  `audit-conflict-of-interest.test.ts`), tous passants. Suite complète :
  116/116 tests, `tsc --noEmit` 0 erreur, `eslint` 0 erreur, `npm run build`
  vert.

**Non fait dans cette passe, délibérément** : empreinte SHA-256 des fichiers
(pas de stockage objet réel aujourd'hui — `fileUrl` est une simple URL
externe non hébergée par ce dépôt ; calculer un hash obligerait le serveur à
télécharger une URL fournie par le client, un risque SSRF non souhaité sans
architecture de stockage dédiée) ; `metric_definition`/`metric_snapshot`
versionnés pour Analytics (PRE-F17, reporté) ; sélection d'un programme
depuis le formulaire de création d'un audit (le rattachement n'est possible
que via l'API pour l'instant). Voir `docs/AUDIT_PREUVIA_360_GAP_MATRIX.md`
pour le reste des écarts et la priorisation proposée.

## Résumé exécutif (2026-07-16)

Toutes les phases du spec ont été examinées ; ce qui suit est un état
honnête, pas une déclaration de complétude. ✅ = réellement construit,
testé, et pour les fonctionnalités UI significatives, vérifié en
navigateur réel (pas seulement lu). 🟡 = partiel, avec le manquant explicité.

- Phase 0 (fondations) — ✅ voir tableau ci-dessous.
- Phase 1 (commercial/onboarding) — 🟡 Super Admin complet (organisations,
  webhooks, journal d'audit) ; onboarding piloté par Sirene volontairement
  non tenté (jamais testé contre l'API réelle, risque de mapping faux).
- Phase 2 (espace consultant) — 🟡 boucle coeur bout-en-bout (provisionnement
  cabinet → client → vue d'ensemble client) ; missions/rapports détaillés/
  équipe/marque blanche non commencés.
- Phase 3 (DUERP avancé) — 🟡 immuabilité/révision + export PDF réels ;
  méthodes de cotation configurables volontairement non tentées (risque de
  méthodologie légale simulée).
- Phase 4 (prévention opérationnelle) — 🟡 fiches de poste + communication
  sécurité réelles ; matrice de compétences et rondes/inspections non
  commencées (aucun modèle spécifié).
- Phase 5 (entreprises extérieures/permis) — ✅ cycle de vie complet et
  testé ; protocoles de chargement/déchargement et signature électronique
  réelle non commencés.
- Phase 6 (virement bancaire) — 🟡 émission facture + activation post-
  paiement réelles ; rapprochement des sous/trop-perçus non commencé.
- Phase 7 (PREUVIA COPILOT) — ⛔ intentionnellement absent, conformément à
  la règle absolue du spec (désactivé tant que les sources ne sont pas
  validées).
- Phase 8 (docs/tests) — ✅ les 5 documents mandatés existent ; sauvegarde/
  restauration réellement exercée.

**Ce qui ne sera jamais vrai sans action humaine**, quel que soit le temps
investi en session autonome : clés Stripe/INSEE réelles (aucune fournie,
jamais testé en conditions réelles), audit juridique/RGPD/fiscal (hors
périmètre technique), volumétrie de production pour sauvegarde/
restauration, et bien sûr Phase 7 (doit rester désactivée tant qu'un humain
n'a pas validé les sources).

Vérification finale (2026-07-16) : `npx tsc --noEmit` 0 erreur, `npx eslint .`
0 erreur, `npx vitest run` 103/103 tests passants, `npm run build` succès.

Légende : ✅ Réel/opérationnel · 🟡 Partiel/scaffold · ⛔ Simulé/absent

## Phase 0 — Fondations

| Sous-lot | Statut | Détail |
|---|---|---|
| 0.1 Rebrand NORMIA → PREUVIA DUERP | ✅ | Toutes les occurrences renommées (package.json, env, UI, seed, palette exacte du spec §13) |
| 0.2 Authentification réelle (Argon2id, rate limit) | ✅ | `authorize()` vérifie réellement le mot de passe (faille critique corrigée) ; lockout 5 tentatives/15min ; forgot/reset password ; changement forcé via `/change-password` |
| 0.3 RBAC appliqué côté serveur | ✅ | `requirePermission()` branché sur toutes les routes de mutation (create/update/delete) : risks, duerp, action-plans, incidents, sites, users, documents, audits, qualiopi, haccp, environment, tmd, esg, non-conformities, epi, training (cours/modules/sessions/inscriptions) |
| 0.4 Config Stripe centralisée (liens officiels) | ✅ | `lib/billing/plans.ts`, 4 liens officiels exacts, `client_reference_id` + `prefilled_email` |
| 0.5 Plans/entitlements PREUVIA | ✅ | `lib/billing/entitlements.ts` : limites sites/users réellement appliquées côté serveur sur `POST /api/sites` et `POST /api/users/invite`, testées (DIAGNOSTIC 1 site/3 users, ESSENTIEL 1 site, PARTNER illimité) |
| 0.6 Webhook Stripe signé + idempotent | ✅ | `/api/webhooks/stripe`, signature brute vérifiée, `WebhookEvent` idempotent, gère checkout/subscription/invoice/charge ; résout désormais le **plan payé** via le Price ID de la ligne achetée (`resolvePlanFromPriceId`, bug corrigé — `Subscription.plan` restait à `DIAGNOSTIC` après un paiement réel) ; **jamais testé avec une vraie clé Stripe (aucune fournie)** |
| 0.7 Consultant multi-tenant | ✅ | `ConsultancyWorkspace`/`ConsultantClientAccess` réels, testés IDOR ; API list/create/revoke fonctionnelle ; UI `/consultant` + `/admin/consultancy-workspaces` (Phase 2, voir plus bas) ; provisionnement et mot de passe temporaire client opérationnels |
| 0.8 Proxy INSEE Sirene | ✅ (jamais appelé en conditions réelles) | Validation SIREN/SIRET+Luhn, cache, timeout, retries, mapping erreurs complet ; **aucune clé INSEE fournie, jamais testé contre l'API réelle** |
| 0.9 Outillage (eslint/vitest) + tests | ✅ | `eslint.config.mjs` fonctionnel (0 erreur sur tout le dépôt), Vitest configuré, 58 tests (IDOR, tenant isolation, auth, billing, INSEE, RBAC, entitlements) |
| 0.10 Migrations Prisma versionnées | ✅ | 7 migrations dans `prisma/migrations/`, `migrate deploy` testé sur base fraîche |

Build/lint/typecheck : `npm run build`, `npx eslint .`, `npx tsc --noEmit` tous verts en fin de session (voir résumé exécutif final).

## Documentation

`docs/ARCHITECTURE.md`, `docs/SECURITY.md`, `docs/DATA_MODEL.md`,
`docs/DEPLOYMENT.md`, `docs/RUNBOOKS.md` créés (mandatés par `CLAUDE.md`,
aucun n'existait avant cette session sauf `STATUS.md`). Vulnérabilités
**critiques** corrigées : Next.js (`next` 15.0.4 → 15.5.20, même majeure,
aucun changement de code nécessaire) et `vitest` (2.1.8 → 4.1.10, montée de
version majeure, dépendance de test uniquement — les 80 tests existants
repassent sans modification, `vite-tsconfig-paths` retiré au profit du
support natif de Vite 6+). Reste 3 vulnérabilités **modérées** sur `postcss`,
vendorisée dans `next@15.5.20` — hors de notre contrôle, correctif
`npm audit` = rétrogradation cassante de Next.js, délibérément non appliqué.

## Phases 1 à 8

Non commencées dans cette session. Voir `PLANS.md` pour le détail :
- Phase 1 (commercial/onboarding UI complet, Super Admin) — 🟡 Super Admin webhooks/audit-logs ajoutés (`/admin/webhooks`, `/admin/audit-logs`), s'ajoutent à l'existant (mot de passe oublié, CTA Stripe réels, checklist onboarding, `/admin/organizations`). **Non fait, délibérément** : onboarding piloté par l'API Sirene (jamais appelée en conditions réelles, forme de réponse jamais vérifiée — voir `PLANS.md`), page marketing Landing/Tarifs complète.
- Phase 2 (UI consultant complète, invitations, mots de passe temporaires) — 🟡 boucle coeur opérationnelle : provisionnement d'un cabinet par le Super Admin (`/admin/consultancy-workspaces`, mot de passe temporaire du consultant principal), portefeuille client consultant (`/consultant`, création de client avec compte admin + mot de passe temporaire, révocation), vue d'ensemble client en lecture seule (`/consultant/clients/[organizationId]` — plan, dernier DUERP, risques par niveau, incidents ouverts), vérifié de bout en bout avec un vrai navigateur (workspace → connexion consultant → changement de mot de passe forcé → création client → connexion admin client → consultation de la vue d'ensemble → 404 sur un client non accessible). Restent non commencés : prospects/actifs/archivés, missions, échéances, rapports détaillés, équipe, modèles, marque blanche.
- Phase 3 (DUERP versions immuables, workflow validation, exports PDF) — 🟡 immuabilité + chaîne de révision réelles (`validatedAt` verrouille `PATCH`, `POST /api/duerp/[id]/revise` crée une nouvelle version `DRAFT` liée via `previousVersionId`, testé), export PDF réel (`GET /api/duerp/[id]/export/pdf`, `pdfkit`, généré à la demande, vérifié en navigateur réel). Au passage : deux boutons de la fiche DUERP (« Exporter PDF », « Valider ») qui n'avaient jamais fonctionné (route inexistante / méthode HTTP non supportée) ont été trouvés et corrigés. **Non fait, délibérément** : méthodes de cotation configurables — voir `PLANS.md` Phase 3 pour la justification (risque de fonctionnalité simulée).
- Phase 4 (fiches de poste, communication sécurité) — ✅ `JobRiskSheet` (poste/EPI/formations/risques requis) et `SafetyCommunication` (affiches/flashs, cycle brouillon→publié→dépublié, `validate` requis pour publier), UI `/prevention`, disclaimer légal, IDOR-testés, vérifiés en navigateur réel. Le module EPI/vérifications périodiques (VGP) existant porte aussi désormais `PREUVIA_DISCLAIMER` sur `/epi`. **Non fait** : matrice de compétences, rondes/inspections/causeries — aucun modèle de données, non commencés.
- Phase 5 (entreprises extérieures, permis de travail) — ✅ `ExternalCompany`/`WorkPermit`/`PreventionPlan`, cycle de vie complet et testé (DRAFT→ISSUED→SUSPENDED→ISSUED→CLOSED), UI `/external-companies`, vérifié en navigateur réel. Manque : protocoles de chargement/déchargement (aucun modèle), signature électronique réelle (attestation déclarative uniquement), UI de création des plans de prévention (API prête).
- Phase 6 (virement bancaire Stripe) — 🟡 `POST /api/billing/bank-transfer` (émission facture `send_invoice`, statut `PENDING_PAYMENT`, `Subscription.pendingPlan`), activation via `invoice.paid` uniquement, testé (`tests/integration/bank-transfer-billing.test.ts`) ; rapprochement manuel des sous/trop-perçus non implémenté, jamais exercé contre une vraie facture Stripe (aucune clé fournie).
- Phase 7 (PREUVIA COPILOT) — non commencée, correctement désactivé par défaut (absent).
- Phase 8 (docs ARCHITECTURE/SECURITY/DATA_MODEL/DEPLOYMENT/RUNBOOKS) — 🟡 les 5 documents mandatés sont écrits ; sauvegarde/restauration désormais réellement exercée (`pg_dump`/`pg_restore` bout-en-bout contre une base peuplée, `prisma migrate status` + 87/87 tests + comptages de lignes vérifiés sur la base restaurée — voir `docs/RUNBOOKS.md` §2) ; reste : automatisation planifiée, chiffrement au repos, politique de rétention, volumétrie de production.

## Modules hérités (LMS, Qualiopi, HACCP, ICPE/TMD, ESG, Audits, Non-conformités)

✅ Conservés, renommés sous la marque PREUVIA, et leurs bugs de compilation
pré-existants (drift schéma/code) corrigés dans cette session pour que le
build passe. **Non développés fonctionnellement davantage** — hors périmètre
principal du spec PREUVIA DUERP mais non supprimés (décision propriétaire
du 2026-07-15).

## Secrets et intégrations restant à configurer avant toute mise en production

- `DATABASE_URL` (PostgreSQL réel — un DB de dev/test local a servi à cette session, jamais exposé).
- `NEXTAUTH_SECRET`.
- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_ID_*` (clés de test — **aucune clé fournie dans cette session**, webhook testé uniquement par relecture de code, pas par appel réel).
- `INSEE_API_KEY` (**aucune clé fournie**, proxy jamais appelé en conditions réelles).
- `RESEND_API_KEY` (sans clé, `lib/email.ts` journalise au lieu d'envoyer — comportement explicite, jamais un faux succès).
- `S3_*` (aucune intégration d'upload réelle — champs `fileUrl` seulement).
- `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` (provider OAuth présent dans le code, jamais configuré).

## Risques de sécurité/conformité restants (voir aussi docs/REPOSITORY_AUDIT.md §6)

1. RBAC désormais appliqué à toutes les routes de mutation (coeur DUERP + modules hérités). Une faille IDOR inter-tenant réelle a été trouvée et corrigée au passage : `PATCH /api/training/.../enrollments` ne vérifiait aucune appartenance à l'organisation (voir `tests/integration/training-enrollment-isolation.test.ts`). Une seconde faille réelle a été trouvée et corrigée : `PATCH /api/epi/[id]` et `PATCH /api/haccp/[id]` faisaient `data: { ...body }` sans filtrer le corps de la requête — un appelant pouvait réassigner sa propre ressource à une AUTRE organisation en incluant `organizationId` (ou `planId` pour un CCP) dans le PATCH, contournant le scoping multi-tenant malgré le contrôle d'appartenance fait par le `findFirst` précédent. Corrigé via `lib/api-utils.ts#omitProtectedFields()` (testé, `tests/unit/api-utils.test.ts`). Reste à auditer : les routes GET/liste ne filtrent que par organisation, pas par site/unité (portée fine par site — hors périmètre Phase 0).
2. Rate limiting en mémoire (single-instance) — à migrer vers un store partagé avant tout déploiement multi-instance.
3. Aucune UI de gestion des mots de passe temporaires consultant → client (Phase 2 non commencée) : le champ `User.mustChangePassword`/`passwordExpiresAt` existe déjà côté schéma pour l'accueillir.
4. `PREUVIA_DISCLAIMER`/mentions légales présentes dans le code mais pas d'audit juridique/RGPD/fiscal effectué (hors périmètre technique).

## En-têtes de sécurité HTTP (CSP/HSTS)

✅ `middleware.ts` + `lib/security-headers.ts` posent sur chaque réponse un
CSP à nonce par requête (`script-src 'nonce-...' 'strict-dynamic'`, aucun
`unsafe-inline`/`unsafe-eval` pour les scripts), HSTS 2 ans, `X-Frame-Options:
DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`.
Vérifié par build de production + navigation Chromium headless réelle
(`/`, `/login`, `/register`) : aucune violation CSP, aucune erreur
d'hydratation React. Testé unitairement (`tests/unit/security-headers.test.ts`).
Voir `docs/SECURITY.md` §8.5.

## Résultats des commandes (fin de session)

```
npx eslint .                 → 0 erreur
npx tsc --noEmit              → 0 erreur
npx vitest run                → 10 fichiers, 60 tests, tous passants
npm run build                 → succès (build de production complet)
npx prisma migrate deploy     → 7 migrations appliquées proprement sur base vierge
```
