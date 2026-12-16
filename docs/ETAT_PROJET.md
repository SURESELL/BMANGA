# ETAT_PROJET.md — PREUVIA 360 / PREUVIA DUERP

Point d'entrée court. Pour le détail, voir `docs/STATUS.md` (historique
complet des phases) et `docs/AUDIT_PREUVIA_360_GAP_MATRIX.md` (écart code
vs cahier des charges PREUVIA 360).

## Ce qui existe réellement aujourd'hui

- Un seul produit en code : **PREUVIA DUERP** (Next.js 15 / Prisma /
  PostgreSQL / NextAuth v5), déployé sur Vercel, dépôt `SURESELL/BMANGA`,
  branche `main`.
- Couvre une partie du périmètre PRE-F01 (DUERP/Risques), PRE-F02
  (Qualité, partiel), PRE-F03/F04/F06/F07/F10/F11/F13/F17/F18 (partiel),
  PRE-F08 et PRE-F14 (fait). Détail module par module dans le gap-matrix.
- Aucune des briques transverses internationales (INT-xx, AGT-xx, AUD-xx),
  aucun agent IA (PRE-F16 — volontairement désactivé, règle non
  négociable du projet), aucun des référentiels CHBIE/SEFGIE/USREF.

## Ce qui N'EXISTE PAS encore (à ne pas supposer acquis)

- Le fichier `PREUVIA_360_PROMPT_GITHUB_VERCEL.md` cité comme « prompt
  maître » — introuvable sur le disque de cette session.
- Le « répertoire V2_2 » cité (SHARED_DIGITAL_CORE_V2, CHBIE MASTER SPEC
  V1.1, matrices de traçabilité/recette, contrats JSON, référentiels
  internationaux, éléments graphiques) — seul le fichier
  `CDC_PREUVIA_360_V2_2.docx` existe réellement parmi ceux cités.
- Les 3 autres SaaS du programme PREUVIA 360 (seul PREUVIA DUERP a du
  code).

## Statut du déploiement (en cours de résolution)

Cause racine probable identifiée : la branche par défaut GitHub pointait
encore vers l'ancienne app (NORMIA). Corrigé côté dépôt dans la mesure du
possible (rebase + PR propre) ; le changement de branche par défaut
elle-même et le réglage Vercel restent **à faire par Bertrand** (voir
HANDOFF.md).

## Décisions en attente de Bertrand

Voir le tableau détaillé dans le message de session (et reproduit dans
`HANDOFF.md`). Résumé des IDs : DEC-01 (branche par défaut GitHub),
DEC-02 (réglage Vercel), DEC-03 (migration zod v3→v4), DEC-04 (fichiers
V2_2 manquants — à refournir ou confirmer absence), DEC-05 (fusion ou
abandon du produit généré par l'IA IONOS), DEC-06 (décisions business du
gap-matrix §5 : entité juridique, hébergement des données, budget, SLA).

## Prochain jalon

Audit du delta V2.2 du cahier des charges (en cours en arrière-plan au
moment de la rédaction de cette fiche) → `docs/AUDIT_PREUVIA_360_V2_2_DELTA.md`.
