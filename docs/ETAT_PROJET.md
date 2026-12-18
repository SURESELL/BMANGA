# ETAT_PROJET.md — PREUVIA 360 / PREUVIA DUERP

Point d'entrée court. Pour le détail, voir `docs/STATUS.md` (historique
complet des phases) et `docs/AUDIT_PREUVIA_360_GAP_MATRIX.md` (écart code
vs cahier des charges PREUVIA 360).

## Ce qui existe réellement aujourd'hui (mise à jour 2026-12-18, contrat de l'export)

- Un seul produit en code : **PREUVIA DUERP** (Next.js 15 / Prisma /
  PostgreSQL / NextAuth v5), déployé sur Vercel (projet `preuvia-360`,
  plan Pro), dépôt GitHub `SURESELL/Preuvia-360`, branche `main` — URL
  publique : https://preuvia-360.vercel.app. L'ancien dépôt/projet
  (`SURESELL/BMANGA`) reste synchronisé en parallèle (miroir), mais
  `Preuvia-360` est le dépôt et le déploiement de référence.
- Couvre une partie du périmètre PRE-F01 (DUERP/Risques), PRE-F02
  (Qualité, partiel), PRE-F03/F04/F06/F07/F10/F11/F13/F18 (partiel),
  PRE-F08 et PRE-F14 (fait). PRE-F09 (Compétences & habilitations) et
  PRE-F17 (Analytics, historique versionné) ont été construits et
  vérifiés en production depuis la dernière version de ce fichier.
  Détail module par module dans le gap-matrix.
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
  terminé et vérifié en local/CI, migration pas encore exécutée en
  production** : périmètre/sources/limites explicites sur le PDF,
  maximum 5 actions justifiées (jamais complétées artificiellement),
  aucune mention de conformité acquise, condensat SHA-256 enregistré,
  `firstValueAchievedAt` posé une seule fois par organisation. **Deux
  bugs pré-existants sérieux trouvés et traités au passage** (voir
  `docs/HANDOFF.md` pour le détail complet) :
  - aucun risque créé n'était jamais rattaché à un DUERP nulle part dans
    le code hors révision — corrigé (rattachement automatique) ;
  - aucune façon de créer une "Unité de travail" n'existe (ni API, ni
    UI), ce qui bloquait totalement le formulaire de création de risque
    pour tout utilisateur réel — seulement stop-gappé (champ rendu
    optionnel), **pas résolu sur le fond : voir DEC-09**.
  **Action restante avant que ça fonctionne pleinement en production :
  exécuter le script `neon_migration_export_contract.sql` dans l'éditeur
  SQL de Neon.**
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

- Exécuter `neon_migration_export_contract.sql` dans Neon (bloquant pour
  que le contrat de l'export fonctionne pleinement en production).
- DEC-09 (unité de travail totalement absente — API et UI) : décider si
  on construit un vrai CRUD ou si on laisse le champ facultatif
  indéfiniment. Voir `docs/HANDOFF.md`.
- DEC-03 (migration zod v3→v4) — différée, documentée et allowlistée
  dans `audit-ci.jsonc`, sans urgence.
- DEC-05 (produit généré par l'IA IONOS, preuvia-qhse.com) — abandonné
  implicitement en faveur de la version Next.js ; à confirmer
  explicitement si ce n'est pas déjà le cas.
- DEC-06 (décisions business du gap-matrix §5 : entité juridique,
  hébergement des données, budget, SLA, politique d'archivage, support)
  — jamais tranchées, toujours en attente.

## Prochain jalon

1. Bertrand exécute `neon_migration_export_contract.sql` dans Neon, puis
   vérifie un export PDF réel (sections "Sources et versions"/"Actions
   prioritaires"/"Limites", aucune conformité acquise affirmée).
2. Trancher DEC-09 (unité de travail).
3. Reprendre le gap-matrix pour décider du prochain module ou chantier.
