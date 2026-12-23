# Audit PREUVIA 360 — matrice d'écarts (lecture seule)

Date : 2026-12-16, mise à jour de forme les 2026-12-18 et 19 (les lignes
PRE-F09/F17/F02/F07/F03 et les lignes socle CORE-13/15/40/16..21 ont été
corrigées pour refléter le travail livré depuis, y compris
`report_schedule` (PRE-F17) le 18/12, puis quatre chantiers la nuit du
18 au 19/12 : l'entité `Investigation` (PRE-F03), le registre des
traitements RGPD (CORE-16..21), `SafetyObservation` (PRE-F03) et l'AIPD
+ consentement versionné (CORE-16..21) — voir `docs/ETAT_PROJET.md` et
`docs/HANDOFF.md` pour le détail vérifié de chaque chantier ; aucune
nouvelle relecture complète du cahier des charges n'a eu lieu). Méthode
d'origine : audit en lecture
seule demandé par `CLAUDE_INTEGRATION.md` et
la section CORE-43 de `SHARED_DIGITAL_CORE.md` (étapes 1 à 3 : audit,
matrice ID → composant → fichier, liste des écarts). **Aucun code n'a été
modifié pour produire la version du 2026-12-16 ; les mises à jour du
2026-12-18 ne touchent que la description de l'existant, jamais le code.**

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
| PRE-F01 | Risk — DUERP et évaluation des risques | P1 | 🟡 | `Risk`, `DUERP`, `WorkUnit` (CRUD complet et UI `/work-units` depuis le 2026-12-18), `ActionPlan` (prisma/schema.prisma) ; versionnement/immutabilité réels (`validatedAt` verrouille, `POST /api/duerp/[id]/revise`) ; **rattachement automatique d'un risque créé au DUERP courant** (corrigé le 2026-12-18 — ne fonctionnait auparavant que lors d'une révision) ; export PDF conforme au "contrat de l'export" du CDC V2.2 (périmètre/sources/limites explicites, max 5 actions jamais complétées artificiellement, condensat SHA-256, `firstValueAchievedAt`), vérifié en production ; UI `/duerp`, `/risks`, `/work-units` vérifiée en navigateur réel. | Matrice de risque **configurable et versionnée** (`risk_matrix` du CDC) — ici la grille S×P est codée en dur, décision délibérée documentée dans `PLANS.md` Phase 3 (risque de méthodologie légale simulée). Pas de mode hors ligne (IndexedDB). |
| PRE-F02 | Quality — Management de la qualité | P2 | 🟡 | `NonConformity` ; **CAPA formel avec revue d'efficacité obligatoire terminé et vérifié en production** (2026-12-18) : `CapaAction` (corrective/préventive) liée à la non-conformité, clôture bloquée sans revue d'efficacité favorable. | Cartographie de processus, objectifs qualité — périmètre volontairement restreint, décision documentée dans `docs/STATUS.md`. |
| PRE-F03 | Safety — Santé et sécurité au travail | P1 | 🟢 | `Incident` (type INCIDENT/ACCIDENT/NEAR_MISS, gravité, causes racines, actions immédiates) ; `ActionPlan` lié. UI `/incidents`. Entité `Investigation` dédiée (cycle de vie OPEN→IN_PROGRESS→COMPLETED→CLOSED, enquêteur responsable, causes racines/conclusions/facteurs contributifs obligatoires avant complétion) **et** `SafetyObservation` (remontées terrain sans incident formel, anonymat possible, escalade créant un vrai incident lié) : construites, testées et **vérifiées en production le 2026-12-20** (voir §5ter et §5quinquies). | Pas de déclaration hors ligne avec synchronisation sans doublon ; pas de canal d'alerte redondant. |
| PRE-F04 | Environment — Management environnemental | P2 | 🟡 | `EnvironmentalAspect`, `ICPEItem`, `TMDItem`. UI `/environment`. | Pas de `waste_flow`/`monitoring_measure`/`permit` distincts, pas de conversion d'unités contrôlée, pas d'intégration Trackdéchets. |
| PRE-F05 | Energy — Management énergétique | P3 | ⛔ | Rien. | Tout : compteurs, relevés, baseline, EnPI, projets d'économie. |
| PRE-F06 | Compliance — Veille et conformité réglementaire | P1 | 🟡 | `Regulation`, `Obligation` (avec `disclaimer` légal obligatoire, `isValidatedByExpert`). UI `/regulation`. | Pas de pipeline de veille automatisé (ingestion sources officielles), pas de `legal_version`/`applicability` versionnés, pas de registre juridictions multi-pays. |
| PRE-F07 | Audit — Audits, inspections et certifications | P1 | ✅ | `Audit`, `AuditChecklist`, `AuditFinding` — bon recouvrement structurel. **2026-12-16** : `AuditProgram` ajouté (planification pluriannuelle par critère de risque, lié via `Audit.programId`) ; déclaration tracée d'absence de conflit d'intérêt obligatoire avant démarrage. **2026-12-18** : sélection d'un programme depuis le formulaire de création d'un audit ; seul un compte de rôle ≥ AUDITOR peut être assigné auditeur (400 sinon) ; seul l'auditeur désigné, en son nom propre, peut déclarer l'absence de conflit d'intérêt (403 sinon) — testé et vérifié en navigateur réel. UI `/audits`, `/audit-programs`. | Rien d'identifié à ce stade pour le périmètre P1. |
| PRE-F08 | Academy — Formation et LMS | P3 | ✅ | `TrainingCourse`, `TrainingModule`, `Quiz`, `Question`, `TrainingEnrollment`, `Certificate`, `AttendanceSheet` — couverture large, déjà en avance sur son lot (P3) car hérité du périmètre PREUVIA DUERP d'origine. UI `/training`, `/quiz`, `/certificates`. | Versionnement explicite cours↔résultats (le CDC exige que les résultats historiques restent liés à la version du cours au moment de l'évaluation) ; pas de contrôle d'identité proportionné à l'enjeu. |
| PRE-F09 | Skills — Compétences et habilitations | P2 | ✅ | `Skill`/`JobRequirement`/`WorkerSkill` (modèle de données structuré), workflow de validation par un validateur distinct du déclarant (testé E2E navigateur réel : auto-validation techniquement impossible même avec les droits suffisants), UI `/skills`. | Alertes d'expiration automatisées (champ de date présent, pas de notification planifiée). |
| PRE-F10 | ESG — Performance ESG, RSE et carbone | P3 | 🟡 | `ESGIndicator` (catégorie/cible/réel/année). UI `/esg`. | Pas de moteur de calcul carbone (`emission_factor`, `carbon_inventory`), pas de facteurs versionnés par source/année/géographie, pas de gestion de la matérialité. |
| PRE-F11 | Evidence — Documentation et preuves | P1 | 🟡 | `Document`, `Evidence` (liens polymorphes vers DUERP/action/incident/audit/EPI/vérification/obligation). **2026-12-16** : verrouillage réel d'une version approuvée — `PATCH` refuse (409) toute modification de contenu ou transition de statut hors ARCHIVED/OBSOLETE dès que `status === "APPROVED"` ; seule évolution possible via `POST /api/documents/[id]/revise` (nouvelle version DRAFT liée par `previousVersionId`, même schéma que DUERP) — testé et vérifié en navigateur réel. UI `/documents`. | Pas d'empreinte SHA-256 (pas de stockage objet réel aujourd'hui — `fileUrl` est une URL externe non hébergée, calculer un hash obligerait à télécharger une URL fournie par le client : risque SSRF non souhaité sans architecture de stockage dédiée), pas de stockage objet privé avec accès signé court, pas de règle de rétention par classe. |
| PRE-F12 | Chemical — Risques chimiques et FDS | P2 | 🟢 | Inventaire produits, FDS versionnées avec supersession, évaluation d'exposition, revue de substitution avec verrou de passage à SUBSTITUTED. Construit, testé et **vérifié en production le 2026-12-21** (voir §5septies). | Premier module P2, périmètre volontairement simple (pas de recherche automatisée de substituts, pas de catalogue de dangers externe). |
| PRE-F13 | Assets — Équipements, maintenance et contrôles | P2 | 🟡 | `EPIItem`, `PeriodicVerification` couvrent un sous-ensemble (EPI/vérifications périodiques). UI `/epi`. | Pas de gestion d'actifs généraliste (`asset`/`inspection_rule`/`maintenance_order`), pas de QR code terrain, pas de mise hors service tracée. |
| PRE-F14 | Contractors — Sous-traitants et permis de travail | P2 | ✅ | `ExternalCompany`, `PreventionPlan`, `WorkPermit` avec cycle de vie complet (DRAFT→ISSUED→SUSPENDED→ISSUED→CLOSED), testé, vérifié en navigateur réel (Phase 5). UI `/external-companies`. | Protocoles de chargement/déchargement (aucun modèle), signature électronique réelle (attestation déclarative uniquement). |
| PRE-F15 | Crisis — Urgences et continuité | P3 | ⛔ | Rien. | Tout : plans d'urgence, annuaire de crise, exercices, journal d'activation, alertes redondantes. |
| PRE-F16 | AI — Assistant QHSE sourcé | P2 | ⛔🟡 | Rien pour l'assistant QHSE lui-même (Phase 7/PREUVIA COPILOT reste désactivée). **Exception scopée (DEC-10, 2026-12-23)** : dans le parcours DATA uniquement, lecture/interprétation automatisée par IA des sources déposées (fichiers + liens) pour proposer extraits et propositions — jamais pour valider (`validate` reste réservé à `ORG_ADMIN` humain). Voir `docs/STATUS.md` §DEC-10. | Assistant QHSE conversationnel complet, décision d'habilitation par IA — toujours hors périmètre tant que non validés explicitement. |
| PRE-F17 | Analytics — Pilotage et consolidation | P1 | ✅ | `MetricDefinition`/`MetricSnapshot` versionnés (`version`, `@@unique([organizationId, key, version])`), **masquage réel des petits effectifs** (`minSampleSize`, appliqué côté API et affiché côté UI `/analytics`). **2026-12-18** : `ReportSchedule` — envoi mensuel automatisé par e-mail (destinataires configurables depuis `/analytics`), tâche planifiée `app/api/cron/analytics-reports` protégée par `CRON_SECRET`, idempotente par période. **Envoi réel confirmé en production** (domaine `preuvia360.com` vérifié dans Resend, e-mail reçu par Bertrand). | Rien d'identifié à ce stade pour le périmètre P1. |
| PRE-F18 | Partner — Portail consultants et IPRP | P2 | 🟡 | `ConsultancyWorkspace`, `ConsultantClientAccess` — bon recouvrement conceptuel (mandat, révocation, isolation testée IDOR). UI `/consultant`, `/admin/consultancy-workspaces` (Phase 2). | Missions détaillées, rapports, équipe, marque blanche — non commencés (`docs/STATUS.md` Phase 2). |
| PRE-F19 | Marketplace — Ressources, formations et prestations | P3 | ⛔ | Rien. | Tout : catalogue, vendeur, commande, licence, litiges. |

---

## 3. Socle transversal (Shared Digital Core)

| Catégorie | IDs | Statut | Existant | Manquant |
|---|---|---|---|---|
| Gouvernance/stack | CORE-01..07 | 🟡 | Stack déjà choisie et en production partielle : Next.js 15, Prisma 5, PostgreSQL (Neon), NextAuth v5, déploiement Vercel — CORE-02/CORE-06 sont donc **déjà tranchés en pratique**, pas à re-décider. Monolithe modulaire (CORE-07) respecté. | Pas de registre formel des exigences (CORE-01), pas d'ADR-STACK écrit, pas de RACI (CORE-04) nommé. |
| Multi-tenant et contrats de données | CORE-08..12 | 🟡 | Isolation par `organizationId` sur (quasi) tous les modèles, testée contre IDOR (`tests/integration/*`). | Pas de clé FK composite `(tenant_id, id)` ni de RLS PostgreSQL (CORE-08 le propose en défense supplémentaire) ; pas d'`Idempotency-Key` formalisée sur les mutations sensibles (CORE-10) ; pas d'enveloppe d'événements versionnée (CORE-11, aucun outbox/event bus dans ce dépôt). |
| Identité, autorisations, sécurité applicative | CORE-13..15 | 🟡 | Auth par mot de passe Argon2id + verrouillage (5 tentatives/15 min), RBAC serveur (`lib/rbac.ts`, `requirePermission`), CSP à nonce + HSTS vérifiés en navigateur réel. **MFA/TOTP obligatoire pour ORG_ADMIN/SUPER_ADMIN avec codes de secours à usage unique, confirmée en production avec un compte réel** ; SAST (`eslint-plugin-security`) et SCA (`audit-ci`) actifs à chaque build/CI. | Pas d'OIDC/PKCE, pas de DAST en CI, pas de pentest externe, pas d'audit ASVS formel. |
| RGPD, AI Act, i18n juridique | CORE-16..21 | 🟢 | `User.gdprDeletedAt`, disclaimers légaux systématiques (`PREUVIA_DISCLAIMER`, `Obligation.disclaimer`). Registre des traitements formel, AIPD (art. 35) et consentement versionné (`/gdpr/register`, modèle `ProcessingActivity`, cycle `DRAFT → ACTIVE → ARCHIVED`, publication bloquée tant que les mentions obligatoires de l'art. 30 manquent, et bloquée en plus tant qu'une AIPD requise n'est pas validée ; `ConsentVersion`/`ConsentRecord` avec supersession automatique) : **vérifiés en production le 2026-12-20** (voir §5quater et §5sexies). | Pas de packs pays (CORE-21) — produit mono-pays (France) aujourd'hui. |
| Passerelle IA, agents, CHBIE/SEFGIE/USREF | CORE-22..28 | ⛔ | Rien — cohérent avec la Phase 7 désactivée. | Tout : passerelle IA, évaluation, cadres CHBIE (comportemental) et SEFGIE (financier). |
| UX premium, i18n | CORE-29..30 | 🟡 | Design cohérent, responsive de base. Interface 100% français. | Pas de système i18n (30 langues cibles du CDC), pas d'audit WCAG 2.2 AA formel, pas de tokens de design documentés. |
| Hébergement, résilience | CORE-31..32 | 🟡 | Déploiement Vercel + Neon en cours de finalisation (cette session) ; HTTPS/TLS automatique. | Pas de test de charge, pas de SLO mesuré, pas de cellule multi-région, pas de plan de sauvegarde automatisé documenté en production (seul un test manuel `pg_dump`/`pg_restore` a été fait en Phase 8). |
| Billing, FinOps | CORE-33..37 | 🟡 | Stripe intégré (checkout, webhook signé idempotent, entitlements serveur réellement appliqués par plan) — mais **jamais testé avec une vraie clé Stripe**. Virement bancaire avec émission de facture réelle. | Pas de suivi FinOps par tenant, pas de plafond de coût automatique, pas de rapprochement des sous/trop-perçus. |
| Commercial, KPI | CORE-38..39 | ⛔ | Rien de structuré au-delà de la page `/analytics` basique. | Tableaux de bord NRR/GRR/CAC/LTV, études terrain, KPI par cohorte. |
| Recette, exploitation | CORE-40..43 | 🟡 | 153 tests Vitest (unitaires + intégration), `tsc`/`eslint` 0 erreur, `audit-ci` passé, build de production vert. **Suite E2E Playwright automatisée et versionnée dans le dépôt** (`tests/e2e/`, 8 scénarios navigateur réel : inscription/connexion, parcours DUERP, validation d'habilitation par un tiers distinct, MFA, CAPA, contrat de l'export, unités de travail), exécutée à chaque session. | Pas de test de charge (k6), pas de gate G0-G4 formalisée, pas de SBOM, pas de pentest, pas de DPIA. |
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

Les 7 priorités immédiates identifiées le 2026-12-16/18 **sont toutes
terminées et vérifiées en production** : consolidation P1 (verrouillage
Evidence, AuditProgram), PRE-F09 Skills, PRE-F02 Quality/CAPA, socle
sécurité (MFA/SAST/SCA/E2E), contrat de l'export DUERP, unités de
travail, PRE-F07 Audit (programme + séparation auditeur/audité) et
PRE-F17 Analytics (envoi mensuel automatisé, `report_schedule`, clos le
2026-12-18 — déploiement de données en attente, voir §5bis ci-dessous).
PRE-F03 Safety (entités `Investigation` et `SafetyObservation`), le
registre des traitements RGPD (CORE-16..21) et l'AIPD + consentement
versionné (CORE-16..21 également) ont été construits et testés la nuit
du 18 au 19/12 en l'absence de Bertrand, puis **déployés en production
le 2026-12-19** une fois les quatre migrations Neon exécutées par
Bertrand et la branche de développement poussée vers `main` avec son
autorisation explicite (voir §5ter, §5quater, §5quinquies et §5sexies).
Les quatre chantiers (§5ter à §5sexies) sont désormais **tous vérifiés
en production et définitivement clos** le 2026-12-20 — le registre
RGPD et l'AIPD + consentement versionné après correction d'un incident
(migration AIPD/consentement non réellement appliquée malgré un
historique Neon trompeur — voir détail en §5quater).

Sur demande explicite de Bertrand le 2026-12-20 ("Module P2 et la
suite... sans mon intervention"), le premier module P2 (**PRE-F12
Chemical**, §5septies) a été construit, testé, déployé le 2026-12-21
avec l'autorisation explicite de Bertrand, et **vérifié en navigateur
réel en production le même jour — définitivement clos**. Pour la
suite, dans l'esprit du lot **P1** du CDC (déjà la zone la plus avancée
de ce dépôt), candidats réalistes par ordre d'effort croissant :

1. **PRE-F16/AI — règle absolue levée par décision explicite du
   propriétaire le 2026-12-23, mais uniquement dans le périmètre précis
   de DEC-10** (lecture/interprétation automatisée par IA des sources
   déposées dans le parcours DATA — fichiers multi-formats et liens). Le
   reste de Phase 7 (PREUVIA COPILOT : conversation, décision
   d'habilitation par IA, etc.) reste désactivé. Voir `docs/STATUS.md`
   §DEC-10 pour la portée exacte et les garde-fous maintenus (quarantaine,
   revue obligatoire, validation humaine terminale inchangées).
2. **Autres modules P2/P3 sans aucune base existante (Energy, Crisis,
   Marketplace, Partner avancé, Quality avancé — Chemical clos le
   2026-12-21, voir §5septies)** : à traiter un par un, sur demande
   explicite, chacun comme un mini-projet avec son propre modèle de
   données — jamais en lot.
3. **International (INT-xx, AGT-xx, AUD-xx, fiches pays)**, y compris
   les packs pays RGPD (CORE-21) : à ne pas entamer techniquement avant
   que le propriétaire ait tranché les décisions de la section 5 (pays
   visés, budget, entité juridique, fournisseurs) — construire avant
   cette clarification reviendrait à deviner une stratégie commerciale.

Avec l'AIPD et le consentement versionné traités cette nuit, il ne reste
plus de candidat évident sur CORE-16..21 hors international (point 3).
Les priorités P1 identifiées le 2026-12-16/18 et les quatre chantiers
autonomes de cette nuit couvrent l'essentiel du périmètre atteignable
sans nouvelle décision business de Bertrand (DEC-06) ou nouvelle demande
explicite de module P2/P3.

### 5bis. PRE-F17 report_schedule — clos y compris côté exploitation (2026-12-18)

`CRON_SECRET` et `RESEND_API_KEY`/`EMAIL_FROM` ont été configurées sur
Vercel ; Bertrand a acheté et vérifié le domaine `preuvia360.com` (DNS
géré directement par Vercel) pour pouvoir envoyer depuis une adresse
`@preuvia360.com` plutôt que le domaine de test Resend. La tâche
planifiée a été déclenchée manuellement une première fois et a réellement
délivré un e-mail (`"sent":1,"simulated":0,"failed":0`), reçu et
confirmé par Bertrand. Plus aucune action en attente sur ce chantier.

### 5ter. PRE-F03 Investigation — clos, vérifié en production (2026-12-20)

Travail réalisé en autonomie pendant que Bertrand dormait, à sa demande
explicite ("fais tout ce que tu peux en transversale sans ma présence").
Par prudence délibérée, le code a d'abord été poussé uniquement sur la
branche de développement (`claude/preuvia-duerp-saas-build-3h6emb`,
dépôt BMANGA), pas sur `main` de Preuvia-360, tant que la migration Neon
n'avait pas été appliquée. Depuis, Bertrand a exécuté le script
`neon_migration_investigation.sql` et autorisé explicitement le
déploiement : la branche a été poussée vers `main` le 2026-12-19
(fast-forward `c456235..bf51301`). Bertrand a ensuite vérifié en
navigateur réel, en production : incident déclaré, enquête démarrée,
refus de clôture sans causes racines/conclusions confirmé, puis
enquête renseignée et clôturée — incident passé en "En investigation".
**Chantier définitivement clos.**

### 5quater. Registre RGPD des traitements — clos, vérifié en production (2026-12-20)

Deuxième chantier de la même nuit autonome, après PRE-F03 (§5ter). Même
prudence délibérée à l'origine : code poussé uniquement sur la branche
de développement tant que la table `processing_activities` n'existait
pas en base de production. Bertrand a depuis exécuté le script
`neon_migration_gdpr.sql` et autorisé le déploiement, inclus dans le
même push vers `main` que §5ter.

**Incident découvert puis résolu lors de la vérification du 2026-12-20**
: `/gdpr/register` plantait en production ("server-side exception").
Diagnostic par lecture directe (lecture seule) de la structure réelle
de la base Neon : le 4e script (`neon_migration_aipd_consent.sql`, voir
§5sexies) n'avait en réalité jamais été appliqué malgré un historique
Neon trompeur, laissant la colonne `requiresAipd` absente alors que le
schéma Prisma déployé l'attendait sur chaque lecture de
`ProcessingActivity`. Bertrand a réexécuté ce script, réellement cette
fois (confirmé par relecture directe de la base). Détail dans
`docs/HANDOFF.md`.

Bertrand a ensuite vérifié en navigateur réel, en production : création
d'un traitement, complétion des champs, publication réussie, puis
archivage confirmé (plus aucune action de modification proposée sur un
traitement archivé). **Chantier définitivement clos.**

### 5quinquies. SafetyObservation (remontées terrain) — clos, vérifié en production (2026-12-20)

Troisième chantier de la même nuit autonome, après PRE-F03 (§5ter) et le
registre RGPD (§5quater) — dernier manque identifié sur PRE-F03 dans le
gap-matrix. Même prudence délibérée à l'origine : code poussé
uniquement sur la branche de développement tant que la table
`safety_observations` n'existait pas en base de production. Bertrand a
depuis exécuté le script `neon_migration_safety_observation.sql` et
autorisé le déploiement, inclus dans le même push vers `main` que
§5ter et §5quater. Bertrand a ensuite vérifié en navigateur réel, en
production : remontée signalée anonymement depuis
`/safety-observations`, revue avec commentaire, puis escaladée —
confirmation qu'un vrai incident lié a été créé et que la remontée
escaladée n'offre plus aucune action. **Chantier définitivement clos.**

### 5sexies. AIPD + consentement versionné — clos, vérifié en production (2026-12-20)

Quatrième et dernier chantier de la même nuit autonome, après PRE-F03
(§5ter), le registre RGPD (§5quater) et `SafetyObservation` (§5quinquies)
— seul manque restant identifié sur CORE-16..21 une fois le registre
des traitements déployé. Le script `neon_migration_aipd_consent.sql`
n'avait en réalité pas été appliqué lors du premier passage (voir
l'incident décrit en §5quater) ; une fois réellement exécuté par
Bertrand, les tables `data_protection_impact_assessments`,
`consent_versions`, `consent_records` et la colonne
`processing_activities.requiresAipd` existent en production (vérifié
par lecture directe de la base).

Bertrand a ensuite vérifié en navigateur réel, en production : création
d'un 2e traitement avec "nécessite une AIPD" coché, publication refusée
tant que l'AIPD n'était pas validée, AIPD remplie et validée depuis
`/gdpr/register/[id]/aipd`, publication réussie ensuite, puis depuis
`/gdpr/register/[id]/consent` : publication d'une version de
consentement, don puis révocation du consentement, publication d'une
seconde version et confirmation que la première passe bien en
"Remplacée". **Chantier définitivement clos.**

Détail dans `docs/HANDOFF.md`.

### 5septies. PRE-F12 Chemical — risques chimiques et FDS — clos, vérifié en production (2026-12-21)

Premier module P2, sur demande explicite de Bertrand ("Module P2 et la
suite. sans mon intervention car je vais m'absenter", puis choix
explicite de "Chemical — Risques chimiques" parmi 4 candidats proposés).
Même prudence délibérée que les quatre chantiers précédents : code
poussé uniquement sur la branche de développement, jamais sur `main` de
Preuvia-360, tant que la migration Neon correspondante n'a pas été
appliquée par Bertrand lui-même.

Construit : `ChemicalProduct` (inventaire par organisation/site, cycle
`ACTIVE → SUBSTITUTED | WITHDRAWN` volontairement simple et définitif
une fois sorti — même principe que `ProcessingActivity.ARCHIVED`),
`SafetyDataSheet` (FDS versionnée par produit, supersession automatique
de la version précédente à chaque dépôt — même principe que
`ConsentVersion`), `ExposureAssessment` (évaluations d'exposition par
voie : inhalation, contact cutané, ingestion, contact oculaire, autre),
`SubstitutionReview` (revues de substitution, principe de l'art.
R4412-66 du code du travail — alternatives envisagées, conclusion,
justification). Règle métier centrale : un produit ne peut être marqué
`SUBSTITUTED` que si au moins une revue de substitution a conclu
explicitement à une substitution effective (`canMarkProductSubstituted`
dans `lib/chemical.ts`) — une simple intention ("PLANNED") ou une
impossibilité ne suffisent pas, exactement sur le modèle de
`canActivateWithAipd` pour l'AIPD. Module RBAC `chemical` (mêmes seuils
que `epi`/`environment` ; `validate` réservé à `ORG_ADMIN`). UI dédiée
`/chemical`, `/chemical/new`, `/chemical/[id]`.

256 tests (dont 19 nouveaux : 12 unitaires + 7 d'intégration Prisma) +
1 scénario E2E Playwright couvrant le cycle complet (création, dépôt de
deux versions de FDS avec supersession confirmée, ajout d'une évaluation
d'exposition, verrou de passage à SUBSTITUTED testé explicitement avec
une revue PLANNED insuffisante puis une revue SUBSTITUTED suffisante) +
`tsc`/`eslint --max-warnings=0`/`npm run build` verts. Migration testée
par rejeu complet des 22 migrations précédentes sur une base jetable,
puis script `neon_migration_chemical.sql` construit à la main (mêmes
contraintes, mêmes clés étrangères) et validé lui aussi sur une base
jetable séparée (`prisma migrate status` confirme "Database schema is
up to date!" après application manuelle) avant d'être envoyé à
Bertrand.

Migration `neon_migration_chemical.sql` exécutée par Bertrand dans Neon
→ SQL Editor le 2026-12-21, puis vérifiée par lecture directe de la
base de production (les 4 tables + la ligne `_prisma_migrations`
présentes — pas seulement l'historique de l'éditeur, leçon tirée de
l'incident du §5quater). Fusion de la branche de développement vers
`main` autorisée explicitement par Bertrand ("oui") et poussée
(`bf51301..81308e8`).

Vérification en navigateur réel par Bertrand le même jour, sur
production : création d'un produit chimique, dépôt d'une FDS v1 puis
v2 avec supersession confirmée (v1 passée en "Remplacée", v2 "En
vigueur"), ajout d'une évaluation d'exposition, puis test explicite du
verrou de substitution — bouton "Marquer substitué" resté désactivé
tant que seule une revue "Substitution planifiée" existait, débloqué
après ajout d'une seconde revue concluant à "Substitué", clic réussi,
produit passé au statut `SUBSTITUTED`. Les quatre composants du module
(inventaire, FDS versionnées, évaluation d'exposition, verrou de
substitution) sont confirmés fonctionnels de bout en bout en
production. **Chantier définitivement clos.**
