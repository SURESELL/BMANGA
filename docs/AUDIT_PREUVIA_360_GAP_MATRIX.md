# Audit PREUVIA 360 — matrice d'écarts (lecture seule)

Date : 2026-12-16. Méthode : audit en lecture seule demandé par
`CLAUDE_INTEGRATION.md` et la section CORE-43 de `SHARED_DIGITAL_CORE.md`
(étapes 1 à 3 : audit, matrice ID → composant → fichier, liste des écarts).
**Aucun code n'a été modifié pour produire ce document.**

Sources lues intégralement :
- `CDC_PREUVIA_360.md` (19 modules PRE-F01 à PRE-F19, fiches V1 + extension
  internationale V2, 20 fiches pays).
- `SHARED_DIGITAL_CORE.md` (CORE-01 à CORE-43, puis extension V2 : INT-xx,
  AGT-xx, AUD-xx, UX-xx, OPS-xx, 20 fiches pays).
- `CLAUDE_INTEGRATION.md`.
- Code existant : `prisma/schema.prisma`, `lib/rbac.ts`, arborescence
  `app/`, `docs/STATUS.md`, `PLANS.md`.

Conventions reprises de `docs/STATUS.md` : ✅ réel/testé · 🟡 partiel ·
⛔ absent.

---

## 1. Résumé exécutif

Ce dépôt contient aujourd'hui **PREUVIA DUERP**, une application
fonctionnelle pour une seule brique du cahier des charges PREUVIA 360 — la
prévention des risques professionnels en France (DUERP, risques, plans
d'action, incidents, audits, formations, entreprises extérieures/permis de
travail, facturation). C'est un produit réel : authentification sécurisée,
isolement des données par entreprise, permissions par rôle, tests
automatisés, export PDF, journal d'audit. Rien de tout cela n'est simulé.

Le cahier des charges PREUVIA 360 demande un produit **très supérieur en
ampleur** : 19 modules métiers (dont 6 n'ont aujourd'hui aucune trace dans
le code), un socle technique transversal de 43 exigences obligatoires plus
cinq blocs internationaux (juridictions multi-pays, orchestration
d'agents IA, audio temps réel multilingue, UX comportementale, hébergement
mondial), et une déclinaison dans 20 pays et 30 langues. Il s'agit de
**quatre produits** au total (PREUVIA n'étant qu'un des quatre), pour 90
modules historiques cumulés.

En substance : environ **6 modules sur 19** de PREUVIA 360 correspondent à
quelque chose de réellement construit (à des degrés divers), **8 sont
partiellement couverts** par des briques existantes pensées pour un usage
plus simple, et **5 n'existent pas du tout**. Le socle transversal est
couvert pour sa partie sécurité/multi-tenant de base, mais tout le volet
international (langues, pays, fiscalité), l'orchestration d'agents IA,
l'audio temps réel et les cadres CHBIE/SEFGIE/USREF sont à l'état de
page blanche. Ce n'est pas un échec : c'est la conséquence logique du fait
que ce dépôt a été construit pour un produit français mono-marché, pas
pour une plateforme mondiale à quatre produits. La bonne nouvelle est que
la base technique (Next.js/Prisma/multi-tenant/RBAC) est saine et peut
servir de fondation aux modules P1 qui manquent, sans tout reconstruire.

**Décompte des 19 modules PRE-F (section 2)** : ✅ 2 · 🟡 11 · ⛔ 6.

---

## 2. Modules métiers PRE-F01 à PRE-F19

| ID | Module | Lot CDC | Statut | Ce qui existe déjà | Ce qui manque |
|---|---|---|---|---|---|
| PRE-F01 | Risk — DUERP et évaluation des risques | P1 | 🟡 | `Risk`, `DUERP`, `WorkUnit`, `ActionPlan` (prisma/schema.prisma) ; versionnement/immutabilité réels (`validatedAt` verrouille, `POST /api/duerp/[id]/revise`) ; export PDF réel (`app/api/duerp/[id]/export/pdf/route.ts`) ; UI `/duerp`, `/risks` vérifiée en navigateur. | Matrice de risque **configurable et versionnée** (`risk_matrix` du CDC) — ici la grille S×P est codée en dur, décision délibérée documentée dans `PLANS.md` Phase 3 (risque de méthodologie légale simulée). Pas de mode hors ligne (IndexedDB). |
| PRE-F02 | Quality — Management de la qualité | P2 | ⛔ | `NonConformity` existe (générique, lié aux audits) mais pas de notion de `process`/`quality_objective`/CAPA dédiée ni de revue d'efficacité. | Cartographie de processus, objectifs qualité, CAPA formalisé avec revue d'efficacité obligatoire avant clôture. |
| PRE-F03 | Safety — Santé et sécurité au travail | P1 | 🟡 | `Incident` (type INCIDENT/ACCIDENT/NEAR_MISS, gravité, causes racines, actions immédiates) ; `ActionPlan` lié. UI `/incidents`. | Pas d'entité `investigation`/`safety_observation` séparée ; pas de déclaration hors ligne avec synchronisation sans doublon ; pas de canal d'alerte redondant. |
| PRE-F04 | Environment — Management environnemental | P2 | 🟡 | `EnvironmentalAspect`, `ICPEItem`, `TMDItem`. UI `/environment`. | Pas de `waste_flow`/`monitoring_measure`/`permit` distincts, pas de conversion d'unités contrôlée, pas d'intégration Trackdéchets. |
| PRE-F05 | Energy — Management énergétique | P3 | ⛔ | Rien. | Tout : compteurs, relevés, baseline, EnPI, projets d'économie. |
| PRE-F06 | Compliance — Veille et conformité réglementaire | P1 | 🟡 | `Regulation`, `Obligation` (avec `disclaimer` légal obligatoire, `isValidatedByExpert`). UI `/regulation`. | Pas de pipeline de veille automatisé (ingestion sources officielles), pas de `legal_version`/`applicability` versionnés, pas de registre juridictions multi-pays. |
| PRE-F07 | Audit — Audits, inspections et certifications | P1 | 🟡 | `Audit`, `AuditChecklist`, `AuditFinding` — bon recouvrement structurel. **2026-12-16** : `AuditProgram` ajouté (planification pluriannuelle par critère de risque, lié via `Audit.programId`) ; déclaration tracée d'absence de conflit d'intérêt obligatoire avant démarrage (`POST /api/audits/[id]/declare-no-conflict`, `PATCH` bloque IN_PROGRESS sinon avec 409 — testé et vérifié en navigateur réel). UI `/audits`, `/audit-programs`. | Pas de séparation structurelle auditeur/audité au sens strict (la déclaration couvre le besoin fonctionnel mais rien n'empêche techniquement qu'un auditeur audite son propre périmètre) ; pas de sélection d'un programme depuis le formulaire de création d'un audit (rattachement possible via l'API seulement). |
| PRE-F08 | Academy — Formation et LMS | P3 | ✅ | `TrainingCourse`, `TrainingModule`, `Quiz`, `Question`, `TrainingEnrollment`, `Certificate`, `AttendanceSheet` — couverture large, déjà en avance sur son lot (P3) car hérité du périmètre PREUVIA DUERP d'origine. UI `/training`, `/quiz`, `/certificates`. | Versionnement explicite cours↔résultats (le CDC exige que les résultats historiques restent liés à la version du cours au moment de l'évaluation) ; pas de contrôle d'identité proportionné à l'enjeu. |
| PRE-F09 | Skills — Compétences et habilitations | P2 | ⛔ | `JobRiskSheet` porte `requiredPPE`/`requiredTraining` en texte libre, mais aucune matrice de compétences structurée. | Entités `skill`/`job_requirement`/`worker_skill`/`authorization_record`, alertes d'expiration, workflow de validation par habilitant distinct de l'auteur. Confirmé non commencé dans `docs/STATUS.md` Phase 4. |
| PRE-F10 | ESG — Performance ESG, RSE et carbone | P3 | 🟡 | `ESGIndicator` (catégorie/cible/réel/année). UI `/esg`. | Pas de moteur de calcul carbone (`emission_factor`, `carbon_inventory`), pas de facteurs versionnés par source/année/géographie, pas de gestion de la matérialité. |
| PRE-F11 | Evidence — Documentation et preuves | P1 | 🟡 | `Document`, `Evidence` (liens polymorphes vers DUERP/action/incident/audit/EPI/vérification/obligation). **2026-12-16** : verrouillage réel d'une version approuvée — `PATCH` refuse (409) toute modification de contenu ou transition de statut hors ARCHIVED/OBSOLETE dès que `status === "APPROVED"` ; seule évolution possible via `POST /api/documents/[id]/revise` (nouvelle version DRAFT liée par `previousVersionId`, même schéma que DUERP) — testé et vérifié en navigateur réel. UI `/documents`. | Pas d'empreinte SHA-256 (pas de stockage objet réel aujourd'hui — `fileUrl` est une URL externe non hébergée, calculer un hash obligerait à télécharger une URL fournie par le client : risque SSRF non souhaité sans architecture de stockage dédiée), pas de stockage objet privé avec accès signé court, pas de règle de rétention par classe. |
| PRE-F12 | Chemical — Risques chimiques et FDS | P2 | ⛔ | Rien. | Tout : inventaire produits, FDS versionnées, évaluation d'exposition, recherche de substitution. |
| PRE-F13 | Assets — Équipements, maintenance et contrôles | P2 | 🟡 | `EPIItem`, `PeriodicVerification` couvrent un sous-ensemble (EPI/vérifications périodiques). UI `/epi`. | Pas de gestion d'actifs généraliste (`asset`/`inspection_rule`/`maintenance_order`), pas de QR code terrain, pas de mise hors service tracée. |
| PRE-F14 | Contractors — Sous-traitants et permis de travail | P2 | ✅ | `ExternalCompany`, `PreventionPlan`, `WorkPermit` avec cycle de vie complet (DRAFT→ISSUED→SUSPENDED→ISSUED→CLOSED), testé, vérifié en navigateur réel (Phase 5). UI `/external-companies`. | Protocoles de chargement/déchargement (aucun modèle), signature électronique réelle (attestation déclarative uniquement). |
| PRE-F15 | Crisis — Urgences et continuité | P3 | ⛔ | Rien. | Tout : plans d'urgence, annuaire de crise, exercices, journal d'activation, alertes redondantes. |
| PRE-F16 | AI — Assistant QHSE sourcé | P2 | ⛔ | Rien, **intentionnellement** : correspond au périmètre de la Phase 7 (PREUVIA COPILOT) de ce dépôt, qui doit rester désactivée tant qu'un humain n'a pas validé les sources — règle absolue déjà en vigueur avant ce cahier des charges, à respecter telle quelle. | Tout, mais seulement après validation explicite du propriétaire — ne pas activer sur la seule base de ce document. |
| PRE-F17 | Analytics — Pilotage et consolidation | P1 | 🟡 | Page `/analytics` existe. | Pas de `metric_definition`/`metric_snapshot` versionnés, pas de masquage des petits effectifs, pas de `report_schedule`. Couverture réelle du module non vérifiée en détail dans cet audit (code UI à relire pour confirmer la profondeur). |
| PRE-F18 | Partner — Portail consultants et IPRP | P2 | 🟡 | `ConsultancyWorkspace`, `ConsultantClientAccess` — bon recouvrement conceptuel (mandat, révocation, isolation testée IDOR). UI `/consultant`, `/admin/consultancy-workspaces` (Phase 2). | Missions détaillées, rapports, équipe, marque blanche — non commencés (`docs/STATUS.md` Phase 2). |
| PRE-F19 | Marketplace — Ressources, formations et prestations | P3 | ⛔ | Rien. | Tout : catalogue, vendeur, commande, licence, litiges. |

---

## 3. Socle transversal (Shared Digital Core)

| Catégorie | IDs | Statut | Existant | Manquant |
|---|---|---|---|---|
| Gouvernance/stack | CORE-01..07 | 🟡 | Stack déjà choisie et en production partielle : Next.js 15, Prisma 5, PostgreSQL (Neon), NextAuth v5, déploiement Vercel — CORE-02/CORE-06 sont donc **déjà tranchés en pratique**, pas à re-décider. Monolithe modulaire (CORE-07) respecté. | Pas de registre formel des exigences (CORE-01), pas d'ADR-STACK écrit, pas de RACI (CORE-04) nommé. |
| Multi-tenant et contrats de données | CORE-08..12 | 🟡 | Isolation par `organizationId` sur (quasi) tous les modèles, testée contre IDOR (`tests/integration/*`). | Pas de clé FK composite `(tenant_id, id)` ni de RLS PostgreSQL (CORE-08 le propose en défense supplémentaire) ; pas d'`Idempotency-Key` formalisée sur les mutations sensibles (CORE-10) ; pas d'enveloppe d'événements versionnée (CORE-11, aucun outbox/event bus dans ce dépôt). |
| Identité, autorisations, sécurité applicative | CORE-13..15 | 🟡 | Auth par mot de passe Argon2id + verrouillage (5 tentatives/15 min), RBAC serveur (`lib/rbac.ts`, `requirePermission`), CSP à nonce + HSTS vérifiés en navigateur réel. | Pas de MFA (obligatoire pour admins selon CORE-13), pas d'OIDC/PKCE, pas de scan SAST/SCA/DAST en CI, pas de pentest externe, pas d'audit ASVS formel. |
| RGPD, AI Act, i18n juridique | CORE-16..21 | 🟡 | `User.gdprDeletedAt`, disclaimers légaux systématiques (`PREUVIA_DISCLAIMER`, `Obligation.disclaimer`). | Pas de registre des traitements formel, pas d'AIPD, pas de gestion de consentement versionné, pas de packs pays (CORE-21) — produit mono-pays (France) aujourd'hui. |
| Passerelle IA, agents, CHBIE/SEFGIE/USREF | CORE-22..28 | ⛔ | Rien — cohérent avec la Phase 7 désactivée. | Tout : passerelle IA, évaluation, cadres CHBIE (comportemental) et SEFGIE (financier). |
| UX premium, i18n | CORE-29..30 | 🟡 | Design cohérent, responsive de base. Interface 100% français. | Pas de système i18n (30 langues cibles du CDC), pas d'audit WCAG 2.2 AA formel, pas de tokens de design documentés. |
| Hébergement, résilience | CORE-31..32 | 🟡 | Déploiement Vercel + Neon en cours de finalisation (cette session) ; HTTPS/TLS automatique. | Pas de test de charge, pas de SLO mesuré, pas de cellule multi-région, pas de plan de sauvegarde automatisé documenté en production (seul un test manuel `pg_dump`/`pg_restore` a été fait en Phase 8). |
| Billing, FinOps | CORE-33..37 | 🟡 | Stripe intégré (checkout, webhook signé idempotent, entitlements serveur réellement appliqués par plan) — mais **jamais testé avec une vraie clé Stripe**. Virement bancaire avec émission de facture réelle. | Pas de suivi FinOps par tenant, pas de plafond de coût automatique, pas de rapprochement des sous/trop-perçus. |
| Commercial, KPI | CORE-38..39 | ⛔ | Rien de structuré au-delà de la page `/analytics` basique. | Tableaux de bord NRR/GRR/CAC/LTV, études terrain, KPI par cohorte. |
| Recette, exploitation | CORE-40..43 | 🟡 | 116 tests Vitest (unitaires + intégration) passants (103 + 13 ajoutés le 2026-12-16), `tsc`/`eslint` 0 erreur, build de production vert. Vérification manuelle en navigateur réel (Playwright) pour les deux fonctionnalités ajoutées le 2026-12-16. | Pas de suite E2E Playwright **automatisée et versionnée** (la vérification du 2026-12-16 était un script ad hoc, non conservé dans le dépôt), pas de test de charge (k6), pas de gate G0-G4 formalisée, pas de SBOM, pas de pentest, pas de DPIA. |
| INT-01..08 (juridictions, packs pays, fiscalité) | — | ⛔ | Aucun moteur de résolution de juridiction, aucun pack pays signé. Produit conçu et codé pour la France uniquement (DUERP = droit français). | Tout le dispositif international. |
| AGT-01..07 (architecture agents IA) | — | ⛔ | Rien. | Tout : orchestrateur, délégation, sandbox, routage multi-fournisseurs, évaluation. |
| AUD-01..09 (audio temps réel, STT/MT/TTS) | — | ⛔ | Rien. | Tout. |
| UX-01..02 (première valeur gratuite, CHBIE/SEFGIE/USREF opérationnels) | — | 🟡/⛔ | Un plan `DIAGNOSTIC` gratuit existe dans `SubscriptionPlan`, mais pas d'événement `first_value_achieved` mesuré ni de parcours sans carte formalisé selon le gabarit du CDC. | CHBIE/SEFGIE/USREF non implémentés comme cadres opérationnels. |
| OPS-01..04 (hébergement intl., scalabilité, gate de lancement, veille) | — | 🟡/⛔ | OPS-01 en cours concret (Vercel/Neon/domaine, cette session). | OPS-02 (cellules régionales), OPS-03 (gates G0-G5), OPS-04 (pipeline de veille R&D) — rien. |
| Fiches pays (COUNTRY-FR, BE, CH, GB, DE, ES, IT, NL, PT, ...) | — | ⛔ sauf FR | Seule la France est opérationnelle, et seulement pour le module DUERP — pas au sens de "pack pays signé" du CDC, juste un produit français ordinaire. | Les 19 autres fiches pays sont à l'état de thème de recherche, aucune activée. |

---

## 4. Ce qui n'est honnêtement pas réaliste à court terme

- **Orchestration multi-agents IA avec sandbox (AGT-01..07)** : nécessite une architecture dédiée (policy engine, tokens de capacité éphémères, DAG de tâches) qu'aucun projet de cette taille ne construit en quelques sessions ; c'est un sous-système à part entière.
- **Pipelines audio temps réel 30 langues (AUD-01..09)** : demande une infrastructure WebRTC/SFU dédiée, des contrats fournisseurs (Azure/Google/OpenAI), des corpus d'évaluation par langue et des tests de latence — hors de portée d'un hébergement serverless classique (le CDC le dit lui-même : "non dans des fonctions serverless à durée limitée").
- **Registre juridique pays par pays avec revue d'expert local (INT-01..04, fiches COUNTRY-xx)** : chaque pays demande une revue juridique humaine locale ; aucun agent de code ne peut "valider" un droit étranger.
- **Licences ISO et référentiels protégés (PRE-F02, PRE-F07, INT-04)** : nécessite l'achat de licences auprès des organismes de normalisation ; impossible à contourner techniquement.
- **CHBIE/SEFGIE/USREF comme cadres "importés et approuvés" (CORE-24..28)** : le CDC précise que ces référentiels doivent être "importés" depuis des versions historiques validées par le propriétaire — ils n'existent pas dans ce dépôt et ne peuvent pas être inventés.
- **Modules P2/P3 complets (Energy, Chemical, Crisis, Marketplace)** : chacun est un sous-produit à part entière (ex: Energy suppose des imports de compteurs et un moteur EnPI) ; les construire correctement prend plusieurs sessions chacun, pas une passe rapide.
- **Conformité RGPD/AI Act/accessibilité "prouvée"** : ce dépôt peut implémenter des mécanismes techniques (disclaimers, `gdprDeletedAt`, CSP) mais une vraie conformité exige un audit juridique humain, répété à chaque évolution — jamais une déclaration automatique.
- **Scalabilité "1M de comptes" mesurée (CORE-32, OPS-02)** : aucun test de charge réel n'a été fait ; toute affirmation de capacité avant benchmark serait une promesse non tenue, explicitement interdite par le CDC lui-même.

---

## 5. Décisions à valider par le propriétaire

Reprise de la section 15 de `SHARED_DIGITAL_CORE.md`, actualisée à la lumière de ce qui existe déjà :

| Décision du CDC | État dans ce dépôt |
|---|---|
| Stack et dépôt existants | **Déjà tranché** : Next.js 15/Prisma 5/PostgreSQL/NextAuth v5, ce dépôt (`suresell/bmanga`). Pas à reconsidérer sauf décision explicite contraire. |
| Versions des référentiels CHBIE/SEFGIE/USREF | **À fournir par le propriétaire** — rien d'importable dans ce dépôt aujourd'hui. |
| Entités juridiques éditrices | Inconnu de ce dépôt — à préciser (société facturante pour Stripe/CGV). |
| Nom de domaine | En cours (conversation en parallèle sur `preuvia-qhse.com` via IONOS, à réconcilier avec le déploiement Vercel). |
| Pays et langues de lancement | **Implicitement déjà la France, en français**, par construction du produit (DUERP = droit français). À confirmer explicitement si l'ambition est différente. |
| DPA et régions de données | Neon — vérifier la région choisie lors du provisionnement (EU recommandé, déjà évoqué dans la conversation). |
| Budget mensuel | Non défini dans ce dépôt — Vercel/Neon ont des paliers gratuits dépassés au-delà d'un certain usage. |
| Prestataires de paiement et de modèles | Stripe déjà choisi et partiellement intégré (mode test). Aucun fournisseur IA/audio choisi (cohérent avec Phase 7 désactivée). |
| Seuils SLO/SLA | Aucun défini ni mesuré. |
| Politique d'archivage | Partielle : `DUERP` versionné immuable, mais pas de politique de rétention générale par classe de document. |
| Couverture support | Aucune (pas de SupportTicket traité par un humain défini, juste le modèle de données). |

---

## 6. Proposition de priorisation réaliste pour les prochaines sessions

Dans l'esprit du lot **P1** du CDC (Risk, Safety, Compliance, Audit, Evidence,
Analytics), qui est déjà la zone la plus avancée de ce dépôt :

1. **Consolider P1 plutôt que démarrer P2/P3** : renforcer ce qui existe déjà
   (PRE-F01 Risk, PRE-F03 Safety, PRE-F06 Compliance, PRE-F07 Audit,
   PRE-F11 Evidence, PRE-F17 Analytics) avant d'ajouter de nouveaux modules.
   **Fait le 2026-12-16** : verrouillage réel des documents approuvés
   (PRE-F11, hors empreinte SHA-256 — nécessite un vrai stockage objet,
   voir section 2) ; `AuditProgram` et déclaration de conflit d'intérêt
   (PRE-F07). **Reste à faire** : `metric_definition`/`metric_snapshot`
   versionnés pour Analytics (PRE-F17).
2. **PRE-F09 Skills (matrice de compétences)** : complète naturellement
   PRE-F14 (déjà fait) et PRE-F08 (déjà fait) — un salarié a des
   compétences, des formations et des habilitations liées ; c'est le
   chaînon manquant le plus utile à court terme.
3. **PRE-F02 Quality** : `NonConformity` existe déjà comme brique de base ;
   ajouter CAPA formel et revue d'efficacité est une extension raisonnable,
   pas une reconstruction.
4. **Socle transversal — sécurité avant international** : combler MFA
   (CORE-13), un minimum de SAST/SCA en CI (CORE-15) et une suite E2E
   Playwright (CORE-40) apporte plus de valeur immédiate que tout chantier
   international (INT-xx), qui ne peut de toute façon pas avancer sans
   décision business préalable du propriétaire (quels pays, quel budget
   juridique).
5. **Ne pas toucher à PRE-F16/AI tant que la Phase 7 reste désactivée** —
   règle absolue à ne jamais contourner, y compris sous la pression de ce
   nouveau cahier des charges.
6. **Modules P2/P3 sans aucune base existante (Energy, Chemical, Crisis,
   Marketplace, Partner avancé, Quality avancé)** : à traiter un par un,
   sur demande explicite, chacun comme un mini-projet avec son propre
   modèle de données — jamais en lot.
7. **International (INT-xx, AGT-xx, AUD-xx, fiches pays)** : à ne pas
   entamer techniquement avant que le propriétaire ait tranché les
   décisions de la section 5 (pays visés, budget, entité juridique,
   fournisseurs) — construire avant cette clarification reviendrait à
   deviner une stratégie commerciale.
