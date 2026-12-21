# ETAT_PROJET.md — PREUVIA 360 / PREUVIA DUERP

Point d'entrée court. Pour le détail, voir `docs/STATUS.md` (historique
complet des phases) et `docs/AUDIT_PREUVIA_360_GAP_MATRIX.md` (écart code
vs cahier des charges PREUVIA 360).

## Ce qui existe réellement aujourd'hui (mise à jour 2026-12-21, module Chemical clos)

- Un seul produit en code : **PREUVIA DUERP** (Next.js 15 / Prisma /
  PostgreSQL / NextAuth v5), déployé sur Vercel (projet `preuvia-360`,
  plan Pro), dépôt GitHub `SURESELL/Preuvia-360`, branche `main` — URL
  publique : https://preuvia-360.vercel.app. L'ancien dépôt/projet
  (`SURESELL/BMANGA`) reste synchronisé en parallèle (miroir), mais
  `Preuvia-360` est le dépôt et le déploiement de référence.
- **Nom de domaine acheté** : `preuvia360.com` (directement via Vercel,
  DNS géré par Vercel), rattaché au projet `preuvia-360` en production.
  Utilisé pour l'instant pour vérifier le domaine d'envoi Resend
  (`noreply@preuvia360.com`) — redirection `preuvia360.com` →
  `www.preuvia360.com` vue côté Vercel, pas encore explicitement
  re-vérifiée par Claude depuis cette session.
- Couvre une partie du périmètre PRE-F01 (DUERP/Risques), PRE-F02
  (Qualité, partiel), PRE-F03/F04/F06/F10/F11/F13/F18 (partiel),
  PRE-F08 et PRE-F14 (fait). PRE-F09 (Compétences & habilitations),
  PRE-F17 (Analytics, historique versionné) et **PRE-F07 (Audit) ont été
  construits/complétés et vérifiés en production** depuis la dernière
  version de ce fichier. Détail module par module dans le gap-matrix.
- **Socle sécurité transversal (CORE-13/15/40) terminé et vérifié** :
  - SCA (`audit-ci`) et SAST (`eslint-plugin-security`) actifs à chaque
    build/CI (`.github/workflows/ci.yml`, nouveau).
  - Suite de tests E2E Playwright (navigateur réel) : inscription,
    connexion, parcours DUERP, validation d'habilitation par un tiers
    distinct, et double authentification — 5/5 tests verts.
  - **Double authentification (MFA/TOTP) obligatoire pour les comptes
    ORG_ADMIN et SUPER_ADMIN**, avec codes de secours à usage unique,
    appliquée par le middleware exactement comme le changement de mot de
    passe obligatoire. **Confirmée fonctionnelle en production avec le
    compte réel de Bertrand** (script Neon exécuté, QR code scanné,
    codes de secours sauvegardés, reconnexion réussie).
- **PRE-F02 Qualité/CAPA — CAPA formel avec revue d'efficacité obligatoire
  terminé et vérifié en production** (actions correctives/préventives
  liées aux non-conformités, clôture bloquée sans revue d'efficacité
  favorable). Confirmé par Bertrand avec une non-conformité réelle.
- **Contrat de l'export PDF du DUERP (CDC V2.2, "parcours témoin")
  terminé et vérifié en production** : périmètre/sources/limites explicites sur le PDF,
  maximum 5 actions justifiées (jamais complétées artificiellement),
  aucune mention de conformité acquise, condensat SHA-256 enregistré,
  `firstValueAchievedAt` posé une seule fois par organisation. **Deux
  bugs pré-existants sérieux trouvés et traités au passage** (voir
  `docs/HANDOFF.md` pour le détail complet) :
  - aucun risque créé n'était jamais rattaché à un DUERP nulle part dans
    le code hors révision — corrigé (rattachement automatique) ;
  - aucune façon de créer une "Unité de travail" n'existait (ni API, ni
    UI), ce qui bloquait totalement le formulaire de création de risque
    pour tout utilisateur réel — **DEC-09 clos** : CRUD complet construit
    et vérifié dans la foulée (`/work-units`, voir `docs/HANDOFF.md`).
  Confirmé par Bertrand avec un DUERP réel : risque bien rattaché, "0 sur
  5 recommandées" affiché honnêtement sans compléter artificiellement,
  aucune conformité acquise affirmée.
- **PRE-F07 Audit — les deux derniers manques mineurs comblés** :
  rattachement d'un audit à un programme d'audit directement depuis le
  formulaire de création (auparavant possible seulement via l'API), et
  séparation technique auditeur/audité (seul un compte de rôle ≥ Auditeur
  peut être assigné auditeur ; seul l'auditeur désigné, en son nom
  propre, peut déclarer l'absence de conflit d'intérêt — plus un tiers
  habilité par ailleurs à modifier l'audit). Testé en navigateur réel
  (`tests/e2e/audit-separation.spec.ts`).
- **PRE-F17 Analytics — `report_schedule` terminé et vérifié en
  production, envoi réel confirmé** : un administrateur configure depuis
  `/analytics` une liste de destinataires et active l'envoi mensuel ;
  une tâche planifiée Vercel Cron (`vercel.json`, quotidienne par
  sécurité, protégée par `CRON_SECRET`) fige l'instantané du mois puis
  envoie un e-mail — idempotent par période, jamais marqué envoyé si un
  destinataire échoue. Bertrand a configuré `CRON_SECRET` et
  `RESEND_API_KEY`/`EMAIL_FROM` sur Vercel, **acheté et vérifié le nom de
  domaine `preuvia360.com`** (DNS géré par Vercel) pour envoyer depuis une
  adresse `@preuvia360.com` plutôt que le domaine de test Resend ; la
  tâche déclenchée manuellement a réellement délivré un e-mail, reçu et
  confirmé.
- **PRE-F03 Safety — enquête formelle (`Investigation`) construite,
  déployée et vérifiée en navigateur réel en production par Bertrand**
  (travail réalisé en autonomie pendant la nuit du 18 au 19/12) :
  entité dédiée avec son propre cycle de vie (OPEN → IN_PROGRESS →
  COMPLETED → CLOSED, jamais de retour en arrière), remplaçant pour les
  cas qui le justifient le simple champ texte `Incident.rootCauses` ;
  une seule enquête active à la fois par incident ; enquêteur responsable
  optionnel (tout membre actif de l'organisation) ; impossible de passer
  en COMPLETED/CLOSED sans causes racines ni conclusions renseignées ;
  ouvrir une enquête fait automatiquement passer l'incident de "Déclaré"
  à "En investigation". UI intégrée à `/incidents/[id]`
  (`InvestigationsPanel`). 178 tests (dont 15 nouveaux) + 11/11 E2E +
  build + `audit-ci` verts ; migration testée par rejeu complet des 18
  migrations précédentes sur une base jetable avant préparation du
  script Neon.
- **Registre des traitements RGPD (art. 30, CORE-16..21) construit,
  déployé et vérifié en navigateur réel en production par Bertrand**
  (deuxième chantier de la même nuit autonome du 18 au 19/12) : modèle
  `ProcessingActivity`, cycle `DRAFT → ACTIVE → ARCHIVED` (archivage
  définitif, retour à brouillon interdit une fois publié), publication
  refusée tant que les mentions obligatoires de l'art. 30 ne sont pas
  renseignées (finalité, personnes concernées, catégories de données,
  durée de conservation, garanties pour tout transfert hors UE). UI
  dédiée `/gdpr/register`, réservée à ORG_ADMIN. Le contenu juridique
  reste entièrement sous la responsabilité de l'organisation — PREUVIA
  structure et trace le registre, ne garantit pas sa conformité. 196
  tests (dont 18 nouveaux) + 12/12 E2E + build verts ; migration testée
  par rejeu complet des 19 migrations précédentes sur une base jetable
  avant préparation du script Neon.
- **`safety_observation` (remontées terrain sans incident formel)
  construit, déployé et vérifié en navigateur réel en production par
  Bertrand** (troisième chantier de la même nuit autonome du 18 au
  19/12) : modèle `SafetyObservation`, signalement possible
  anonymement (identité jamais enregistrée en base dans ce cas), cycle
  `OPEN → REVIEWED → CLOSED` avec une branche `ESCALATED` (création d'un
  vrai `Incident` lié, pas un simple changement de statut) accessible
  depuis `OPEN` ou `REVIEWED`. UI dédiée `/safety-observations`,
  création ouverte à tout `EMPLOYEE`, traitement réservé à
  `SITE_MANAGER`+. 209 tests (dont 13 nouveaux) + 13/13 E2E + build
  verts ; migration testée par rejeu complet des 20 migrations
  précédentes sur une base jetable avant préparation du script Neon.
- **AIPD (art. 35 RGPD) + consentement versionné construits, déployés et
  vérifiés en navigateur réel en production par Bertrand** (quatrième et
  dernier chantier de la même nuit autonome du 18 au 19/12 — avec un
  incident de migration manquante en cours de route, résolu le
  2026-12-20, voir plus bas) : `ProcessingActivity.requiresAipd` (indicateur manuel, décision
  juridique du client — jamais déduit automatiquement) bloque la
  publication tant qu'une `DataProtectionImpactAssessment` validée
  n'existe pas pour ce traitement (cycle `DRAFT → VALIDATED`, définitif) ;
  `ConsentVersion`/`ConsentRecord` : chaque nouvelle version de notice de
  consentement supersède automatiquement la précédente sans effacer les
  consentements déjà donnés (preuve historique conservée), don/révocation
  de son propre consentement en libre-service pour tout utilisateur
  authentifié. UI dédiée `/gdpr/register/[id]/aipd` et
  `/gdpr/register/[id]/consent`. 237 tests (dont 28 nouveaux) + 14/14
  E2E + build verts ; migration testée par rejeu complet des 21
  migrations précédentes sur une base jetable avant préparation du
  script Neon.
- **PRE-F12 Chemical — risques chimiques et FDS, clos et vérifié en
  production le 2026-12-21** (premier module P2, demande explicite de
  Bertrand le 2026-12-20 : "Module P2 et la suite... sans mon
  intervention") : `ChemicalProduct` (inventaire, cycle `ACTIVE →
  SUBSTITUTED | WITHDRAWN`, définitif une fois sorti),
  `SafetyDataSheet` (FDS versionnée, même principe de supersession que
  `ConsentVersion`), `ExposureAssessment` (évaluations d'exposition par
  voie), `SubstitutionReview` (revues de substitution, art. R4412-66 du
  code du travail). Passage au statut SUBSTITUTED bloqué tant qu'aucune
  revue n'a conclu à une substitution effective
  (`canMarkProductSubstituted`). UI dédiée `/chemical`, `/chemical/new`,
  `/chemical/[id]`. 256 tests (dont 19 nouveaux) + E2E + build verts ;
  migration testée par rejeu complet des 22 migrations précédentes sur
  une base jetable avant préparation du script Neon, exécutée par
  Bertrand en production puis vérifiée par lecture directe de la base
  (4 tables + ligne `_prisma_migrations` confirmées). Déployé sur
  `main` (`bf51301..81308e8`) et vérifié en navigateur réel par
  Bertrand : création produit, FDS v1→v2 avec supersession confirmée,
  évaluation d'exposition, verrou de substitution testé (bouton
  désactivé avec une seule revue "planifiée", débloqué et passage
  réussi au statut `SUBSTITUTED` après une seconde revue concluante).
- Aucune des briques transverses internationales (INT-xx, AGT-xx, AUD-xx),
  aucun agent IA (PRE-F16 — volontairement désactivé, règle non
  négociable du projet), aucun des référentiels CHBIE/SEFGIE/USREF.

## Ce qui N'EXISTE PAS encore (à ne pas supposer acquis)

- Le fichier `PREUVIA_360_PROMPT_GITHUB_VERCEL.md` cité comme « prompt
  maître » — toujours introuvable sur le disque de cette session.
- Le « répertoire V2_2 » cité (SHARED_DIGITAL_CORE_V2, CHBIE MASTER SPEC
  V1.1, matrices de traçabilité/recette, contrats JSON, référentiels
  internationaux, éléments graphiques) — seuls des fichiers `.docx`/`.md`
  isolés ont été fournis au fil des sessions, jamais le répertoire complet.
- Les 3 autres SaaS du programme PREUVIA 360 (seul PREUVIA DUERP a du
  code).
- Dans PRE-F02 : la cartographie de processus et les objectifs qualité
  (autre volet du module dans le cahier des charges) — périmètre
  volontairement restreint au CAPA formel + revue d'efficacité, décision
  assumée et documentée dans `docs/STATUS.md`.

## Statut du déploiement

Résolu : nouveau dépôt/projet propre (`SURESELL/Preuvia-360` /
`preuvia-360` sur Vercel), base Neon neuve, déploiements verts depuis
plusieurs itérations successives (Skills, Analytics, socle sécurité).

## Décisions en attente de Bertrand

- ~~DEC-11 (`CRON_SECRET`/`RESEND_API_KEY` à configurer sur Vercel)~~ —
  **clos** : configuré, domaine `preuvia360.com` vérifié dans Resend, envoi
  réel confirmé par Bertrand (e-mail reçu).
- DEC-03 (migration zod v3→v4) — différée, documentée et allowlistée
  dans `audit-ci.jsonc`, sans urgence.
- DEC-05 (produit généré par l'IA IONOS, preuvia-qhse.com) — abandonné
  implicitement en faveur de la version Next.js ; à confirmer
  explicitement si ce n'est pas déjà le cas.
- DEC-06 (décisions business du gap-matrix §5 : entité juridique,
  hébergement des données, budget, SLA, politique d'archivage, support)
  — jamais tranchées, toujours en attente.
- ~~DEC-12 à DEC-15 (exécuter les quatre scripts Neon et déployer vers
  `main`)~~ — **clos le 2026-12-19** : les quatre scripts
  (`neon_migration_investigation.sql`, `neon_migration_gdpr.sql`,
  `neon_migration_safety_observation.sql`,
  `neon_migration_aipd_consent.sql`) ont été exécutés avec succès par
  Bertrand dans Neon → SQL Editor (confirmé par capture d'écran,
  COMMIT sur chacun). La branche de développement a ensuite été
  poussée vers `main` (Preuvia-360) avec l'autorisation explicite de
  Bertrand ("Oui, déploie maintenant") — fast-forward
  `c456235..bf51301`, confirmé sur GitHub. Vercel redéploie
  automatiquement.
- **Incident du 2026-12-20 (résolu)** : lors de sa vérification,
  Bertrand a trouvé `/gdpr/register` cassé en production. Diagnostic
  par lecture directe (lecture seule) de la base Neon : le script
  `neon_migration_aipd_consent.sql` n'avait en réalité jamais été
  appliqué, malgré un historique Neon trompeur — colonne
  `requiresAipd` et 3 tables absentes. Bertrand l'a réexécuté,
  réellement cette fois (confirmé par relecture directe de la base).
  Détail dans `docs/HANDOFF.md` et `docs/AUDIT_PREUVIA_360_GAP_MATRIX.md`
  (§5quater).
- Registre RGPD (§5quater) et AIPD + consentement versionné (§5sexies)
  : **vérifiés en navigateur réel en production par Bertrand le
  2026-12-20 et définitivement clos** — création/publication/archivage
  d'un traitement, blocage de publication tant que l'AIPD requise
  n'est pas validée, AIPD validée puis publication réussie, versions
  de consentement publiées/données/révoquées avec supersession
  confirmée.
- ~~Reste à vérifier en navigateur, par Bertrand : PRE-F03 Investigation
  (§5ter) et SafetyObservation (§5quinquies)~~ — **clos le 2026-12-20** :
  Bertrand a confirmé en navigateur réel, en production, le cycle complet
  d'une enquête (refus de clôture sans causes racines/conclusions, incident
  passant en "En investigation") et le cycle complet d'une remontée
  terrain (signalement anonyme, revue, escalade créant un vrai incident
  lié). Les six chantiers ouverts les 18-19/12 (MFA, CAPA, contrat
  d'export, unités de travail, audit, analytics) et les quatre chantiers
  RGPD/sécurité/safety de la même nuit sont désormais **tous vérifiés en
  production et définitivement clos**.
- ~~DEC-16 (script Neon du module Chemical)~~ — **clos le 2026-12-21** :
  `neon_migration_chemical.sql` exécuté par Bertrand dans Neon,
  vérifié par lecture directe de la base de production, fusion vers
  `main` autorisée explicitement ("oui") et poussée
  (`bf51301..81308e8`), puis vérification en navigateur réel par
  Bertrand du cycle complet du module (voir ci-dessus et
  `docs/AUDIT_PREUVIA_360_GAP_MATRIX.md` §5septies). Chantier
  définitivement clos.

## Prochain jalon

Le module Chemical (PRE-F12) est désormais clos et vérifié de bout en
bout en production (code, migration, déploiement, navigateur réel).
Les cinq chantiers ouverts depuis le 18/12 (MFA, CAPA, contrat
d'export, unités de travail, audit, analytics, Investigation,
registre RGPD, AIPD/consentement, SafetyObservation, et maintenant
Chemical) sont **tous vérifiés en production et définitivement clos**.

Il n'y a plus de chantier autorisable sans nouvelle décision de
Bertrand : pas de second module P2/P3 sans demande explicite (règle du
projet, rappelée dans la directive donnée pour Chemical), international
toujours bloqué par DEC-06, Phase 7/IA toujours désactivée. En
attendant son retour ou une nouvelle instruction, seules des tâches
d'entretien sans risque (documentation, vérifications locales) sont
poursuivies, par souci d'économie de budget pour finaliser le projet
ce mois-ci.
