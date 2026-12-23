# Audit — PREUVIA_360_PROMPT_CLAUDE_CODE.md (mission du 2026-12-22)

Bertrand a transmis un nouveau prompt de mission (`PREUVIA_360_PROMPT_CLAUDE_CODE.md`,
9 sections) demandant une évolution majeure du parcours client : portefeuille
cabinet/consultant avec mandats, import en lot, préremplissage SIRET et génération
automatique de brouillons DUERP, validation à trois états, export PDF enrichi,
inventaire chimique CAS/FDS avec OCR, plan d'action unifié, réseau de prestataires,
rappels planifiés. Un exemple `DUERP_2026_v2.pdf` sert de cas de test pour la §5.

Audit réalisé en lecture seule (aucun code modifié) le 2026-12-22. Méthode : lecture
directe du schéma Prisma, des routes API et des pages concernées, preuves par chemin
de fichier.

## §2 — Portefeuille cabinet/consultant, mandats, invitations

| Exigence | État | Preuve |
|---|---|---|
| Séparation cabinet/client | 🟢 Existe | `ConsultancyWorkspace`, `ConsultantClientAccess` (`prisma/schema.prisma:361-389`), module `/consultant` |
| Mandats bornés par dates, granularité module/site | 🟢 **Clos, vérifié en production (2026-12-22)** | Tranche P0 : `ConsultantClientAccess.validUntil`/`allowedModules`/`allowedSiteIds` (migration `20261221151754_p0_consultant_rights_activation`) ; mandat expiré traité comme révoqué partout via `isConsultantAccessActive()` (`lib/consultant/access.ts`). Testé unitairement (`tests/unit/consultant-access.test.ts`), en intégration Prisma (`tests/integration/consultant-rights.test.ts`, scénario T01) et en E2E navigateur (`tests/e2e/consultant-rights.spec.ts`). Déployé (`81308e8..135f3ae`), migration vérifiée par lecture directe de la base de production. |
| Invitation par lien à usage unique, jamais de mot de passe transmis | 🟢 **Clos, vérifié en production (2026-12-22)** | Tranche P0 : le mot de passe temporaire affiché dans l'UI a été entièrement supprimé (3 points de création : `app/api/users/invite`, `app/api/consultant/clients`, `app/api/admin/consultancy-workspaces`) et remplacé par `lib/activation.ts` (jeton à usage unique haché, e-mail via le wrapper Resend existant, page `/activate`). Bertrand a confirmé en production la réception réelle du mail d'activation (lien à usage unique, 7 jours) sans aucun mot de passe affiché. |
| Tableau cabinet avec filtres (urgences, renouvellements, invitations en attente) | 🟢 **Clos, vérifié en production (2026-12-22)** | `ConsultantPortfolio.tsx` : filtres à bascule (actions échues, renouvellements ≤30j, invitations en attente, dossiers incomplets), calculés côté serveur dans `GET /api/consultant/clients` et `app/(dashboard)/consultant/page.tsx`. Déployé avec les deux lignes précédentes. |
| Relance de fin de mandat (extension demandée par Bertrand) : bannière J-30, demande de rendez-vous (Visio/Téléphone/Sur place, 2h min), lien vers abonnement | 🟢 **Clos, migration vérifiée en production (2026-12-22)** | Nouveau modèle `ConsultationRequest` (migration `20261221163648_p0_consultation_requests`), bannière `/dashboard`, formulaire `/consultation-request`, tableau consultant `/consultant/consultation-requests`. Déployé (`135f3ae..741806d`), migration vérifiée par lecture directe. **Reste à faire par Bertrand** : test navigateur du parcours complet (bannière → demande de RDV → confirmation côté consultant) — pas encore fait à ce stade. |
| Suppression d'un utilisateur avec libération de son adresse e-mail (extension demandée par Bertrand) | 🟢 **Clos, vérifié en production (2026-12-23)** | `lib/users.ts` (`deleteOrganizationUser`) : anonymise la ligne (même principe que `app/api/rgpd/delete`), révoque sessions/jetons d'activation, refuse l'auto-suppression et la suppression du dernier administrateur. Aucune migration nécessaire (champs déjà existants). Bertrand a testé en production : suppression de 2 utilisateurs puis réinvitation réussie avec la même adresse (`a.bertrand.manga@gmail.com`), mail d'activation reçu. |

## §3 — Préremplissage SIRET, bibliothèque de règles, génération auto

| Exigence | État | Preuve |
|---|---|---|
| Recherche SIREN/SIRET avec confirmation humaine | 🟢 Existe, solide | `app/api/company/{siren,siret,search,import}` — confirmation explicite requise, source/date tracées (`siretSource`, `siretFetchedAt`, `siretConfirmedBy/At`). |
| Import CSV/XLSX en lot de plusieurs clients | 🔴 N'existe pas | `app/api/company/import/route.ts` ne traite qu'**un seul** établissement (pas de tableau Zod). Aucun mapping colonnes/aperçu/doublons/reprise. |
| Bibliothèque de règles versionnée (id stable, licence, juridiction) | 🟡 Partiel | `Regulation`/`Obligation` existent (domain, source, officialLink) mais sans `version`/`licence`/`juridiction` explicites ni identifiant stable séparé du `cuid`. |
| Génération automatique de brouillons WorkUnit/Hazard/Risk à partir du profil | 🔴 N'existe pas du tout | Aucune occurrence de logique de génération auto dans `app/`/`lib/`. Tout est saisi manuellement. |

## §4 — Validation à trois états (Fait / À faire / NA)

🔴 **Manquant.** `Risk` (`prisma/schema.prisma:561-602`) ne porte que des cotations
numériques (`grossMastery`/`residualMastery`, `riskLevel` calculé). Aucun champ à
trois états, aucune distinction présence du danger / réalisation de la mesure /
efficacité vérifiée, aucune justification NA ni réexamen. Le workflow de revue
complet de la §4 est entièrement à construire.

## §5 — Export DUERP enrichi

| Exigence | État | Preuve |
|---|---|---|
| Contrat de l'export (5 actions max, empreinte, mentions) | 🟢 Déjà vérifié en production | `docs/AUDIT_PREUVIA_360_GAP_MATRIX.md` (PRE-F01, clos) |
| Structure riche (couverture, sommaire, fiches par unité, annexes confidentielles, PAPRIPACT ≥50) | 🔴 Manquant | `app/api/duerp/[id]/export/pdf/route.ts` (235 lignes, `pdfkit`) : document linéaire, sauts de page basiques (`if (doc.y > 680) doc.addPage()`), aucun sommaire, aucune couverture personnalisable, aucune séparation annexes, aucune branche PAPRIPACT/effectif. |

## §6 — Inventaire chimique CAS/FDS/OCR

🔴 **Manquant quasi-totalement**, au-delà du module Chemical clos le 21/12.
`ChemicalProduct.casNumber`/`hazardStatements` sont de simples champs texte saisis
manuellement (`prisma/schema.prisma:937-966`). `SafetyDataSheet.fileUrl` est un lien
de fichier versionné (supersession fonctionnelle) **sans aucune extraction de
contenu**. Aucune recherche CAS avec autocomplétion ni validation de clé de
contrôle, aucune extraction OCR des 16 rubriques. Aucune lib OCR dans
`package.json`.

## §7 — Plan d'action unifié et réseau de prestataires

| Exigence | État | Preuve |
|---|---|---|
| Plan d'action unifié toutes origines | 🟡 Partiel | `ActionPlan` relie déjà Risk/Incident/Audit. Mais `CapaAction` (qualité) est cloisonné, lié uniquement à `NonConformity` — jamais à `ActionPlan`. Formation/habilitation n'alimentent pas non plus `ActionPlan`. |
| Annuaire prestataires filtré par département, espace partenariats | 🔴 N'existe pas | `ExternalCompany` sert aux plans de prévention/permis de travail (entreprises extérieures sur site) — concept différent, sans filtrage géo/qualification ni espace partenariats. |

## §8 — Rappels planifiés (J-30/J-7/J-1/J/J+7)

🔴 **N'existe pas.** Seul cron existant : `app/api/cron/analytics-reports` (rapports
mensuels analytics, objet différent). Aucun modèle de rappel à échéances multiples,
aucune gestion fuseau horaire par site, aucun dédoublonnage/reprise après panne.

## Décisions ADR à soumettre à Bertrand

Conformément à la section 1 du prompt ("toute modification de schéma, stack,
sécurité, authentification... exige une décision documentée"), ces points sont
engageants et nécessitent son feu vert avant code de production (le travail sur la
branche de développement peut démarrer, la migration Neon et le déploiement
resteront — comme toujours — de son ressort) :

1. **Flux d'invitation (auth/sécurité)** — remplacer le mot de passe temporaire
   affiché par un lien d'activation à usage unique, expirant, révocable. Déjà
   explicitement demandé par Bertrand dans le prompt lui-même (§2) : traité comme
   décision acquise, nouvelle migration Neon à prévoir.
2. **Import CSV/XLSX en lot** — nouvelle dépendance (`papaparse` ou `xlsx`),
   aucun coût, pas de donnée externe partagée. Choix technique laissé à Claude.
3. **OCR d'extraction FDS** — nécessite soit une librairie OCR locale
   (`tesseract.js`, gratuite mais qualité variable sur PDF scannés) soit une API
   tierce payante (coût + partage de documents fournisseurs potentiellement
   sensibles avec un tiers). **Décision de Bertrand nécessaire** sur le choix et
   l'acceptation du partage externe.
4. **Annuaire prestataires externes** — nécessite une source de données à
   constituer ou à licencier (aucune base fournisseurs existante). **Décision de
   Bertrand nécessaire** (coût, source, processus de validation).
5. **Génération automatique de brouillons DUERP par secteur** — nécessite une
   "bibliothèque de règles" structurée nouvelle, modélisation à concevoir, impact
   schéma significatif. Démarrage possible sur le périmètre déjà couvert
   (bureaux, atelier de réparation automobile, comme demandé en test minimal).
6. **Système de rappels J-30…J+7** — nouveau modèle Prisma + nouveau cron Vercel,
   migration Neon requise. Pas de coût externe, décision technique interne.
7. **Workflow de validation à 3 états** — modification du modèle `Risk` ou modèle
   de revue séparé, migration Neon requise, doit préserver l'immutabilité des
   DUERP déjà émis.
8. **Export PDF enrichi** — refonte de `app/api/duerp/[id]/export/pdf/route.ts`,
   pas de changement de schéma a priori, volume de travail conséquent.

## Plan d'exécution proposé (tranches du prompt, §9)

- **P0 — droits et non-régression** — ✅ Construit, testé et **vérifié en
  production** par Bertrand (voir `docs/HANDOFF.md`) : mandats bornés par dates +
  granularité module/site sur `ConsultantClientAccess`, remplacement du mot de
  passe temporaire par un lien d'activation à usage unique, filtres du tableau
  cabinet.
- **P0 extension — relance de fin de mandat** — ✅ Construit et testé (non
  déployé, voir `docs/HANDOFF.md`) : demandée par Bertrand après le retour
  terrain sur P0 (migration client papier → SaaS avec mandat borné à un an).
  Nouveau modèle `ConsultationRequest` (statuts PENDING/CONFIRMED/DECLINED/
  CANCELLED, mode VIDEO/PHONE/ON_SITE, durée minimale 2h, aucun tarif chiffré
  inventé — mention fixe renvoyant au consultant) : bannière cliente sur
  `/dashboard` dès que `ConsultantClientAccess.validUntil` entre dans la
  fenêtre J-30, formulaire `/consultation-request` (créneaux proposés +
  contexte), tableau consultant `/consultant/consultation-requests`
  (confirmation avec date retenue ou refus motivé, jamais auto-confirmée).
  Point d'ambiguïté explicitement interprété : Bertrand a dit "toujours moi
  pour l'instant" pour la réception des demandes — implémenté comme un envoi
  à **tous** les membres CONSULTANT/SUPER_ADMIN du cabinet (et non un champ
  "consultant assigné" unique sur le mandat), car aucun mécanisme de sélection
  d'un consultant précis n'existe encore dans le modèle ; à revoir si Bertrand
  recrute d'autres IPRP/consultants dans son organisation.
- **P1 — client → propositions → revue → action → PDF** : génération auto de
  brouillons (secteur bureaux + atelier auto en premier, comme demandé), workflow
  de validation à 3 états, export PDF enrichi.
- **P1 suite — chimie, obligations, prestataires, rappels** : CAS/FDS/OCR (après
  décision Bertrand), bibliothèque de règles versionnée, annuaire prestataires
  (après décision Bertrand), système de rappels.

Chaque tranche reste poussée uniquement sur la branche de développement
(`SURESELL/BMANGA`, `claude/preuvia-duerp-saas-build-3h6emb`) et ne sera fusionnée
vers `main`/Preuvia-360 qu'après migration Neon exécutée par Bertrand et son
autorisation explicite — même discipline que pour les chantiers précédents.
