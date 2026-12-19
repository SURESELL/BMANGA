# ETAT_PROJET.md — PREUVIA 360 / PREUVIA DUERP

Point d'entrée court. Pour le détail, voir `docs/STATUS.md` (historique
complet des phases) et `docs/AUDIT_PREUVIA_360_GAP_MATRIX.md` (écart code
vs cahier des charges PREUVIA 360).

## Ce qui existe réellement aujourd'hui (mise à jour 2026-12-19, AIPD + consentement versionné)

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
  testée et poussée sur la branche de développement, non encore
  déployée en production** (travail réalisé en autonomie pendant la nuit
  du 18 au 19/12, voir DEC-12 ci-dessous pour l'action restante) :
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
  testé et poussé sur la branche de développement, non encore déployé en
  production** (deuxième chantier de la même nuit autonome du 18 au
  19/12, voir DEC-13 ci-dessous pour l'action restante) : modèle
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
  construit, testé et poussé sur la branche de développement, non
  encore déployé en production** (troisième chantier de la même nuit
  autonome du 18 au 19/12, voir DEC-14 ci-dessous pour l'action
  restante) : modèle `SafetyObservation`, signalement possible
  anonymement (identité jamais enregistrée en base dans ce cas), cycle
  `OPEN → REVIEWED → CLOSED` avec une branche `ESCALATED` (création d'un
  vrai `Incident` lié, pas un simple changement de statut) accessible
  depuis `OPEN` ou `REVIEWED`. UI dédiée `/safety-observations`,
  création ouverte à tout `EMPLOYEE`, traitement réservé à
  `SITE_MANAGER`+. 209 tests (dont 13 nouveaux) + 13/13 E2E + build
  verts ; migration testée par rejeu complet des 20 migrations
  précédentes sur une base jetable avant préparation du script Neon.
- **AIPD (art. 35 RGPD) + consentement versionné construits, testés et
  poussés sur la branche de développement, non encore déployés en
  production** (quatrième et dernier chantier de la même nuit autonome
  du 18 au 19/12, voir DEC-15 ci-dessous pour l'action restante) :
  `ProcessingActivity.requiresAipd` (indicateur manuel, décision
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
- **DEC-12 (action, pas une décision)** : exécuter le script
  `neon_migration_investigation.sql` (envoyé en fichier dans le chat,
  déjà testé par rejeu complet sur une base jetable) dans Neon → SQL
  Editor avant de pousser la branche de développement vers `main`
  (Preuvia-360). Il crée uniquement la table `investigations` et deux
  types enum — aucune table existante n'est touchée. **Tant que ce
  script n'a pas été exécuté, ne pas déployer ce code en production** :
  l'application lirait/écrirait sur une table qui n'existe pas encore.
- **DEC-13 (action, pas une décision)** : exécuter le script
  `neon_migration_gdpr.sql` (envoyé en fichier dans le chat, déjà testé
  par rejeu complet sur une base jetable) dans Neon → SQL Editor, dans le
  même lot que DEC-12, avant de pousser la branche de développement vers
  `main`. Il crée uniquement la table `processing_activities` et deux
  types enum — aucune table existante n'est touchée. Les deux scripts
  (DEC-12 et DEC-13) sont indépendants et peuvent s'exécuter dans
  n'importe quel ordre, mais **tant qu'ils n'ont pas tous les deux été
  exécutés, ne pas déployer la branche de développement en production**.
- **DEC-14 (action, pas une décision)** : exécuter le script
  `neon_migration_safety_observation.sql` (envoyé en fichier dans le
  chat, déjà testé par rejeu complet sur une base jetable) dans Neon →
  SQL Editor, dans le même lot que DEC-12 et DEC-13, avant de pousser la
  branche de développement vers `main`. Il crée uniquement la table
  `safety_observations` et deux types enum — aucune table existante
  n'est touchée. Les trois scripts (DEC-12, DEC-13, DEC-14) sont
  indépendants et peuvent s'exécuter dans n'importe quel ordre, mais
  **tant qu'ils n'ont pas tous les trois été exécutés, ne pas déployer
  la branche de développement en production**.
- **DEC-15 (action, pas une décision)** : exécuter le script
  `neon_migration_aipd_consent.sql` (envoyé en fichier dans le chat,
  déjà testé par rejeu complet sur une base jetable) dans Neon → SQL
  Editor, dans le même lot que DEC-12/13/14, avant de pousser la branche
  de développement vers `main`. Il ajoute une colonne par défaut
  (`processing_activities.requiresAipd`, `false`) et crée trois
  nouvelles tables (`data_protection_impact_assessments`,
  `consent_versions`, `consent_records`) et deux types enum — aucune
  table existante n'est supprimée ou modifiée en type. Les quatre
  scripts (DEC-12 à DEC-15) sont indépendants et peuvent s'exécuter dans
  n'importe quel ordre, mais **tant qu'ils n'ont pas tous les quatre été
  exécutés, ne pas déployer la branche de développement en production**.

## Prochain jalon

Exécuter les quatre scripts Neon en attente (DEC-12 `investigations`,
DEC-13 `processing_activities`, DEC-14 `safety_observations`, DEC-15
`data_protection_impact_assessments`/`consent_versions`/`consent_records`),
déployer la branche de développement vers `main` (Preuvia-360) et
vérifier en navigateur réel : (1) qu'une enquête peut être
ouverte/clôturée depuis `/incidents/[id]`, (2) qu'un traitement peut
être créé/publié/archivé depuis `/gdpr/register`, (3) qu'une remontée
terrain peut être signalée anonymement puis escaladée vers un vrai
incident depuis `/safety-observations`, et (4) qu'une AIPD requise
bloque bien la publication jusqu'à sa validation et qu'une version de
consentement se publie/se donne/se révoque depuis
`/gdpr/register/[id]/aipd` et `/gdpr/register/[id]/consent`, tous les
quatre en production. Puis reprendre le gap-matrix pour décider du
chantier suivant (candidat restant : AIPD et consentement étant
désormais traités, il ne reste plus de candidat évident sur CORE-16..21
— le socle transversal international reste bloqué par DEC-06).
