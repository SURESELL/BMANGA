# HANDOFF.md — reprise de session

Dernière session : 2026-12-16. Lire `docs/ETAT_PROJET.md` d'abord (court),
puis `docs/STATUS.md` (détail) et `docs/AUDIT_PREUVIA_360_GAP_MATRIX.md`
(écart cahier des charges).

## Fichiers créés/modifiés cette session

- `package.json`, `package-lock.json` — correctifs de sécurité (voir
  commit `674c9cb` et la section « 2e passe » de `docs/STATUS.md`).
- `docs/STATUS.md` — nouvelle section exécutive en tête.
- `docs/ETAT_PROJET.md`, `docs/HANDOFF.md` — nouveaux, ce fichier et le
  précédent.
- Branche `claude/preuvia-duerp-saas-build-3h6emb` rebasée proprement sur
  `main` (plus de divergence), PR #11 ouverte (brouillon).
- PR #1 et #7 fermées sur GitHub (obsolètes, ciblaient l'ancienne
  branche) avec commentaire d'explication.
- `docs/AUDIT_PREUVIA_360_V2_2_DELTA.md` — **en cours de rédaction en
  arrière-plan au moment de cette fiche** ; relire avant de poursuivre le
  travail sur le cahier des charges V2.2.

## Tests réellement exécutés et résultats

- `npx tsc --noEmit` → 0 erreur.
- `npm run lint` → 0 avertissement/erreur.
- `npx vitest run` → 116/116 tests passants.
- `npm run build` → build production vert (toutes les routes).
- `npm audit --omit=dev` → passé de 11 vulnérabilités (1 critique/5
  hautes/3 modérées) à 1 (haute : zod, migration différée, voir décisions).
- Pas de nouveau test end-to-end navigateur cette session (aucune
  fonctionnalité UI nouvelle ajoutée — uniquement dépendances/branche).

## Anomalies et blocages

- `gh api -X PATCH .../default_branch` refusé par le proxy réseau de la
  session (« Repository settings writes are not permitted through this
  proxy ») — nécessite une action manuelle de Bertrand sur GitHub.
- Aucun accès Vercel (dashboard/API) depuis cet environnement — toujours
  nécessaire que Bertrand vérifie/corrige Settings → Git → Production
  Branch et relance un déploiement.
- `npm audit fix` (automatique) a planté (bug interne npm, « Cannot read
  properties of null (reading 'edgesOut') ») — corrigé manuellement via
  bump de versions directes + `overrides` dans `package.json`.

## Coûts engagés et prévisionnels

- Aucun coût supplémentaire engagé (toutes les dépendances mises à jour
  sont open source, npm registry public, pas de nouvelle souscription).
- Budget supplémentaire toujours à 0 € conformément à la contrainte
  permanente du projet.

## Décisions en attente de Bertrand

| ID | Problème | Options | Recommandation | Coût initial/récurrent | Risques | Conséquences | Retour arrière |
|---|---|---|---|---|---|---|---|
| DEC-01 | Branche par défaut GitHub encore sur l'ancienne app NORMIA (`claude/brave-hamilton-yss4pm`) | (a) La changer vers `main` sur GitHub Settings ; (b) ne rien faire | (a) | 0 € / 0 € | Faible, réversible en un clic | Peut être la cause du mauvais déploiement Vercel | Oui, immédiat |
| DEC-02 | Réglage Vercel « Production Branch » à vérifier/forcer sur `main` puis redéployer sans cache | (a) Le faire maintenant ; (b) attendre | (a) | 0 € / 0 € (déjà sur plan existant) | Faible | Bloque la mise en ligne de la bonne version tant que non fait | Oui |
| DEC-03 | `zod` 3.25.76 a une vulnérabilité haute (DoS mémoire) ; le correctif est un passage en v4, qui casse l'API utilisée dans toutes les routes | (a) Migrer maintenant (gros chantier, risque de régression) ; (b) différer et limiter la taille des payloads en attendant ; (c) ignorer (déconseillé) | (b) à court terme, (a) planifié séparément | 0 € direct, mais plusieurs heures de travail de migration + tests | DoS possible si un attaquant envoie des payloads volumineux sur un endpoint validé par zod ; aucune fuite de données | Dette de sécurité tant que non traité | Oui, migration réversible via rollback git |
| DEC-04 | Le « répertoire V2_2 » annoncé (CHBIE MASTER SPEC, matrices, contrats JSON, référentiels internationaux, graphismes, `PREUVIA_360_PROMPT_GITHUB_VERCEL.md`) n'existe pas sur le disque accessible — seul le `.docx` V2.2 est présent | (a) Bertrand refournit ces fichiers ; (b) on travaille seulement avec ce qui est réellement fourni | (b) en attendant (a) | 0 € | Risque de travailler sur un périmètre incomplet/obsolète | Peut bloquer les étapes du prompt maître qui dépendent de ces fichiers | Sans objet |
| DEC-05 | Un second « PREUVIA DUERP » existe (généré par l'IA d'IONOS, React/Vite) en parallèle de celui-ci | (a) Abandonner officiellement l'IONOS et ne garder que celui-ci (déjà recommandé) ; (b) récupérer certaines idées UX ; (c) garder les deux | (a) + éventuellement (b) plus tard | 0 € / coût d'hébergement IONOS existant à vérifier | Confusion commerciale si les deux coexistent publiquement | Détermine la suite du travail | Oui |
| DEC-06 | Décisions business du gap-matrix §5 non tranchées (entité juridique, région d'hébergement des données, budget, SLA, politique d'archivage, couverture support) | Voir `docs/AUDIT_PREUVIA_360_GAP_MATRIX.md` §5 | — | Variable | Bloque le travail international (INT-xx) | Détermine la feuille de route | Variable |

## Prochain jalon

1. Bertrand traite DEC-01 et DEC-02 (10 minutes, dashboard GitHub + Vercel).
2. Relecture du delta V2.2 (`docs/AUDIT_PREUVIA_360_V2_2_DELTA.md`) dès
   qu'il est prêt.
3. Reprise du plan directeur (étape 3 du prompt maître) une fois DEC-04
   clarifié.
