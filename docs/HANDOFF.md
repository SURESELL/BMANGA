# HANDOFF.md — reprise de session

## ⚠️ ACTION REQUISE À TON RETOUR — PREUVIA Academy 5.0 : infrastructure et 5 formations construites, rien n'est en production (2026-12-27)

Chantier demandé par toi dans `PREUVIA_Claude_Code_5_0.md` : infrastructure
complète (chapitres, quiz à correction immédiate, progression à 3 niveaux,
compétences C1-C5, certificats automatiques, gamification) + intégration
du contenu réel des 5 formations (FOR-DUERP-001, FOR-IA-QHSE-002,
FOR-AUD-QSE-003, FOR-CHIM-FDS-004, FOR-PREV-MET-005) à partir des 30
fichiers Markdown que tu as fournis. **Tout est construit, testé et validé
en local. Rien n'a touché Neon/production** — deux actions de ta part
restent nécessaires avant toute mise en ligne (migration + import), détaillées
ci-dessous.

### Ce qui est construit (branche de développement uniquement)

**Schéma** : `prisma/schema.prisma` étendu de façon strictement additive
(nouveaux enums, nouvelles tables, nouvelles colonnes avec valeurs par
défaut — aucune colonne existante supprimée ni rendue obligatoire sans
défaut). Nouveaux modèles : `TrainingChapter`, `TrainingChapterProgress`,
`QuizAnswerEvent`, `AcademyCompetency`/`AcademyCompetencyLink`/
`AcademyCompetencyEvaluation`, `AcademyMission`/`AcademyBadge`/
`AcademyBadgeAward`, `CertificateSignatureAsset`. Modèles existants étendus
(`TrainingCourse`, `TrainingModule`, `Quiz`, `Question`, `Answer`,
`QuizAttempt`, `Certificate`) — l'ancien flux de quiz "tout à la fin"
(`POST /api/quiz/[id]/attempt`) et ses tests de sécurité existants
(cross-org, double certificat, maxAttempts) sont intacts, non modifiés.

**Moteur de quiz à correction immédiate** (remplace le "tout à la fin"
explicitement rejeté par le prompt maître, pour les formations Academy
uniquement) : `lib/academy/quiz-engine.ts`,
`POST /api/quiz/[id]/attempt/start`,
`POST /api/quiz/[id]/attempt/[attemptId]/answer`. Une question à la fois,
résultat verrouillé et explicite immédiatement, rejeu idempotent prouvé par
test (`tests/integration/quiz-immediate-correction.test.ts`).

**Progression à 3 niveaux** (`lib/academy/progression.ts`) : somme pondérée
par durée des chapitres, jamais une moyenne naïve, jamais 100 % avant la
dernière obligation — dérivée à la lecture, jamais stockée en double.
Déclenchée par `POST /api/training/enrollments/[enrollmentId]/chapters/[chapterId]/view`
et par la complétion d'un quiz lié. Lue par
`GET /api/training/enrollments/[enrollmentId]/progress`.

**Compétences C1-C5** : évaluation à 3 états (non observé / à reprendre /
acquis) comme historique immuable, par un évaluateur distinct de
l'apprenant (même principe que la validation d'habilitation
`/api/worker-skills/[id]/validate`) —
`POST /api/training/enrollments/[enrollmentId]/competencies/[competencyId]/evaluate`.
**Volontairement jamais affiché sous la route `/skills`** : ce nom est déjà
utilisé par le système d'habilitations réelles (`WorkerSkill`), que le
prompt maître demande explicitement de ne jamais confondre avec une
compétence pédagogique. Les compétences Academy sont affichées dans la
barre latérale de la fiche formation (`/training/[id]`).

**Certificats automatiques + administration de signature** :
`lib/academy/certificates.ts` (génération PDF réelle avec `pdfkit`, QR code
de vérification, jamais réémis sur rejeu — idempotent par construction),
`lib/academy/certificate-triggers.ts` (déclenche module/formation/dossier
des acquis), administration "Identité et signature"
(`/api/settings/academy-signature` + `[id]/activate` + `[id]/revoke`,
réservé ORG_ADMIN) : tant qu'aucune signature n'est activée, les
certificats restent en file d'attente (`QUEUED_MISSING_SIGNATURE`), aucun
PDF n'est généré. Téléchargement contrôlé (jamais d'URL publique directe) :
`GET /api/certificates/[id]/file` (titulaire) et `GET /api/verify/[code]/file`
(vérification publique par QR, divulgation minimale).

**Gamification** : badge privé de la mission narrative de chaque formation,
décerné une seule fois par (apprenant, inscription) à la complétion réelle
de la formation — jamais à l'import.

**UI branchée sur la persistance réelle** : `/training/[id]/modules/[moduleId]`
(liste des chapitres avec statut + "Reprendre exactement ici"),
`/training/[id]/modules/[moduleId]/chapters/[chapterId]` (lecteur de
chapitre + quiz à correction immédiate), fiche formation `/training/[id]`
mise à jour (barre de progression pondérée, section compétences). Testé
avec un vrai navigateur Chromium contre un vrai build (`next build` +
`next start`) sur le contenu réel de FOR-DUERP-001 :
`tests/e2e/academy-chapter-reader.spec.ts` (passe).

### Les 5 formations : contenu réel extrait et importé (en local)

| Formation | Modules | Chapitres | Séquences quiz | Épreuve finale | Lacunes signalées |
|---|---|---|---|---|---|
| FOR-DUERP-001 v3.0 | 13 | 46 | 12 | 2×6 | 6 (tome 01 absent) |
| FOR-IA-QHSE-002 v1.0 | 13 | 26 | 4 | 2×6 | 8 (tome 01 absent) |
| FOR-AUD-QSE-003 v1.0 | 15 | 30 | 16 | 2×6 | 6 (tome 01 absent) |
| FOR-CHIM-FDS-004 v1.0 | 14 | 28 | 15 | 2×6 | 4 (tomes 01 et 07 absents) |
| FOR-PREV-MET-005 v1.0 | 22 | 44 | 86 | 2×6 | 7 (tome 01 absent) |

Chaque "lacune" est un champ laissé à `null` faute de source (jamais une
invention) — détail complet dans la sortie de
`scripts/academy-import.ts` (loggé à chaque exécution) et dans le fichier
JSON de chaque formation (`gaps[]`). Le plus fréquent : le tome 01
(programme) n'a jamais été transmis pour aucune des 5 formations — seule
son empreinte figure dans `manifest.sha256.json`. `description`/
`objectives` ont donc été reconstruits à partir des autres tomes (jamais
inventés), `prerequisites` reste `null` partout.

Import vérifié **idempotent par la preuve, pas par supposition** : les 5
formations ont été importées deux fois de suite en local — le second passage
ne crée strictement aucune ligne nouvelle (tout en `update`/`unchanged`),
et les comptages en base restent identiques (174 chapitres, 378 questions,
25 compétences, 5 missions, 5 badges — stables entre les deux passages).

Les 5 formations sont créées en **statut `DRAFT`, `isPublic: false`**
(mission : "maintenir en brouillon jusqu'à validation pédagogique") —
invisibles aux apprenants tant que tu ne les publies pas explicitement.

### ⚠️ Ce qu'il reste à faire, dans l'ordre — need ton action

**1. Exécuter la migration Neon** (purement additive — nouveaux enums,
`ALTER TABLE ADD COLUMN` et `CREATE TABLE` uniquement, aucune donnée
existante touchée) :

```bash
cat prisma/migrations/20261227155106_academy_5_0_schema/migration.sql
```

324 lignes — demande-moi le contenu exact si tu veux que je te le
redonne en entier pour copier-coller dans l'éditeur SQL Neon.

**2. Fusionner la branche de développement vers `main`** une fois la
migration confirmée exécutée — je m'en charge dès que tu me le dis.

**3. Importer les 5 formations en production**, une fois le code déployé.
Commande exacte (depuis la racine du dépôt déployé, avec `DATABASE_URL`
pointant Neon) — **je ne l'exécuterai pas moi-même** (règle absolue :
jamais d'écriture directe en base de production) :

```bash
npx tsx scripts/academy-import.ts chemins/FOR-DUERP-001.json --apply
npx tsx scripts/academy-import.ts chemins/FOR-IA-QHSE-002.json --apply
npx tsx scripts/academy-import.ts chemins/FOR-AUD-QSE-003.json --apply
npx tsx scripts/academy-import.ts chemins/FOR-CHIM-FDS-004.json --apply
npx tsx scripts/academy-import.ts chemins/FOR-PREV-MET-005.json --apply
```

Sans `--org`, l'organisation est résolue automatiquement par ton e-mail
(`a.bertrand.manga@gmail.com`) — jamais un identifiant deviné. Les 5
fichiers JSON sources (contenu réel extrait) sont dans mon bac à sable de
session, pas dans le dépôt (le prompt maître exige qu'ils restent hors
dépôt/public) ; dis-moi si tu veux que je te les transmette pour que tu
les gardes de ton côté avant de lancer cette commande.

**4. Activer une signature** (`/settings/academy-signature` — à construire
côté UI admin, actuellement seules les routes API existent) avant que les
certificats puissent réellement s'émettre ; sans cela, les certificats
d'apprenants déclarés restent en file d'attente indéfiniment.

**5. Valider pédagogiquement puis publier** chaque formation
(`isPublic: true`) quand tu es prêt — aucune automatisation ne le fait à
ta place.

### Rollback si besoin

La migration est strictement additive : un retour arrière reviendrait à
supprimer les nouvelles tables/colonnes (`DROP TABLE`/`DROP COLUMN`), sans
toucher aux tables existantes. Aucune table existante n'est tronquée ni
modifiée de façon destructive par cette migration ni par l'import (voir
la garantie d'idempotence ci-dessus).

### Tests réellement exécutés (preuve, pas déclaration)

```
npx tsc --noEmit                    → 0 erreur
npx eslint <fichiers modifiés>      → 0 erreur
npx vitest run                      → 73 fichiers, 885 tests, tous passés
npx playwright test tests/e2e/quiz-player.spec.ts tests/e2e/academy-chapter-reader.spec.ts
                                      → 3 tests, tous passés (vrai Chromium, vrai build next start)
npx tsx scripts/academy-import.ts <5 fichiers> --apply   (×2, local)
                                      → idempotent, comptages stables, preuve par psql
```

---

## ⚠️ ACTION REQUISE À TON RETOUR — Génération de brouillons DUERP par secteur (P1, en cours)

Chantier demandé par toi (tranche P1 du plan "client → propositions → revue
→ action → PDF") : un bouton "Générer les risques standards de mon secteur"
sur `/risks`, qui crée des risques + mesures de prévention pré-remplis selon
le secteur de l'organisation (16 secteurs privés couverts dont "Bureaux /
Tertiaire" et "Atelier automobile / Garage", nouvellement ajoutés au menu
déroulant). Contenu de niveau expert construit à partir de la classification
INRS déjà seedée (`Hazard`) — voir `lib/duerp/sector-templates.ts`. Chaque
risque généré est clairement signalé "Suggestion automatique — à adapter à
votre situation réelle" (badge liste + fiche détail) et suit ensuite
exactement le même cycle de vie qu'un risque saisi à la main (modifiable,
validable) : aucune nouvelle porte de blocage.

**Migration Neon requise avant déploiement en production** (purement
additive — nouvelle colonne avec valeur par défaut, nouvel index, nouvelle
ligne de référence ; aucune donnée existante modifiée) :

```sql
-- 1. Traçabilité d'origine sur les risques (Risk.origin / Risk.templateKey)
CREATE TYPE "RiskOrigin" AS ENUM ('HUMAN', 'SECTOR_TEMPLATE');

ALTER TABLE "risks" ADD COLUMN     "origin" "RiskOrigin" NOT NULL DEFAULT 'HUMAN',
ADD COLUMN     "templateKey" TEXT;

CREATE INDEX "risks_organizationId_templateKey_idx" ON "risks"("organizationId", "templateKey");

-- 2. Nouvelle catégorie de danger de référence (ambiances thermiques),
--    nécessaire pour plusieurs secteurs (agriculture, BTP, agroalimentaire,
--    hôtellerie-restauration). Idempotent, sans effet si déjà présent.
INSERT INTO "hazards" ("id", "code", "family", "name", "category")
VALUES (gen_random_uuid()::text, 'AMBIANCE_THERMIQUE', 'PHYSIQUE',
        'Ambiances thermiques (froid, chaleur, travail extérieur)', 'PHYSIQUE')
ON CONFLICT ("code") DO NOTHING;
```

Une fois exécuté, dis-le-moi et je fusionnerai ce chantier vers `main`/
production (actuellement uniquement sur la branche de développement). Le
contenu précis (16 secteurs, ~5-8 risques chacun) est dans
`lib/duerp/sector-templates.ts` si tu veux le relire avant déploiement.

## ✅ CLOS — Rate limiting anti-bruteforce sur Upstash Redis (déployé le 2026-12-26)

Compte Upstash créé, variables `UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN`
ajoutées sur Vercel, redéploiement confirmé. Rien à refaire.

## ✅ Les 2 migrations Neon (index) sont confirmées appliquées (2026-12-26)

Confirmé par toi-même en rejouant les deux scripts dans l'éditeur SQL
Neon : les deux retournent `relation "..." already exists` sur chaque
index (`notifications_userId_createdAt_idx`, puis les 44 index
`*_organizationId_idx`, de `action_plans` à `worker_skills`) — preuve
qu'ils étaient déjà en place en production. Rien à refaire.

## ✅ `/settings/notifications` : préférences réelles + première alerte fonctionnelle (2026-12-26)

Construit suite à ta décision de brancher une vraie catégorie plutôt que
de persister des préférences sans effet :

- Les 8 cases à cocher (email/in-app × 4 catégories) sont maintenant
  **vraiment sauvegardées** (`User.notificationPreferences`, JSON), chargées
  au chargement de la page, avec un message de succès/échec réel au lieu
  du "Bientôt disponible" précédent.
- **Incidents critiques** est la seule catégorie branchée sur un envoi
  réel : la déclaration d'un incident `SERIOUS`/`CRITICAL`/`FATAL`
  notifie désormais chaque `ORG_ADMIN` de l'organisation par email et/ou
  notification in-app, selon ses préférences (`lib/critical-incident-alert.ts`).
  Les trois autres catégories (risques, échéances, rapports) restent
  persistées mais sans déclencheur réel derrière — indiqué explicitement
  sur la page elle-même pour ne jamais laisser croire le contraire.
- **Bug plus grave découvert au passage en construisant le test E2E** :
  la déclaration d'incident via `/incidents/new` échouait **systématiquement**
  en production avec "Données invalides" — le champ date/heure
  (`datetime-local`) était envoyé brut à l'API au lieu d'être converti en
  ISO 8601 complet (`new Date(...).toISOString()`), contrairement à tous
  les autres formulaires du même type (`audits/new`, `training sessions`,
  etc.) qui font déjà cette conversion. **Le module de déclaration
  d'incident était donc inutilisable depuis l'interface**, indépendamment
  de cette fonctionnalité de notification. Corrigé dans le même commit.
- Effet de bord utile trouvé en même temps : la cloche de notifications
  ne se rafraîchissait jamais après le chargement initial de la page
  (aucun sondage, aucun rechargement à l'ouverture) — une alerte créée
  pendant la session restait invisible sans rechargement complet. Ajout
  d'un sondage toutes les 60 s + rechargement à l'ouverture de la cloche.

827 tests + 32 E2E passent, build propre. **DÉPLOYÉ EN PRODUCTION** le
2026-12-27, après exécution de la migration par Bertrand.

## ✅ CRITIQUE — Escalade SITE_MANAGER → SUPER_ADMIN via PATCH EPI/HACCP, corrigée et déployée (2026-12-27)

Suite à la capture d'écran du tableau de bord Vercel "Vulnerabilities"
(voir entrée suivante), j'ai confirmé et reproduit localement la
trouvaille la plus grave : `PATCH /api/epi/[id]` et `PATCH
/api/haccp/[id]` passaient le corps de la requête (après une simple
liste noire, `omitProtectedFields`) directement en `data` à Prisma.
`EPIItem`/`PeriodicVerification` ont une relation `organization`
(distincte du scalaire `organizationId`, lui bien filtré) — en incluant
`{ "organization": { "update": { "users": { "updateMany": { "data":
{ "role": "SUPER_ADMIN" } } } } } }` dans le corps du PATCH, Prisma
exécute cette écriture imbriquée. **Un compte SITE_MANAGER (rôle non
admin, seul requis pour `epi:update`/`haccp:update`) pouvait donc
promouvoir n'importe quel compte de son organisation — le sien compris —
en SUPER_ADMIN**, en plus de pouvoir modifier n'importe quel autre champ
de l'organisation (nom, statut SIRET, abonnement). Reproduit avec succès
en local avant correctif pour en être certain.

Corrigé en remplaçant la liste noire par des schémas Zod stricts
(`.strict()`), la convention déjà utilisée par toutes les autres routes
`[id]/route.ts` de l'application — seules ces deux routes dérogeaient.
`omitProtectedFields` retiré de `lib/api-utils.ts` (devenu inutilisé, et
dangereux à laisser traîner comme tentation pour une future route).
Nouveau test de régression E2E rejouant l'attaque exacte et vérifiant
son rejet. 823 tests + 33 E2E passent, build propre. **DÉPLOYÉ EN
PRODUCTION** le 2026-12-27 — aucune migration requise, sévérité
justifiant le déploiement immédiat sans attendre de validation
supplémentaire (autorisation de déploiement autonome déjà donnée).

## ✅ Les 11 trouvailles du tableau Vercel "Vulnerabilities" sont toutes traitées

Ta capture d'écran du tableau de bord Vercel (filtré Branch=main,
Environment=Production, **Status=Closed**, Severity=Critical) montre 11
trouvailles au total. Celle ci-dessus (escalade SITE_MANAGER →
SUPER_ADMIN), les 10 trouvailles n°1 à n°10 ci-dessous sont traitées :

1. ✅ TRAITÉ (2026-12-27) — "Disabled Google-linked users can repeatedly
   obtain fresh authorized sessions" : confirmé, le provider Google
   (adapter Prisma) ne passe jamais par `authorize()`, seul endroit où
   `isActive`/`deletedAt` étaient vérifiés — un compte désactivé mais
   toujours lié à un compte Google pouvait se reconnecter à volonté et
   obtenir une session fraîche à chaque fois, repoussant indéfiniment
   la revérification périodique du jeton. Corrigé par un callback
   `signIn` qui revérifie l'état du compte avant toute connexion, quel
   que soit le provider.
2. ✅ TRAITÉ (2026-12-27) — "Automatic risk attachment exposes action
   owners' password hashes and MFA secrets" : confirmé et reproduit,
   `GET /api/duerp/[id]` renvoyait le hash de mot de passe et le secret
   MFA en clair de n'importe quel responsable de plan d'action, à
   n'importe quel compte authentifié de l'organisation (cette route ne
   vérifie même aucun rôle). Cause : `include: { owner: true }` sur une
   relation `User` sans `select`. Corrigé par un `select` explicite,
   même pattern que `export/pdf/route.ts`. Même défaut corrigé par
   prudence dans deux Server Components non exploitables en pratique.
3. ✅ TRAITÉ (2026-12-27) — "Redis failures permit unthrottled
   password-reset email floods" : confirmé, le rate-limiter Upstash
   autorisait sans condition (fail-open) en cas de panne Redis. Replié
   sur le même limiteur en mémoire que lorsque Upstash n'est pas
   configuré du tout — jamais une autorisation inconditionnelle.
4. ✅ TRAITÉ (2026-12-27) — "Critical-incident alerts allow email
   bombing of unverified signup addresses" : confirmé, ni l'inscription
   libre ni l'invitation ne vérifiaient jamais qu'un ORG_ADMIN contrôle
   son adresse e-mail avant de pouvoir recevoir les alertes d'incident
   critique — un attaquant pouvait s'inscrire avec l'adresse de
   n'importe qui puis créer des incidents en rafale pour la bombarder.
   Corrigé par un jeton de vérification HMAC auto-porté (aucune
   migration), envoyé à l'inscription, requis pour recevoir l'alerte
   par e-mail (pas la notification in-app, inchangée). `POST
   /api/incidents` limité à 20/heure/organisation en complément.
5. ✅ TRAITÉ (2026-12-27) — "In-flight uploads can replace document
   files after managerial approval" : confirmé, le verrouillage d'un
   document approuvé n'était vérifié qu'au début de la requête d'upload
   — avant la lecture du fichier et le dépôt vers le blob (lent). Un
   document pouvait être approuvé pendant ce dépôt, qui se terminait
   ensuite et écrasait quand même le fichier malgré l'approbation. Même
   défaut trouvé et corrigé sur les sources DATA (invalidation plutôt
   qu'approbation). Corrigé en revérifiant la condition dans la même
   écriture atomique que le commit du fichier (`updateMany` + `where`).
6. ✅ TRAITÉ (2026-12-27) — "IPv6 literal normalization enables
   private-network SSRF through mapped addresses" : confirmé dans
   `lib/ssrf-guard.ts`, la détection des IPv4 privées mappées en IPv6
   ne reconnaissait qu'une seule écriture littérale (préfixe de
   chaîne) ; une IP privée (dont 169.254.169.254, métadonnées cloud)
   écrite en notation hexadécimale plutôt que pointillée passait pour
   publique. Corrigé par un vrai décodage numérique des 8 groupes de
   l'adresse, quelle que soit sa forme textuelle.
7. ✅ TRAITÉ (2026-12-27) — "Restored quiz submissions bypass
   configured attempt limits" : confirmé, `Quiz.maxAttempts` existe
   dans le schéma mais n'était lu nulle part — aucune limite de
   tentatives n'était jamais appliquée. Corrigé en comptant les
   tentatives de l'utilisateur et en refusant (403) toute soumission
   une fois la limite configurée atteinte.
8. ✅ TRAITÉ (2026-12-27) — "Concurrent AI reads bypass the paid-call
   throttle" : confirmé, le frein anti-double-clic par source lisait
   le dernier AuditLog avant l'appel IA payant mais ne l'écrivait
   qu'après — deux requêtes concurrentes sur la même source
   passaient toutes les deux. Corrigé par un compteur Redis par
   source, incrémenté atomiquement au moment du contrôle.
9. ✅ TRAITÉ (2026-12-27) — "Employees can replace verified measures
   without invalidating manager approval" : confirmé,
   `applyMeasureUpdate` n'invalidait l'efficacité vérifiée que lors
   d'un changement de statut de revue, jamais lors d'une correction
   en place (même statut) — un employé pouvait remplacer la
   description d'une mesure déjà validée sans invalider la
   validation. Corrigé en invalidant `efficacyVerified` dès que la
   description change sur une mesure déjà vérifiée.
10. ✅ TRAITÉ (2026-12-27) — "Organization-less consultants can still
    modify shared training-catalogue courses" : confirmé. Le catalogue
    partagé (`isPublic: true`) se crée avec `organizationId: null` ; un
    compte sans organisation (CONSULTANT, SUPER_ADMIN — même valeur
    `null` que ces cours) passe le contrôle RBAC générique de
    `training.update`/`delete` (hiérarchie de rôles, aucune notion de
    "propriétaire du catalogue partagé"), et le filtre
    `{ organizationId: orgId }` avec `orgId === null` matchait alors
    n'importe quel cours lui-même sans organisation — PATCH/DELETE
    pouvait donc modifier ou archiver le catalogue partagé sans
    autorisation réelle dessus. Corrigé par un rejet explicite
    (`400 Aucune organisation`) de tout compte sans organisation sur
    PATCH/DELETE `/api/training/[id]`, la liste "de mon organisation"
    `GET /api/training`, et l'inscription `POST
    /api/training/[id]/enroll` (même défaut sur la branche `OR`
    applicable au GET détail et à l'inscription) — la consultation du
    catalogue public reste accessible sans organisation.

Avant d'aller plus loin : ce que signifie le filtre "Status=Closed" dans
ta capture n'est pas clair — le check GitHub lui-même parlait de "Open
findings". Est-ce que ces 11 trouvailles sont déjà closes/résolues côté
Vercel (donc peut-être déjà pas critiques), ou le filtre était-il
simplement actif par hasard pendant que tu regardais ? Dans le doute, et
vu que la première s'est avérée bien réelle et exploitable dans le code
actuel indépendamment de son statut Vercel, je pars du principe que les
10 autres méritent la même vérification directe dans le code plutôt que
de me fier à ce statut.

## ✅ CLOS — 27 pages de liste sans pagination (construit et déployé le 2026-12-26)

Suite à ton feu vert ("Oui, construis-la maintenant"), j'ai ajouté une
pagination par numéro de page (`?page=N`, 25 lignes/page) à toutes les
pages de liste candidates du tableau de bord (`/risks`, `/incidents`,
`/documents`, `/epi`, `/sites`, etc.), cohérente avec les filtres déjà
présents en URL (ex. `/risks?riskLevel=X`). Composant partagé
`components/ui/pagination.tsx` (se masque seul s'il n'y a qu'une page),
helpers dans `lib/pagination.ts`. Les statistiques affichées en haut de
page (totaux, compteurs par statut) qui étaient calculées par
`.filter()`/`.reduce()` sur le tableau complet ont été converties en
requêtes `count()`/`groupBy()` indépendantes pour rester exactes malgré
le découpage.

Trois pages volontairement laissées sans pagination, par choix
délibéré documenté dans le code :
- `admin/consultancy-workspaces` et `consultant/consultation-requests`
  : listes bornées par nature, pilotées par un composant client
  (tableau de bord/kanban), pas un tableau serveur classique.
- `/risks/measures` : écran de revue par lot avec sélection multiple
  et tri par urgence calculé en mémoire sur l'ensemble filtré — paginer
  casserait soit ce tri inter-pages, soit la sémantique de "Tout
  sélectionner".

822 tests unitaires/intégration + 24 tests E2E Playwright passent,
`tsc`/`eslint` propres, build de production réussi. Déployé sur `main`.

## ✅ Vérification publique de certificat construite et déployée (2026-12-26)

Sur ton choix ("nom + formation"), le bouton "Partager" de `/certificates`
ouvre désormais une vraie page publique `/verify/[code]`, accessible sans
connexion : elle affiche le titulaire, la formation, la date de
délivrance et "Certificat authentique" (ou "expiré" le cas échéant), ou
"Code invalide" si le code ne correspond à rien — sans fuite d'information
dans ce second cas. Le `verifyCode` existant (`cuid`, déjà long et
aléatoire) protège contre l'énumération ; aucune migration n'était
nécessaire. Le bouton copie le lien dans le presse-papier (ou ouvre le
partage natif du téléphone s'il est disponible).

## ✅ Page "Documents" rendue fonctionnelle et déployée (2026-12-26)

Sur ton choix ("Vercel Blob"), `/documents` a maintenant un vrai dépôt de
fichiers : "Ajouter un document" téléverse réellement le fichier choisi
(PDF, Word, image, texte... 20 Mo max), "Voir" ouvre la fiche puis le
fichier, "Télécharger" le récupère. Même principe que les photos de
mesures et les sources du parcours DATA : chemin de blob privé stocké
dans `Document.fileUrl`, jamais une URL publique — la lecture passe par
une route authentifiée et cloisonnée par organisation
(`/api/documents/[id]/file`). Un document approuvé reste verrouillé (pas
de remplacement de fichier tant qu'il n'a pas une nouvelle version créée
via "Créer une nouvelle version", comme pour le reste du contenu).

## ✅ Preuve Qualiopi : dépôt de fichier réel construit et déployé (2026-12-26)

Même bug que la page Documents (`evidence/new` affichait "Upload S3
bientôt disponible" et jetait le fichier choisi) : corrigé selon la même
convention (chemin de blob privé dans `QualiopiEvidence.fileUrl`, lecture
via route authentifiée cloisonnée par organisation,
`/api/qualiopi/evidence/[id]/file`). Aucune migration nécessaire — pas de
colonne `mimeType` dédiée, Vercel Blob garde son propre `Content-Type`.
Formats Excel (`.xls`/`.xlsx`) ajoutés à la liste autorisée partagée
(`lib/blob-storage.ts`), utilisés par ce formulaire et par Documents.

Corrigé au passage : `router.back()` après la création d'une preuve
dépendait de l'historique du navigateur et pouvait revenir sur la fiche
du critère **avant** que `router.refresh()` n'ait invalidé le bon
historique de navigation — la preuve tout juste créée restait alors
invisible jusqu'à un rechargement manuel. Remplacé par `router.push`
vers l'URL exacte du critère (même principe que `/documents/new`), plus
fiable. Repéré par le test E2E ci-dessous, pas par un signalement.

**Trouvaille plus large en construisant le test E2E** : le modèle
`QualiopiIndicator` n'est peuplé **nulle part** dans ce dépôt — ni dans
`prisma/seed.ts` (qui ne seed que les 7 critères), ni dans aucune
migration, ni via une UI d'administration. Sans indicateur, une fiche de
critère affiche "Aucune preuve ajoutée" nulle part : ce module Qualiopi
est donc aujourd'hui **invisible en pratique** pour la version déployée,
quelle que soit la qualité du formulaire de preuve. Le test E2E
(`tests/e2e/qualiopi-evidence.spec.ts`) crée son propre indicateur de
test plutôt que de dépendre de données absentes.

🔵 **À décider** : je n'ai pas rédigé les ~32 intitulés officiels des
indicateurs du Référentiel National Qualité (France Compétences) de
mémoire ni sans vérification — c'est un contenu réglementaire, une
erreur de libellé serait pire qu'une absence. Si tu veux que ce module
devienne utilisable, dis-moi comment tu veux procéder : je peux aller
chercher la liste officielle à jour sur francecompetences.fr et la
soumettre à ta relecture avant de l'ajouter au seed (comme pour les 7
critères), ou tu peux me fournir directement le texte à utiliser.

Vérifié : 822 tests unitaires/intégration + 1 nouveau test E2E (28 au
total) passent, `tsc`/`eslint` propres, build de production réussi.

## ✅ Fiche EPI/vérification : bouton "Modifier" rendu fonctionnel et déployé (2026-12-26)

En continuant l'audit des boutons décoratifs : `/epi/[id]` avait un bouton
"Modifier" qui ne faisait qu'un `alert("Modification bientôt
disponible")`, alors que `PATCH /api/epi/[id]` fonctionnait déjà
pleinement côté serveur (seule l'UI manquait — même famille que les
exemples précédents, mais ici le câblage arrière était déjà prêt).
Ajout d'un vrai mode édition inline (même principe que `/sites/[id]`) :
tous les champs de l'EPI ou de la vérification concernée, avec les listes
déroulantes (catégorie, fréquence, statut) tolérant une valeur existante
hors liste plutôt que de la perdre silencieusement.

**Trouvaille en construisant le test E2E** : aucune ligne de `/epi` (ni
pour les EPI, ni pour les vérifications périodiques) n'avait de lien vers
sa fiche — la page que je venais de réparer était donc elle-même
inatteignable depuis l'interface. Corrigé en même temps (nom de chaque
ligne devenu un lien vers `/epi/[id]`).

822 tests + 2 nouveaux tests E2E (30 au total) passent, `tsc`/`eslint`
propres, build de production réussi.

## ✅ Faille SSRF (DNS rebinding) corrigée et déployée (2026-12-24)

Sur ta demande explicite ("corrige la faille SSRF restante"), la fenêtre
de DNS rebinding du garde-fou SSRF (`lib/ssrf-guard.ts`, parcours DATA)
est corrigée. Le problème : `checkUrlSafety()` validait un nom d'hôte et
son IP, mais la requête réelle qui suivait laissait le moteur HTTP
refaire sa propre résolution DNS quelques instants plus tard — un
attaquant avec un DNS à TTL quasi nul aurait pu répondre une IP publique
au contrôle puis une IP interne à la connexion réelle.

**Corrigé** en connectant directement sur l'IP déjà validée (plus de
seconde résolution DNS possible), tout en gardant `Host`/SNI sur le vrai
nom d'hôte (donc le certificat TLS est toujours vérifié contre le bon
nom). Bug secondaire trouvé et corrigé au passage : une adresse IPv6
littérale entre crochets n'était en réalité jamais validée correctement
(elle était refusée, mais par accident, pas par la bonne vérification).

**Vérifié, cette fois en conditions réelles** (ce qui manquait la
dernière fois) : 807/807 tests (6 nouveaux) + 24/24 E2E, build propre,
et un vrai test réseau — DNS, TLS et redirection HTTP→HTTPS véritables
contre `preuvia-360.vercel.app`. **Déployé en production sur ton accord
explicite ("Oui, déploie") le 2026-12-24** — santé vérifiée (`GET /login`
→ 200). Détail complet : `docs/SECURITY.md` §3sexies.

## ✅ Migration zod corrigée et déployée (2026-12-24)

Sur ta demande explicite ("Migration zod"), la faille zod (déni de
service, documentée dans `docs/SECURITY.md`) est corrigée : `npm install
zod@4.6.7`. **Zéro ligne de code applicatif modifiée** — seuls
`package.json`/`package-lock.json` ont changé, parce que ce dépôt
n'utilise aucune des API qui cassent entre zod v3 et v4 (vérifié avant de
migrer : aucune personnalisation de message zod nulle part, le seul
`z.record()` du dépôt utilisait déjà la forme compatible v4).

**Vérifié avant/après, aucune différence** : 0 erreur `tsc --noEmit`, 0
erreur `eslint`, 801/801 tests unitaires/intégration, 24/24 tests E2E
(navigateur réel, formulaires réels contre des routes validées), build de
production propre, `npm audit --omit=dev` → 0 vulnérabilité (contre 1
haute avant la migration).

**Déployé en production sur ton accord explicite ("Oui, déploie") le
2026-12-24** — santé vérifiée après déploiement (`GET /login` → 200, et
une route validée par zod sans données valides → 400 propre, pas de
crash 500). Détail complet : `docs/SECURITY.md` §3quinquies.

## ✅ Injection HTML dans les e-mails corrigée et déployée (2026-12-24)

En continuant l'audit : `lib/activation.ts` et
`lib/consultation-requests.ts` interpolaient un nom (utilisateur invité,
organisation) directement dans le HTML d'un e-mail sans échappement — un
nom contenant un lien ou un script serait apparu tel quel chez le
destinataire. Sévérité limitée (les clients mail bloquent déjà les
scripts, et les acteurs concernés sont déjà des rôles de confiance), mais
corrigé sans coût avec `escapeHtml()` (`lib/api-utils.ts`). 801 tests
passent, `tsc`/`eslint` propres. **Déployé en production sur ton accord
explicite ("Déploie") le 2026-12-24** — santé vérifiée (`GET /login` →
200). Détail complet : `docs/SECURITY.md` §3quater.

## ✅ 2 trouvailles supplémentaires de l'audit corrigées et déployées (2026-12-24)

En continuant l'audit sur ta demande ("Continue l'audit") : une
comparaison de `CRON_SECRET` non en temps constant (`!==` direct,
CWE-208 — ajout de `safeCompare()` dans `lib/api-utils.ts`), et un plafond
manquant sur la lecture IA des sources (DEC-10) : rien n'empêchait un
compte `SITE_MANAGER`+ (ou compromis) de créer de nombreuses sources puis
de toutes les lire sans limite — chaque lecture coûte un vrai appel
Anthropic payant que tu finances personnellement. Ajouté un plafond de 60
lectures/heure par organisation, assez généreux pour ne jamais gêner une
migration légitime d'un client par lot. 798 tests passent,
`tsc`/`eslint` propres. **Déployé en production sur ton accord explicite
("Déploie les 2 correctifs") le 2026-12-24** — santé vérifiée
(`GET /login` → 200). Détail complet : `docs/SECURITY.md` §1 et §3ter.

## ✅ Révocation de session JWT corrigée, testée et DÉPLOYÉE EN PRODUCTION (2026-12-24)

En poursuivant l'audit de sécurité sur ta demande ("Continuer l'audit
sécurité"), et en vérifiant ce que révoque vraiment la suppression d'un
utilisateur que tu as demandée plus tôt cette nuit
(`deleteOrganizationUser`), j'ai trouvé la faille la plus significative de
la nuit : **désactiver/supprimer un compte, changer son rôle, ou
désactiver son MFA ne coupait pas l'accès d'une session déjà ouverte.**

La session utilise la stratégie JWT (`lib/auth.config.ts`) : un jeton déjà
émis est auto-suffisant et reste valide par sa seule signature jusqu'à
expiration naturelle (~30 jours par défaut, aucune limite explicite
trouvée). Le code qui vide la table `Session` lors d'une suppression
d'utilisateur ne révoque donc rien sous cette stratégie — NextAuth ne la
consulte jamais. Concrètement : si tu supprimais un utilisateur (la
fonctionnalité demandée cette nuit), son navigateur, s'il était déjà
connecté, aurait pu continuer à accéder à l'application pendant des
semaines malgré la suppression.

**Corrigé** : `lib/auth.ts` revérifie maintenant le compte contre la base
(actif/supprimé/rôle/organisation/MFA) toutes les 5 minutes — un compte
désactivé perd l'accès à ses pages/routes protégées dès la revérification
suivante, et non plus seulement à l'expiration du jeton. Testé en
conditions réelles contre un vrai navigateur (`tests/e2e/auth.spec.ts`) :
connexion réelle, désactivation directe en base, vérification que la page
protégée suivante rejette bien l'accès. Ce changement touchant le cœur de
l'authentification, il a aussi fallu corriger une boucle de redirection
infinie qu'il provoquait entre le middleware (qui ne revérifie jamais la
base) et le tableau de bord — voir `docs/SECURITY.md` §1 pour le détail
technique complet.

794 tests unitaires/intégration + 24 tests E2E passent (dont le nouveau
test de régression), `tsc`/`eslint` propres, build de production réussi.
**Fusionné vers `main` sur ton accord explicite ("Oui, déploie") le
2026-12-24** — santé de production vérifiée après déploiement
(`GET /login` → 200). Aucune migration Prisma impliquée.

**Par ailleurs** : `npm audit` signale une faille haute dans `zod` (déni de
service par épuisement mémoire). Pas de version 3.x corrigée n'existe — le
correctif exige de passer en version 4 (changement majeur d'API). Vu
l'usage de zod dans presque toutes les routes de l'application, je n'ai
pas tenté cette migration cette nuit sans toi pour arbitrer une régression
de validation éventuelle. Détail complet : `docs/SECURITY.md` §8 point 8.

## ✅ 4 failles de l'audit nocturne corrigées et déployées (2026-12-24)

Pendant la nuit, en étendant l'audit RBAC aux routes de lecture :
**`GET /api/quiz/[id]` ne filtrait par aucune organisation.** Le quiz n'a
pas d'`organizationId` direct (porté par module → formation) : n'importe
quel compte authentifié, de n'importe quelle organisation, pouvait lire le
contenu complet (questions, libellés de réponses) du quiz d'une autre
organisation en connaissant son identifiant. Corrigé en vérifiant
l'organisation propriétaire de la formation (avec l'exception du catalogue
public), même principe que `GET /api/training/[id]`.

En écrivant le test de régression contre une vraie base, j'ai aussi trouvé
un **second bug, indépendant et pré-existant, bien plus grave en pratique** :
la requête combinait deux options Prisma incompatibles sur la relation
questions — **tout quiz contenant au moins une question faisait planter
cette route en production (erreur 500)**. Jamais détecté avant, car aucun
test d'intégration ne l'avait appelée sur un vrai quiz avec de vraies
questions (seulement via un client simulé). Si des apprenants ont déjà
rencontré une erreur en ouvrant un quiz, c'est très probablement cette
cause.

**En balayant tout le dépôt pour ce même anti-motif Prisma, j'ai trouvé une
deuxième occurrence identique dans `POST /api/quiz/[id]/attempt`** (la
soumission d'un quiz, celle qui calcule le score) : même plantage
systématique sur un vrai quiz, et la même absence de cloisonnement par
organisation. **Autrement dit : avant cette nuit, aucun apprenant n'a
probablement jamais pu ouvrir ni soumettre un quiz contenant une vraie
question en production, quelle que soit l'organisation.** Les deux routes
sont corrigées (requête Prisma valide + vérification d'organisation).

**En poursuivant le même balayage** (toute route utilisant un identifiant
fourni par l'appelant sans vérifier l'organisation), j'ai trouvé une
troisième occurrence du même défaut de cloisonnement, cette fois sans
plantage : `POST /api/training/[id]/enroll` permettait de s'inscrire à la
formation confidentielle d'une autre organisation en connaissant son
identifiant. Corrigée avec la même convention. Toutes les autres routes de
ce type (29 occurrences de `findUnique` sur un id d'URL, auditées une par
une) sont déjà correctement protégées.

**Ajouté aussi la toute première couverture E2E du passage d'un quiz**
(`tests/e2e/quiz-player.spec.ts`, navigateur réel contre l'application
buildée) — c'est précisément l'absence de ce test qui avait laissé passer
les deux bugs ci-dessus sans être jamais détectés.

**En poursuivant l'audit sur le dépôt de fichiers du parcours DATA**, j'ai
trouvé une quatrième faille, différente des précédentes : `text/html` est
un type de source accepté (export HTML d'une page officielle), mais
`GET /api/data-sources/[id]/file` le servait tel quel — un navigateur
l'interprète alors comme une page sous une URL de l'application. La CSP du
site bloque déjà l'exécution de script (pas d'`unsafe-inline`), mais pas
une redirection `<meta http-equiv="refresh">` vers une page de phishing.
Corrigé : seuls les types affichés délibérément dans le navigateur (image,
PDF) restent affichés en ligne, tout le reste (dont `text/html`) est
désormais forcé en téléchargement. Détail complet dans `docs/SECURITY.md`
§3bis. Les photos d'évidence (risk-measures) n'étaient pas concernées.

794 tests unitaires/intégration passent, 23 tests E2E passent,
`tsc`/`eslint` propres, build de production réussi. **Pas de migration
Prisma** : uniquement de la logique applicative, sur les 4 failles de
cette nuit.

**Fusionné vers `main` sur ton accord explicite ("déploie ce qui est
prêt") le 2026-12-24** — santé de production vérifiée (`GET /login` → 200)
après déploiement. Teste toi-même l'ouverture et la soumission d'un quiz
réel pour confirmer en conditions réelles.

## ✅ 3 failles RBAC corrigées et déployées (2026-12-24)

`POST`/`PATCH /api/regulation`, `POST /api/billing/portal`,
`PATCH /api/organizations/me` n'appelaient `requirePermission` pour aucun
rôle — n'importe quel membre authentifié, même VIEWER, pouvait modifier la
conformité réglementaire, ouvrir le portail client Stripe ou changer les
informations légales de son organisation. Corrigé (`SITE_MANAGER`/`ORG_ADMIN`
selon la route, déjà les valeurs déclarées dans `lib/rbac.ts` sauf
`regulation` recalibré depuis `SUPER_ADMIN`), tests dédiés
(`regulation-rbac.test.ts`, `billing-organizations-rbac.test.ts`), fusionné
vers `main` sur ton accord explicite. Détail complet : `docs/STATUS.md`.

## ✅ Dépôt de fichiers + lecture IA du parcours DATA (DEC-10) : clos et vérifié en production (2026-12-24)

Construit dans le périmètre exact validé explicitement (exception scopée à
PRE-F16/Phase 7, voir `docs/STATUS.md` §DEC-10) : dépôt de fichier
(PDF/Word/images/texte, 20 Mo max, blob privé) sur une `DataSource`, lecture
IA (Claude, Anthropic) d'un fichier ou lien produisant un extrait +
propositions **toujours en PENDING** (aucun accès IA aux actions de
validation, réservées à un `ORG_ADMIN` humain), garde-fou SSRF
(`lib/ssrf-guard.ts`), deux coupe-circuits indépendants
(`DATA_PARCOURS_ENABLED`, `DATA_AI_READING_ENABLED`).

Migration Neon exécutée et vérifiée (capture d'écran : 7 étapes réussies,
somme de contrôle correspondante), fusionné vers `main`, variable activée.
**Premier appel réel corrigé en cours de route** : l'API Anthropic refusait
le forçage `tool_choice: "tool"` pour ce modèle (erreur 400, invisible
depuis cette session isolée sans accès à `api.anthropic.com`) — remplacé
par `tool_choice: "auto"` avec consigne explicite dans le prompt système,
redéployé. **Tu as ensuite testé toi-même en production** : appel réussi,
extrait "Proposé par IA" créé avec contenu, propositions cohérentes avec le
document réel. Définitivement clos.

---

## Faille de cloisonnement des comptes sans organisation — corrigée et déployée seule

43 fichiers sous `app/` (35 routes API, 8 pages) filtraient par
`organizationId: orgId ?? undefined` ; Prisma ignorait ce filtre, et un compte sans
organisation (consultant, super administrateur) atteignait les ressources de n'importe
quelle entreprise. Corrigé, testé indépendamment, et déployé seul sur `main` avant la
§4 "Validation à trois états" (qui reste sur la branche de développement, en attente de
sa propre migration Neon) : aucune migration Prisma n'était nécessaire pour ce correctif.

- **Routes** : 400 « Aucune organisation » avant toute lecture. **Pages de détail** :
  introuvable (404), comme le faisait déjà `duerp/[id]`.
- **Deux exceptions voulues** : un compte sans organisation lit toujours les textes
  réglementaires globaux (jamais ceux d'une entreprise), et peut toujours exporter ses
  propres données (`/api/rgpd/export`, borné à son identifiant).
- **Changement à connaître** : un super administrateur sans organisation ne peut plus
  annoter un texte réglementaire via `PATCH /api/regulation/[id]`, y compris un texte
  global. Cet accès ne tenait qu'à la faille ; s'il est souhaité, il faut une règle explicite.
- **Faille adjacente repérée ici, corrigée le 2026-12-23** : `PATCH /api/regulation/[id]`
  n'avait aucun contrôle de rôle — voir le bloc ACTION REQUISE en tête de ce fichier
  (corrigée avec `POST /api/regulation`, `POST /api/billing/portal` et
  `PATCH /api/organizations/me`, même audit).
- **Tests** : 382 ajoutés (`tests/integration/orgless-session-isolation.test.ts`), sur
  les 43 fichiers. 225 d'entre eux échouent sur l'ancien code.

---

## ✅ §4 "Validation à trois états" des mesures : clos et vérifié en production (2026-12-26)

Chaque risque porte maintenant plusieurs mesures de prévention, chacune avec sa
propre revue (Fait / À faire / Non applicable, « À examiner » au départ). Détail,
choix d'interprétation et limites : `docs/AUDIT_PROMPT_CLAUDE_CODE_2026_12.md` §4.

Cette note disait auparavant « construite, pas déployée » — c'était obsolète :
en reprenant ce point avec Bertrand le 2026-12-26, la fusion vers `main` s'est
révélée déjà faite (une session antérieure l'avait déployée sans mettre à jour
cette note). Vérifié ce jour-là, dans cet ordre :

1. **Migration Neon** (`prisma/migrations/20261223095354_p1_risk_measure_review`) :
   confirmée déjà intégralement appliquée en production (table `risk_measures`,
   colonnes sur `action_plans`/`evidences`, 7 contraintes de clé étrangère, et des
   mesures déjà migrées depuis `existingMeasures`) — vérifié par requêtes de
   contrôle directement avec Bertrand dans l'éditeur SQL Neon.
2. **Test navigateur** : `tests/e2e/risk-measures.spec.ts` (trois états, champs
   obligatoires bloquants, traitement groupé avec aperçu, refus d'un risque
   critique, filtre par état) — passé en conditions réelles.
3. **Autorisation de fusion** : confirmée par Bertrand — sans effet puisque déjà
   fait, mais la fonctionnalité est confirmée vivante et fonctionnelle en
   production à cette date.

(La faille de cloisonnement préexistante, trouvée en construisant cette tranche, a été
corrigée et déployée séparément — voir plus bas dans ce fichier.)

---

## ✅ P0 extension "relance de fin de mandat" : clos et vérifié en production (2026-12-26)

(Cette note disait auparavant « construite, pas déployée » — comme pour §4
juste au-dessus, c'était obsolète : une session antérieure l'avait déjà
fusionnée vers `main` sans mettre à jour cette note. Vérifié le 2026-12-26 :
table `consultation_requests` déjà présente en production, et
`tests/e2e/consultation-requests.spec.ts` — bannière J-30, formulaire
client, confirmation côté cabinet — passe en conditions réelles.)

Après ton retour terrain sur P0 (captures d'écran : formulaire d'invitation
sans mot de passe affiché, e-mail d'activation réellement reçu) et ta
demande de 2 améliorations, tu as expliqué le vrai besoin derrière le rôle
"Client" que tu ne voyais pas : des clients que tu gères aujourd'hui en
papier, migrés vers le SaaS avec un accès borné à un an, qui doivent être
relancés en fin de mandat pour soit planifier un rendez-vous avec toi
(consultant QHSE/IPRP), soit choisir un abonnement. Tu as précisé : toujours
toi pour l'instant côté consultant, choix du mode de réunion (Visio /
Téléphone pour tes déplacements / Évaluation sur place), frais variables
selon le mode (non chiffrés dans l'outil), et minimum 2h d'intervention.

Construit, déployé et vérifié en production :

1. **Bannière cliente sur `/dashboard`** dès que le mandat actif
   (`ConsultantClientAccess.validUntil`) entre dans la fenêtre J-30, avec
   deux boutons : "Planifier un rendez-vous" et "Choisir un abonnement"
   (lien direct vers `/billing`, aucune nouvelle logique de facturation).
2. **Formulaire `/consultation-request`** : mode de réunion (Visio/
   Téléphone/Évaluation sur place), jusqu'à 3 créneaux proposés, durée en
   minutes avec **minimum strict de 120 (2h)** refusé côté serveur, contexte
   libre optionnel, et une mention fixe non chiffrée ("Les frais varient
   selon le mode d'intervention... seront confirmés par le consultant") —
   **aucun tarif inventé**, conformément à ta consigne.
3. **Tableau `/consultant/consultation-requests`** : chaque demande liste
   les créneaux proposés par le client ; confirmation avec une date retenue
   (jamais automatique) ou refus motivé. Notification par e-mail + en
   interne à tous les membres CONSULTANT/SUPER_ADMIN du cabinet (voir point
   d'interprétation ci-dessous).
4. **Nouveau modèle `ConsultationRequest`** (statuts PENDING/CONFIRMED/
   DECLINED/CANCELLED), isolation stricte par cabinet (`consultancyWorkspaceId`),
   journalisée (`AuditLog`).

**Point explicitement interprété** (pas tranché silencieusement) : tu as dit
"toujours moi pour l'instant" pour qui reçoit les demandes — comme le modèle
ne porte pas encore de "consultant assigné" par mandat, la notification part
vers **tous** les membres CONSULTANT/SUPER_ADMIN de ton cabinet (aujourd'hui
= toi seul). Si tu recrutes un autre IPRP dans la même organisation, il
recevrait aussi ces notifications — à revoir à ce moment-là si tu veux un
assignataire unique par mandat.

Vérifications déjà faites ici, sans ta présence : `npx tsc --noEmit`,
`npx eslint . --max-warnings=0` (0 avertissement), `npx vitest run`
(**294/294**, dont les nouveaux `tests/unit/consultation-requests.test.ts` et
`tests/integration/consultation-requests.test.ts`), `npm run build` (vert),
et la suite E2E Playwright complète — **17/17**, dont le nouveau
`tests/e2e/consultation-requests.spec.ts` (bannière, soumission client,
refus de confirmation sans date, confirmation avec date retenue, reflet côté
client) — rejouée avec succès sur une base PostgreSQL locale jetable,
jamais contre Neon.

**Trois choses à faire à ton retour, dans cet ordre :**
1. **Exécuter le script de migration Neon** préparé (et validé par rejeu
   complet de l'historique sur une base PostgreSQL jetable séparée, jamais
   contre Neon) — demande-moi son contenu exact si tu ne le retrouves pas,
   je ne l'envoie jamais tout seul. Il crée uniquement la table
   `consultation_requests` et deux types énumérés ; aucune table existante
   n'est modifiée ni supprimée.
2. **Tester toi-même le parcours dans un navigateur** une fois la migration
   appliquée : la bannière apparaît sur le tableau de bord d'un client dont
   le mandat approche de sa fin, soumettre une demande, puis te connecter
   côté consultant sur `/consultant/consultation-requests` pour confirmer
   avec une date.
3. **Me donner ton accord explicite avant toute fusion vers `main`** —
   comme toujours, je ne fusionne jamais tout seul.

---

## ✅ Tranche P0 "droits et non-régression" : clos et vérifié en production (2026-12-21)

Mandats bornés par dates + granularité module/site sur
`ConsultantClientAccess`, fin du mot de passe temporaire affiché à l'écran
(remplacé par un lien d'activation à usage unique), filtres du tableau
cabinet — détail complet dans `docs/AUDIT_PROMPT_CLAUDE_CODE_2026_12.md` §2.
Migration Neon exécutée par Bertrand (script `neon_migration_p0_consultant_rights.sql`,
vérifiée par lecture directe en lecture seule), mergé `81308e8..135f3ae` sur
autorisation explicite ("Oui, déploie"), puis **testé par Bertrand lui-même
en production** : formulaire d'invitation sans mot de passe affiché, e-mail
d'activation réellement reçu avec lien fonctionnel. Sujet de l'e-mail
corrigé de "PREUVIA DUERP" en "PREUVIA 360" sur sa demande
(commit `8b77580`).

---

## ✅ Module Chemical (PRE-F12) : clos et vérifié en production (2026-12-21)

Module **PRE-F12 Chemical — Risques chimiques et FDS** construit sur
demande explicite ("Module P2 et la suite. sans mon intervention car je
vais m'absenter" → choix "Chemical — Risques chimiques"), puis
entièrement vérifié de bout en bout :

1. Script `neon_migration_chemical.sql` exécuté par Bertrand dans Neon
   → SQL Editor, puis vérifié par lecture directe (lecture seule) de la
   base de production — les 4 tables et la ligne `_prisma_migrations`
   confirmées présentes (pas seulement l'historique de l'éditeur,
   leçon de l'incident du 2026-12-20 décrit plus bas).
2. Fusion de la branche de développement vers `main` (Preuvia-360)
   autorisée explicitement par Bertrand ("oui"), poussée
   (`bf51301..81308e8`), déploiement Vercel déclenché.
3. Vérification en navigateur réel sur `/chemical` par Bertrand :
   création d'un produit, dépôt FDS v1 puis v2 (v1 passée en
   "Remplacée"), évaluation d'exposition ajoutée, revue de substitution
   "Substitution planifiée" ajoutée (bouton "Marquer substitué" resté
   désactivé, confirmé), seconde revue concluant à "Substitué" ajoutée
   (bouton débloqué), clic réussi — produit passé au statut
   `SUBSTITUTED`.

Les quatre composants du module (inventaire, FDS versionnées,
évaluation d'exposition, verrou de substitution) sont confirmés
fonctionnels de bout en bout en production. **Chantier définitivement
clos.** Détail complet dans `docs/AUDIT_PREUVIA_360_GAP_MATRIX.md`
(§5septies).

---

Dernière session avant celle-ci : nuit du 18 au 19/12/2026 — travail **autonome**
pendant que Bertrand dormait ("fais tout ce que tu peux en transversale
sans ma présence pendant 8 heures"). Quatre chantiers réalisés dans la
même nuit : PRE-F03 Safety (entité `Investigation`), le registre des
traitements RGPD (CORE-16..21), `SafetyObservation` (remontées terrain,
dernier manque de PRE-F03), puis AIPD + consentement versionné (derniers
manques sur CORE-16..21). Les quatre scripts Neon ont été exécutés par
Bertrand, la branche de développement poussée vers `main` avec son
autorisation explicite ("Oui, déploie maintenant") le 2026-12-19
(fast-forward `c456235..bf51301` sur `SURESELL/Preuvia-360`), puis
**les quatre chantiers vérifiés en navigateur réel, en production, le
2026-12-20 — tous définitivement clos**. Détail dans
`docs/AUDIT_PREUVIA_360_GAP_MATRIX.md` (§5ter à §5sexies).

**Incident du 2026-12-20 (résolu)** : lors de la première vérification
navigateur, `/gdpr/register` était cassé en production ("Application
error: a server-side exception has occurred"). Diagnostic par lecture
directe (lecture seule, via la chaîne de connexion déjà partagée par
Bertrand, avec son accord explicite pour l'accès réseau nécessaire) de
la structure réelle de la base Neon : **le 4e script
(`neon_migration_aipd_consent.sql`) n'avait en réalité jamais été
appliqué**, malgré un historique Neon qui donnait l'impression du
contraire — colonne `processing_activities.requiresAipd` et les 3
tables `data_protection_impact_assessments`/`consent_versions`/
`consent_records` absentes. Toute lecture de la liste des traitements
RGPD par Prisma plantait donc (colonne attendue par le schéma mais
inexistante en base). Bertrand a réexécuté le script, réellement cette
fois (vérifié par relecture directe de la base), puis a refait et
terminé sa vérification navigateur avec succès. **Leçon retenue :
l'historique de l'éditeur SQL Neon peut laisser croire qu'un script a
été exécuté alors qu'il ne l'a pas été — toujours vérifier le résultat
réel (navigateur ou requête directe), pas seulement l'historique.**

Dépôt de référence : `SURESELL/Preuvia-360`, branche `main`, Vercel
`preuvia-360` → https://preuvia-360.vercel.app. Le dépôt `SURESELL/BMANGA`
reste synchronisé en miroir sur `claude/preuvia-duerp-saas-build-3h6emb`.

MFA (CORE-13), CAPA (PRE-F02), contrat de l'export (CDC V2.2), unités de
travail (DEC-09), PRE-F07 Audit, PRE-F17 `report_schedule`, PRE-F03
(`Investigation`/`SafetyObservation`), le registre RGPD, l'AIPD +
consentement versionné, et désormais **Chemical (PRE-F12)** sont tous
**confirmés fonctionnels en production** — plus aucune action en
attente sur ces sujets.

**Prochaine étape** : aucun chantier n'est autorisable sans une
nouvelle décision de Bertrand — pas de second module P2/P3 sans sa
demande explicite, international toujours bloqué par DEC-06 (non
tranché), Phase 7/IA toujours désactivée. En attendant son retour,
seules des tâches d'entretien sans risque (documentation, vérifications
locales) sont poursuivies, par souci d'économie de budget.

## PRE-F17 `report_schedule` : clos, y compris côté exploitation (2026-12-18)

Les deux actions qui restaient (script SQL Neon, variables Vercel) ont
été faites par Bertrand et vérifiées en conditions réelles :

- Script `neon_migration_report_schedule.sql` exécuté dans Neon (table
  `report_schedules` créée, aucune autre table touchée).
- `CRON_SECRET`, `RESEND_API_KEY` et `EMAIL_FROM` configurées sur Vercel
  (projet `preuvia-360` → Settings → Environment Variables), puis
  redéployé.
- Bertrand avait déjà acheté le domaine `preuvia360.com` directement via
  Vercel (DNS géré dans l'éditeur de domaine Vercel, pas dans les
  variables d'environnement du projet). Il l'a vérifié dans Resend
  (DKIM/SPF/DMARC) pour envoyer depuis `@preuvia360.com` plutôt que depuis
  le domaine de test `onboarding@resend.dev`.
- Destinataire configuré et envoi activé depuis `/analytics`.
- Tâche planifiée déclenchée manuellement en production pour valider
  l'envoi réel (pas un test local, pas une simulation) :
  `{"results":[{"organizationId":"cmxst0saa0001yxqshw0y6ih5","recipients":1,"sent":1,"simulated":0,"failed":0}]}`.
  Bertrand a confirmé avoir reçu l'e-mail "Rapport mensuel PREUVIA DUERP".

Aucune action en attente sur ce chantier.

## Ce chantier : PRE-F17 Analytics — envoi mensuel automatisé (`report_schedule`)

Dernier manque identifié sur le module Analytics (PRE-F09 Skills, CAPA,
MFA, contrat d'export et unités de travail déjà clos ; PRE-F07 Audit clos
juste avant celui-ci dans cette même session) : les métriques standard
(`MetricDefinition`/`MetricSnapshot`, déjà versionnées et protégées par
un masquage des petits effectifs) n'étaient jamais envoyées
automatiquement — seul un clic manuel sur "Figer un instantané du mois"
dans `/analytics` les calculait.

**Choix de conception assumés** :

- Un calendrier par organisation (MVP), pas plusieurs destinataires par
  catégorie de métrique — cohérent avec le niveau d'usage actuel.
- La tâche planifiée Vercel Cron tourne **quotidiennement**, pas
  seulement le 1er du mois : `runDueReportSchedules` est idempotente par
  période (elle ne renvoie jamais deux fois le même rapport une fois
  réussi), ce qui transforme cette fréquence quotidienne en filet de
  sécurité automatique — si l'envoi échoue un jour (panne Resend, etc.),
  il est retenté le lendemain sans intervention.
- Si au moins un destinataire échoue, la période n'est **pas** marquée
  envoyée : tous les destinataires sont retentés au prochain passage,
  plutôt que de risquer qu'un destinataire ne reçoive jamais son rapport.

## Fichiers créés/modifiés cette session (PRE-F17, après la clôture de PRE-F07)

- `prisma/schema.prisma` + migration `20261218223922_p1_analytics_report_schedule`
  — nouveau modèle `ReportSchedule` (purement additif, aucune colonne
  existante touchée).
- `lib/metrics.ts` — nouvelle fonction exportée `computeAndPersistSnapshots`
  qui factorise la logique déjà existante de calcul/verrouillage des
  instantanés (identique au comportement précédent, juste partagée).
- `app/api/analytics/snapshot/route.ts` — simplifiée pour appeler
  `computeAndPersistSnapshots` au lieu de dupliquer sa logique ; réponse
  HTTP inchangée.
- `lib/analytics-report.ts` (nouveau) — `buildReportEmailHtml` (jamais de
  valeur devinée pour un effectif masqué) et `runDueReportSchedules`
  (idempotence par période, décrite ci-dessus).
- `app/api/cron/analytics-reports/route.ts` (nouveau) — tâche planifiée,
  protégée par `CRON_SECRET`.
- `app/api/analytics/report-schedule/route.ts` (nouveau) — GET/PUT pour
  lire/modifier le calendrier de l'organisation (réservé aux comptes
  ORG_ADMIN, module `analytics`/action `update`).
- `app/(dashboard)/analytics/ReportScheduleForm.tsx` (nouveau) + intégration
  dans `app/(dashboard)/analytics/page.tsx` — ajout/retrait de
  destinataires, activation, affichage du dernier envoi.
- `vercel.json` (nouveau) — déclare la tâche planifiée quotidienne
  (`0 6 * * *`, 6h UTC).
- `.env.example` — ajout de `CRON_SECRET` (documentation).
- `tests/e2e/helpers.ts` — bug de nettoyage trouvé et corrigé (même
  classe que celui trouvé pour `Audit` à la passe précédente) :
  `cleanupOrgByName` ne supprimait ni `MetricSnapshot`/`MetricDefinition`
  ni `ReportSchedule` avant l'organisation.
- `tests/unit/analytics-report.test.ts` (nouveau, 5 tests) — composition
  de l'e-mail, effectifs masqués jamais remplacés par une valeur devinée.
- `tests/integration/analytics-report-schedule.test.ts` (nouveau, 5 tests)
  — calendrier inactif ignoré, aucun destinataire = rien envoyé,
  idempotence par période.
- `tests/e2e/report-schedule.spec.ts` (nouveau) — navigateur réel :
  configuration depuis `/analytics`, persistance après rechargement, la
  tâche planifiée refuse tout appel sans `CRON_SECRET` valide (401 sans
  en-tête, 401 avec un mauvais secret, 200 avec le bon), idempotence
  vérifiée sur un second appel.

## Tests réellement exécutés et résultats

- `npx tsc --noEmit` → 0 erreur.
- `npx eslint . --max-warnings=0` → 0 avertissement.
- `npx audit-ci --config ./audit-ci.jsonc` → passé (seule exception :
  zod, déjà documentée et différée, voir DEC-03).
- `npx vitest run` → **163/163 tests passants** (153 + 10 nouveaux).
- `npm run build` → build production vert.
- `npx playwright test` (navigateur Chromium réel) → **10/10 tests E2E
  passants**, y compris le nouveau scénario `report_schedule`.
- Migration testée par rejeu complet des 18 migrations sur une base
  Postgres jetable (`preuvia_replay_test`), puis le script SQL destiné à
  Neon appliqué tel quel sur cette même base : `prisma migrate status`
  confirme ensuite « up to date » — aucune surprise attendue côté
  Bertrand.
- Poussé sur `main` (BMANGA et Preuvia-360) ; Vercel redéploie
  automatiquement depuis Preuvia-360.

## Anomalies et blocages

Aucun blocage technique côté code. Blocage opérationnel attendu et décrit
en haut de ce fichier (script SQL + deux variables Vercel) — sans lui, le
code est fonctionnel mais invisible en production (aucune tâche
planifiée ne s'exécute, aucun e-mail n'est réellement délivré).

## Coûts engagés et prévisionnels

Aucune nouvelle dépendance de code ajoutée. **Coût potentiel nouveau** :
un compte Resend (email) est nécessaire pour un envoi réel — vérifier le
coût de son offre gratuite/payante selon le volume d'organisations avant
d'activer largement cette fonctionnalité pour plusieurs clients.

## Décisions en attente de Bertrand

| ID | Problème | Options | Recommandation | Coût | Risques | Retour arrière |
|---|---|---|---|---|---|---|
| ~~DEC-11~~ | ~~`CRON_SECRET`/`RESEND_API_KEY` pas encore configurées sur Vercel~~ | **Clos** : configuré, domaine `preuvia360.com` vérifié dans Resend, envoi réel confirmé par Bertrand (e-mail reçu) | — | — | — | — |
| ~~DEC-03~~ | ~~`zod` v3→v4 (vulnérabilité haute, migration cassante)~~ | **Clos** : migré en v4 (`package.json` : `"zod": "^4.6.7"`), déployé le 2026-12-24 | — | — | — | — |
| DEC-05 | Produit IONOS (preuvia-qhse.com, React/Vite) vs version Next.js | Abandon implicite de l'IONOS déjà acté en pratique | Confirmer explicitement | Coût hébergement IONOS à vérifier | Confusion commerciale si coexistence publique | Oui |
| DEC-06 | Décisions business du gap-matrix §5 (entité juridique, hébergement données, budget, SLA, archivage, support) | Voir `docs/AUDIT_PREUVIA_360_GAP_MATRIX.md` §5 | — | Variable | Bloque le travail international (INT-xx) | Variable |

## Prochain jalon

Cette section (PRE-F17, gap-matrix classique) est **dépassée par la nouvelle
mission "PREUVIA 360"** lancée depuis (`PREUVIA_360_PROMPT_CLAUDE_CODE.md` +
`DUERP_2026_v2.pdf`) — voir `docs/AUDIT_PROMPT_CLAUDE_CODE_2026_12.md` pour
l'audit complet et le plan de tranches (P0/P1/P1-suite). Le chantier gap-matrix
classique (PRE-F03 Safety, registre RGPD CORE-16..21) reste disponible mais
n'est plus la priorité tant que la mission PREUVIA 360 est en cours.

Section obsolète (chantier PRE-F17 classique, dépassé par PREUVIA 360) —
aucune action immédiate en attente de Bertrand : tous les chantiers PREUVIA
360 en tête de ce fichier sont marqués ✅ clos.
celui de la relance de fin de mandat reste aussi en attente.
