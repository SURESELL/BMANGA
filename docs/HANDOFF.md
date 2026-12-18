# HANDOFF.md — reprise de session

Dernière session : 2026-12-18 (CAPA formel + revue d'efficacité,
PRE-F02). Lire `docs/ETAT_PROJET.md` d'abord (court), puis
`docs/STATUS.md` (détail) et `docs/AUDIT_PREUVIA_360_GAP_MATRIX.md`
(écart cahier des charges).

Dépôt de référence : `SURESELL/Preuvia-360`, branche `main`, Vercel
`preuvia-360` → https://preuvia-360.vercel.app. Le dépôt `SURESELL/BMANGA`
reste synchronisé en miroir sur `claude/preuvia-duerp-saas-build-3h6emb`.

MFA (CORE-13, session précédente) confirmée fonctionnelle en production
avec le compte réel de Bertrand — plus aucune action en attente à ce
sujet.

## Fichiers créés/modifiés cette session

- `prisma/schema.prisma` + migration
  `20261218141543_p1_capa_actions_and_effectiveness_review` — nouveau
  modèle `CapaAction`, nouveaux champs `effectivenessVerdict`/
  `effectivenessNotes`/`effectivenessReviewedAt`/`effectivenessReviewedBy`
  sur `NonConformity`, nouveaux enums `CapaActionType`/
  `EffectivenessVerdict`.
- `lib/capa.ts` (nouveau) — règles pures et testables : `canSubmitEffectivenessReview`,
  `canCloseNonConformity`, et `NC_DETAIL_INCLUDE` (include Prisma partagé
  entre toutes les routes qui renvoient une `NonConformity`, pour éviter
  qu'une réponse partielle fasse planter le client).
- `app/api/non-conformities/[id]/capa-actions/route.ts` (nouveau) —
  création d'une action CAPA ; invalide une revue d'efficacité déjà
  soumise si une nouvelle action est ajoutée.
- `app/api/non-conformities/[id]/capa-actions/[actionId]/route.ts`
  (nouveau) — changement de statut d'une action CAPA.
- `app/api/non-conformities/[id]/effectiveness-review/route.ts`
  (nouveau) — soumission de la revue d'efficacité (`validate`,
  ORG_ADMIN+), bloquée tant que les actions CAPA ne sont pas toutes
  terminées/annulées.
- `app/api/non-conformities/[id]/route.ts` — clôture (`status: "DONE"`)
  bloquée sans revue d'efficacité favorable ; **bug pré-existant corrigé
  au passage** : la route acceptait des champs `notes`/`ownerId` qui
  n'existent pas dans le modèle Prisma (aurait provoqué une erreur 500
  au premier usage réel de la fonctionnalité "Notes de suivi", qui a été
  retirée avec son champ mort).
- `app/(dashboard)/non-conformities/[id]/page.tsx` — section CAPA (liste
  + ajout d'actions), section revue d'efficacité (formulaire, verdict
  coloré), bouton "Marquer terminée" désormais désactivé sans revue
  favorable.
- `app/(dashboard)/non-conformities/page.tsx` — **bug pré-existant
  corrigé** : aucun lien de la liste vers le détail d'une non-conformité
  (colonne "Voir" ajoutée, même pattern que `risks/page.tsx`).
- `tests/unit/capa.test.ts` (nouveau, 6 tests) — les deux fonctions de
  garde de `lib/capa.ts`.
- `tests/e2e/capa.spec.ts` (nouveau) — scénario complet navigateur réel :
  clôture impossible sans action CAPA, puis sans revue, revue
  défavorable ne débloque pas la clôture, revue favorable la débloque.

## Tests réellement exécutés et résultats

- `npx tsc --noEmit` → 0 erreur.
- `npx eslint . --max-warnings=0` → 0 avertissement.
- `npx audit-ci --config ./audit-ci.jsonc` → passé (seule exception :
  zod, déjà documentée et différée, voir DEC-03).
- `npx vitest run` → **147/147 tests passants** (141 + 6 nouveaux).
- `npm run build` → build production vert.
- `npx playwright test` (navigateur Chromium réel, pas simulé) →
  **6/6 tests E2E passants**, y compris le nouveau scénario CAPA.
- Migration testée au préalable sur une base Postgres jetable locale
  rejouant toutes les migrations précédentes, puis le script SQL destiné
  à Neon appliqué tel quel : `prisma migrate status` confirme « up to
  date » ensuite — aucune surprise attendue côté Bertrand.
- Poussé sur `main` (BMANGA et Preuvia-360) ; Vercel redéploie
  automatiquement depuis Preuvia-360.

## Anomalies et blocages

- **Aucun blocage technique restant côté code.** Un seul blocage
  opérationnel : le script `neon_migration_capa.sql` (envoyé à Bertrand)
  doit être exécuté dans l'éditeur SQL de Neon avant que le CAPA
  fonctionne réellement en production (les nouvelles colonnes/table
  n'existent pas encore sur la base de production).
- Un vrai bug a été trouvé puis corrigé pendant cette session, mais dans
  le **test**, pas dans l'application : `getByText("Efficace")` en
  correspondance texte par défaut (insensible à la casse, sous-chaîne)
  matchait aussi "Non efficace" tant que le formulaire de revue restait
  affiché, provoquant une violation "strict mode" que Playwright ne
  retente pas (contrairement à un élément simplement introuvable).
  Confirmé par inspection du trace réseau : le serveur répondait
  correctement à chaque fois. Corrigé en attendant explicitement la
  fermeture du formulaire avant de lire le verdict affiché.

## Coûts engagés et prévisionnels

- Aucun coût supplémentaire : aucune nouvelle dépendance ajoutée.
  Budget toujours à 0 € de surcoût.

## Décisions en attente de Bertrand

| ID | Problème | Options | Recommandation | Coût | Risques | Retour arrière |
|---|---|---|---|---|---|---|
| DEC-08 | Script `neon_migration_capa.sql` pas encore exécuté par Bertrand | (a) L'exécuter maintenant dans Neon → SQL Editor ; (b) attendre | (a) | 0 € | Aucun (testé au préalable) | Oui, colonnes/table réversibles |
| DEC-03 | `zod` v3→v4 (vulnérabilité haute, migration cassante) | Différé, voir `audit-ci.jsonc` | Toujours différé | 0 € direct, plusieurs heures si migré | Dette de sécurité mineure | Oui |
| DEC-05 | Produit IONOS (preuvia-qhse.com, React/Vite) vs version Next.js | Abandon implicite de l'IONOS déjà acté en pratique | Confirmer explicitement | Coût hébergement IONOS à vérifier | Confusion commerciale si coexistence publique | Oui |
| DEC-06 | Décisions business du gap-matrix §5 (entité juridique, hébergement données, budget, SLA, archivage, support) | Voir `docs/AUDIT_PREUVIA_360_GAP_MATRIX.md` §5 | — | Variable | Bloque le travail international (INT-xx) | Variable |

## Prochain jalon

1. Bertrand exécute `neon_migration_capa.sql` dans Neon, puis vérifie
   avec une non-conformité réelle que la clôture est bien bloquée sans
   revue d'efficacité favorable (étape vérifiable ensemble).
2. Reprendre le gap-matrix pour choisir le prochain chantier.
