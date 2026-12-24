# SECURITY.md — PREUVIA DUERP

État réel au 2026-07-15. Ce document décrit ce qui est **implémenté et
testé**, ce qui est **partiel**, et les **risques connus** — pas un objectif
aspirationnel. Voir `docs/REPOSITORY_AUDIT.md` pour l'historique des failles
trouvées et corrigées.

## 1. Authentification

- Mots de passe hachés avec **Argon2id** (`lib/password.ts`, package `argon2`,
  memoryCost 19 MiB / timeCost 2 — minimum recommandé OWASP).
- `lib/auth.ts` (`authorize()`) vérifie réellement le mot de passe. **Historique** :
  la version héritée du dépôt (NORMIA) ne vérifiait jamais le mot de passe —
  faille critique corrigée en tout début de cette session, voir
  `docs/REPOSITORY_AUDIT.md` §4.
- **Rate limiting** : 10 tentatives / 15 min par identifiant (`lib/rate-limit.ts`).
- **Verrouillage de compte** : 5 échecs consécutifs → verrouillage 15 min
  (`User.failedLoginAttempts`, `User.lockedUntil`).
- **Mot de passe temporaire** (invitation consultant/admin) : généré
  serveur (`generateTemporaryPassword()`), haché immédiatement, renvoyé **une
  seule fois** dans la réponse API (jamais journalisé, jamais stocké en
  clair), expire après 48h (`User.passwordExpiresAt`), force un changement à
  la première connexion (`User.mustChangePassword`) via le gate
  `/change-password` dans `middleware.ts`.
- **Mot de passe oublié** : jeton opaque, seul son hash SHA-256 est stocké
  (`PasswordResetToken.tokenHash`), expire après 1h, usage unique
  (`usedAt`), réponse HTTP identique que le compte existe ou non (pas
  d'énumération d'e-mails).
- Réponses constantes en cas d'échec (compte inexistant, inactif, sans mot de
  passe, ou mauvais mot de passe → même comportement, pas de fuite d'information).

**Limite connue** : `lib/rate-limit.ts` est un limiteur **en mémoire, par
instance**. Il ne partage pas d'état entre plusieurs instances serveur. À
remplacer par un store partagé (Redis) avant tout déploiement multi-instance.

**Révocation de session (trouvée et corrigée le 2026-12-24)** : la session
utilise la stratégie **JWT** (`session.strategy: "jwt"`,
`lib/auth.config.ts`) — un jeton, une fois émis, est auto-suffisant et
vérifié uniquement par signature cryptographique ; NextAuth ne consulte
jamais la table `Session` sous cette stratégie. Le callback `jwt` d'origine
ne lisait les champs `role`/`organizationId`/`mustChangePassword`/
`mfaEnabled` que `if (user)`, c'est-à-dire **uniquement à la connexion** :
désactiver un compte (`deleteOrganizationUser`, `lib/users.ts`), changer son
rôle, ou désactiver son MFA ne changeait donc rien pour une session déjà
ouverte tant que le jeton n'expirait pas naturellement (par défaut ~30
jours, aucun `maxAge` explicite trouvé dans `lib/auth.config.ts` ni
`lib/auth.ts`). L'appel `tx.session.deleteMany(...)` dans
`deleteOrganizationUser` ne révoquait donc rien par lui-même — code mort
pour cet usage sous stratégie JWT.

**Correctif** : `lib/auth.ts` (instance Node, utilisée par tous les Server
Components et toutes les routes API — jamais par le middleware Edge, qui
reste volontairement sur la version simple d'`authConfig`, Prisma étant
incompatible avec l'Edge Runtime) revérifie maintenant périodiquement
`isActive`/`deletedAt`/`role`/`organizationId`/`mustChangePassword`/
`mfaEnabled` contre la base (`SESSION_REVALIDATE_INTERVAL_MS`, 5 min par
défaut, 0 en test E2E pour un comportement déterministe). Un compte
désactivé/supprimé fait échouer cette revérification : la session
(`session.user`) devient alors `undefined`, ce que les ~200 points de
contrôle `if (!session?.user) ...` de l'application traitent déjà comme
« non authentifié ». Le layout du tableau de bord
(`app/(dashboard)/layout.tsx`) qui détecte ce cas redirige vers
`/api/auth/revoked-logout` plutôt que directement vers `/login` : un Server
Component ne peut pas effacer de cookie, et sans réellement vider le
cookie de jeton, le middleware (qui ne revérifie jamais la base) continuerait
de croire la session valide et renverrait aussitôt `/login` vers
`/dashboard` — boucle de redirection infinie, constatée et corrigée pendant
le développement de ce correctif. Testé en conditions réelles
(`tests/e2e/auth.spec.ts`, « un compte désactivé perd l'accès à sa session
déjà ouverte ») : connexion réelle, désactivation directe en base, puis
vérification que la page protégée suivante redirige bien vers `/login`.

**Limite résiduelle assumée** : le middleware Edge Runtime (redirections
MFA/changement de mot de passe obligatoires) continue de lire les
revendications du jeton telles quelles, sans revérification — mais il ne
constitue qu'une commodité de redirection UX ici, jamais la frontière de
sécurité réelle : chaque Server Component protégé et chaque route API
revérifient indépendamment via `lib/auth.ts`. Un compte revoqué peut donc
entrevoir brièvement la coquille du tableau de bord avant d'être
redirigé — sans qu'aucune donnée protégée ne soit jamais effectivement
rendue, le layout faisant lui-même ce contrôle avant le rendu.

## 2. Autorisation (RBAC)

- `lib/rbac.ts` définit la hiérarchie de rôles et la matrice
  `module × action → rôle minimum`.
- `requirePermission(role, module, action)` est branché sur **toutes** les
  routes de mutation (POST/PATCH/DELETE) : risks, duerp, action-plans,
  incidents, sites, users, documents, audits, qualiopi, haccp, environment,
  tmd, esg, non-conformities, epi, training (cours/modules/sessions/inscriptions),
  regulation, billing, organizations (ces 3 derniers modules ont eu un
  contrôle de rôle manquant corrigé le 2026-12-24, voir §3).
- Les actions de validation/verrouillage (ex. faire passer un DUERP ou un
  document au statut validé/approuvé) exigent une permission `validate`
  distincte, plus élevée que `update`.

**Limite connue** : les routes de **lecture** (GET/liste) filtrent uniquement
par `organizationId`, pas par rôle ni par portée fine (site/unité de
travail). Un `EMPLOYEE` peut donc lire toutes les ressources de son
organisation, ce qui est conforme au rôle `VIEWER` minimum requis en lecture
dans la matrice, mais la portée par site/établissement n'est pas encore
implémentée (`AccessScope` du spec, Phase 2+).

## 3. Isolation multi-tenant (IDOR)

Pattern uniforme : `db.model.findFirst({ where: { id, organizationId: orgId } })`
où `orgId` vient **toujours** de la session serveur. Testé dans
`tests/integration/tenant-isolation.test.ts` et
`tests/integration/consultant-access.test.ts`.

**Faille trouvée et corrigée durant cette session** :
`PATCH /api/training/[id]/sessions/[sessionId]/enrollments` ne vérifiait
aucune appartenance organisationnelle avant de modifier le statut d'une
inscription — un utilisateur authentifié dans n'importe quelle organisation
pouvait modifier une inscription d'une autre organisation en devinant les
identifiants. Corrigé par jointure sur `session.organizationId`. Régression
couverte par `tests/integration/training-enrollment-isolation.test.ts`.

Cette classe de bug (route de mutation imbriquée qui oublie le filtre
`organizationId`) est le risque résiduel le plus probable dans les routes
non auditées ligne à ligne. Toute nouvelle route de mutation doit être
accompagnée d'un test IDOR suivant le même modèle.

**Seconde faille trouvée et corrigée** (assignation de masse) :
`PATCH /api/epi/[id]` et `PATCH /api/haccp/[id]` vérifiaient bien
l'appartenance de la ressource via `findFirst({ where: { id, organizationId } })`
avant modification, mais passaient ensuite `data: { ...body }` tel quel à
`update()` — sans filtrer les clés du corps de la requête. Un appelant
disposant de la permission `update` sur sa propre ressource pouvait donc
inclure `organizationId` (ou `planId` pour un CCP HACCP, la clé étrangère
équivalente vers le tenant) dans le PATCH pour réassigner la ressource à une
**autre** organisation — le contrôle d'appartenance ne portait que sur l'état
avant modification, pas sur les champs soumis. Corrigé par
`lib/api-utils.ts#omitProtectedFields()`, qui retire systématiquement
`id`/`organizationId`/`createdAt`/`updatedAt` (et toute clé étrangère de
tenant passée explicitement) avant l'`update()`. Testé dans
`tests/unit/api-utils.test.ts`. Aucune autre route du dépôt ne suit ce
pattern `data: { ...body }` (vérifié par recherche exhaustive) ; les autres
routes PATCH construisent leur objet `data` champ par champ.

**Troisième faille trouvée et corrigée (2026-12-24, contrôle de rôle manquant)** :
`POST`/`PATCH /api/regulation`, `POST /api/billing/portal` et
`PATCH /api/organizations/me` n'appelaient `requirePermission` pour aucun
rôle — n'importe quel membre authentifié de l'organisation, même `VIEWER`,
pouvait modifier l'annotation de conformité réglementaire, ouvrir le
portail client Stripe (moyen de paiement, factures, résiliation), ou
changer les informations légales de l'organisation. Le cloisonnement par
`organizationId` était correct partout (aucune fuite entre organisations) ;
seul le contrôle de **rôle** manquait. Trouvé par recherche exhaustive de
toute route de mutation sans `requirePermission`. Corrigé (`SITE_MANAGER`/
`ORG_ADMIN` selon la route). Régression couverte par
`tests/integration/regulation-rbac.test.ts` et
`tests/integration/billing-organizations-rbac.test.ts`.

**Quatrième faille trouvée et corrigée (2026-12-24, IDOR sur identifiant
d'URL sans vérification d'organisation)** : `GET /api/quiz/[id]`,
`POST /api/quiz/[id]/attempt` et `POST /api/training/[id]/enroll` ne
filtraient par aucune organisation — le quiz n'a pas d'`organizationId`
direct (porté par module → formation). N'importe quel compte authentifié,
de n'importe quelle organisation, pouvait lire ou soumettre le quiz d'une
autre organisation, ou s'inscrire à sa formation confidentielle, en
connaissant l'identifiant. Trouvé par un script balayant systématiquement
chaque `findUnique`/`findFirst` sur un `id` d'URL dans `app/api` (29
occurrences, une par une) — les 26 autres étaient déjà correctement
protégées. Corrigé en vérifiant l'organisation propriétaire (avec
l'exception du catalogue public `isPublic`), même convention que
`GET /api/training/[id]`. Un second script a balayé les 51 `findMany` sur
un modèle à `organizationId` : aucune autre faille. Régression couverte par
`tests/integration/quiz-cross-org-isolation.test.ts` et
`tests/integration/training-enroll-cross-org.test.ts`. En écrivant ces
tests contre une vraie base, un bug Prisma indépendant (non lié à la
sécurité, voir `docs/STATUS.md` §Audit de sécurité nocturne) a aussi été
découvert et corrigé sur les deux routes quiz.

## 3bis. Dépôt de fichiers (upload)

Validation côté serveur systématique avant dépôt sur Vercel Blob
(`lib/blob-storage.ts`) : allowlist explicite de types MIME (jamais
« tout fichier »), taille maximale (8 Mo photos, 20 Mo documents),
stockage en accès `private` (pas d'URL publique devinable), lecture
uniquement via une route authentifiée et cloisonnée par organisation.

**Faille trouvée et corrigée (2026-12-24)** : `ALLOWED_DOCUMENT_TYPES`
(parcours DATA, `GET /api/data-sources/[id]/file`) inclut `text/html` comme
type de source légitime, mais la route le servait avec
`Content-Type: text/html` — le navigateur l'interprète alors comme une
page sous une URL de l'application. La CSP (`script-src` à nonce
`strict-dynamic`, voir §suivant) bloque déjà l'exécution de script, mais
pas une redirection `<meta http-equiv="refresh">` vers une page de
phishing, un vecteur que la CSP ne couvre pas. Corrigé par
`shouldServeInline()` : seuls les types affichés délibérément dans le
navigateur (image/*, PDF) restent inline ; le reste (dont `text/html`) est
désormais servi avec `Content-Disposition: attachment`. Les photos
d'évidence (risk-measures) n'étaient pas concernées (upload limité à
jpeg/png/webp par `validateImageUpload()`). Testé dans
`tests/unit/blob-storage.test.ts`.

## 3ter. Lecture IA des sources (DEC-10) — coût

`POST /api/data-sources/[id]/ai-read` déclenche un vrai appel payant à
l'API Anthropic (et, pour un lien, une requête HTTP sortante réelle via
`safeFetchUrl`). Bertrand finance personnellement ces appels.

**Faille trouvée et corrigée (2026-12-24)** : `isAiReadThrottled()` ne
bornait que la relecture rapprochée d'**une même** source — rien
n'empêchait un compte `SITE_MANAGER`+ (ou un compte compromis) de créer un
grand nombre de sources puis de déclencher une lecture IA sur chacune, une
seule fois chacune, sans aucune limite agrégée. Vecteur de déni de service
financier réel. Corrigé par un plafond supplémentaire par organisation
(`checkRateLimit`, `lib/rate-limit.ts`) : 60 lectures / heure. Choisi
généreux plutôt que strict, car Bertrand migre des clients existants par
lots (des dizaines de documents par client) — le plafond est par
organisation, donc une migration légitime d'un client n'est jamais
affectée par un abus éventuel sur un autre. Même limite connue que le
reste de `lib/rate-limit.ts` : en mémoire, par instance (voir §1).

## 3quater. Injection HTML dans les e-mails transactionnels

**Faille trouvée et corrigée (2026-12-24)** : `lib/activation.ts`
(`sendActivationEmail`, champs `recipientName`/`orgOrCabinetName`) et
`lib/consultation-requests.ts` (`sendConsultationRequestedEmail`, champ
`organizationName`) interpolaient un nom fourni par un acteur de
l'application directement dans le corps HTML de l'e-mail envoyé, sans
échappement — un nom contenant `<a href="...">`/`<script>` apparaîtrait
tel quel chez le destinataire. Sévérité limitée en pratique : les clients
mail bloquent déjà l'exécution de script, et les acteurs concernés
(un `ORG_ADMIN` qui invite un collègue, un admin qui nomme sa propre
organisation) sont déjà des rôles de confiance — mais un lien ou une mise
en forme trompeurs restent possibles, et le coût de la corriger est nul.
Corrigé par `escapeHtml()` (`lib/api-utils.ts`), appliqué aux trois
champs. `lib/email.ts` lui-même n'a pas cette faille : Resend reçoit le
sujet et le corps via un appel JSON (`JSON.stringify`), qui échappe déjà
correctement toute valeur contre l'injection d'en-têtes SMTP. Testé dans
`tests/unit/api-utils.test.ts`.

## 3quinquies. Dépendances — migration zod v3→v4 (déni de service)

**Faille trouvée (2026-12-24, `npm audit`), corrigée le même jour sur
demande explicite de Bertrand** : `zod` 3.25.76 (dépendance directe,
validation du corps de presque toutes les routes API) était en faille
haute (CVSS 7.5, CWE-770, GHSA-mrhx-c7xc-m3w5 — épuisement mémoire en
validant des collections contraintes de grande taille). Aucune version
3.x stable ne la corrige ; seule la ligne 4.x la corrige (à partir de
4.6.6), un changement de version majeure.

**Migration effectuée** : `npm install zod@4.6.7`. **Zéro ligne de code
applicatif modifiée** — seuls `package.json`/`package-lock.json` ont
changé. Possible car ce dépôt n'utilise aucune des API les plus
disruptives entre v3 et v4 (vérifié par recherche exhaustive avant
migration) : aucune personnalisation de message zod
(`message`/`errorMap`/`required_error`/`invalid_type_error` — tous les
messages d'erreur renvoyés au client sont des chaînes françaises
écrites à la main dans les routes, jamais dérivées de zod), et l'unique
usage de `z.record()` (`app/api/quiz/[id]/attempt/route.ts`) utilisait
déjà la forme à deux arguments, la seule acceptée par v4.

**Vérification complète avant et après** : 0 erreur `tsc --noEmit`, 0
erreur `eslint`, 801/801 tests unitaires/intégration, 24/24 tests E2E
(navigateur réel, formulaires réels contre des routes validées par zod),
build de production propre, `npm audit --omit=dev` : 0 vulnérabilité
(contre 1 haute avant). `.flatten()` revérifié manuellement : forme
`{ formErrors, fieldErrors }` inchangée (seul le texte anglais par
défaut d'un message générique a changé, jamais affiché aux utilisateurs
puisque ce dépôt écrit toujours ses propres messages).

## 3sexies. Garde-fou SSRF — fenêtre de DNS rebinding (parcours DATA)

**Faille trouvée en construisant le garde-fou SSRF initial, corrigée le
2026-12-24 sur demande explicite de Bertrand** ("corrige la faille SSRF
restante") : `checkUrlSafety()` validait le nom d'hôte et l'IP résolue,
mais la requête réelle qui suivait (`fetch(url)`) laissait le moteur
HTTP refaire sa propre résolution DNS quelques instants plus tard — un
attaquant contrôlant un DNS à TTL quasi nul pouvait répondre une IP
publique au moment du contrôle puis une IP interne
(`169.254.169.254`, etc.) au moment de la connexion réelle.

**Corrigé** en épinglant la connexion réelle sur l'IP déjà validée,
jamais sur le nom d'hôte : `checkUrlSafety()` retourne maintenant cette
IP (`resolvedIp`), et `safeFetchUrl()` se connecte directement dessus
via `node:http`/`node:https` (plus de `fetch()` global, qui ne permet
pas de choisir l'adresse de connexion indépendamment du nom résolu).
L'en-tête `Host` et, en HTTPS, le `servername` (SNI) restent fixés sur
le vrai nom d'hôte d'origine — le certificat présenté est donc toujours
vérifié contre le vrai nom, jamais contre l'IP littérale ; la technique
est la même que `curl --resolve`. Chaque redirection revalide la
sécurité et répète l'épinglage sur sa propre IP (comportement déjà
existant, inchangé).

**Bug secondaire trouvé et corrigé au passage** : une IP IPv6 littérale
dans l'URL (`http://[::1]/`, crochets inclus dans `URL.hostname`) ne
passait jamais par la validation de littéral — elle tombait dans la
branche de résolution DNS, qui échouait sur ce texte invalide et
renvoyait `safe: false` par accident (pour la mauvaise raison), pas
parce que l'adresse privée était reconnue. `tests/unit/ssrf-guard.test.ts`
le confirmait sans s'en rendre compte (le mock `dns.lookup` n'était
jamais configuré pour ce cas, l'erreur venait de là). Corrigé en
retirant les crochets avant `isIP()`/la résolution DNS ; nouveau test
qui vérifie explicitement que `dns.lookup` n'est **pas** appelé pour un
littéral IPv6.

**Vérifié** : `tsc --noEmit`/`eslint` propres, 807/807 tests (dont 6
nouveaux, avec mock de `node:http`/`node:https` prouvant que la
connexion réelle cible l'IP épinglée et pas le nom d'hôte, que
`Host`/`servername` restent sur le vrai nom, qu'une redirection vers un
réseau interne est refusée, et que le plafond de taille coupe bien la
connexion), 24/24 E2E, build propre. **Testé aussi en conditions
réelles** (DNS + TLS + redirection HTTP→HTTPS véritables, contre
`preuvia-360.vercel.app` — seul hôte externe accessible depuis cet
environnement de développement) : résolution DNS réelle vers une IP
publique, connexion épinglée réussie avec un vrai certificat TLS
vérifié par SNI, redirection suivie correctement — ce que la session
précédente n'avait pas pu vérifier en conditions réelles et avait
noté comme blocage explicite.

## 4. Secrets

- Aucun secret commité. `.env.example` et `.env.test.example` ne contiennent
  que des placeholders ou, pour les Payment Links Stripe, les URLs
  **publiques** et officielles (pas des secrets).
- `.gitignore` exclut `.env`, `.env.local`, `.env.test.local`,
  `.env.development.local`, `.env.production.local`.
- Clé INSEE (`INSEE_API_KEY`) et clés Stripe (`STRIPE_SECRET_KEY`,
  `STRIPE_WEBHOOK_SECRET`) ne sont lues que côté serveur
  (`lib/insee/client.ts`, `lib/stripe.ts`) — jamais exposées via
  `NEXT_PUBLIC_*` ni envoyées au client.
- Aucune clé de production n'a été utilisée ou configurée dans cette session.

## 5. Paiements

- Aucune donnée de carte n'est stockée par l'application (délégué
  entièrement à Stripe Checkout via les Payment Links officiels).
- Webhook Stripe : signature vérifiée sur le corps brut
  (`stripe.webhooks.constructEvent`), idempotence par `WebhookEvent.eventId`
  (chaque `event.id` Stripe n'est traité qu'une fois).
- Activation d'abonnement **uniquement** via webhook signé, jamais sur la
  base du retour navigateur (`checkout.session.completed` côté serveur).
- Rapprochement par `client_reference_id` (identifiant PREUVIA de
  l'organisation), jamais par e-mail seul.
- Rapprochement du **plan** payé : les Payment Links officiels ne portent
  aucune métadonnée de plan exploitable dans l'événement Stripe. Le webhook
  résout le plan à partir du Price ID de la ligne achetée
  (`stripe.checkout.sessions.listLineItems` sur `checkout.session.completed`,
  `subscription.items.data[0].price.id` sur `customer.subscription.updated`)
  via `resolvePlanFromPriceId()` (`lib/billing/plans.ts`, variables
  `STRIPE_PRICE_ID_*`). **Bug corrigé dans cette session** : ce rapprochement
  n'existait pas — `Subscription.plan` restait à `DIAGNOSTIC` (limites du
  plan gratuit) même après un paiement réel sur une offre payante, malgré le
  paiement effectivement accepté et le statut passé à `ACTIVE`. Si le Price
  ID est inconnu ou la variable d'environnement correspondante absente, le
  plan n'est **pas** deviné : l'accès est activé (le paiement a eu lieu) mais
  l'événement est journalisé (`console.error` + `AuditLog`) pour
  rapprochement manuel plutôt que d'attribuer des droits au hasard.
- **Virement bancaire** (`POST /api/billing/bank-transfer`, permission
  `billing:create`, ORG_ADMIN) : émet une facture Stripe
  (`collection_method: "send_invoice"`) au lieu d'un Payment Link carte. Le
  plan demandé est posé sur `Subscription.pendingPlan` — **jamais** sur
  `plan` tant que la facture n'est pas payée, pour ne pas accorder les
  entitlements d'un plan non réglé (couvert par
  `tests/integration/bank-transfer-billing.test.ts`). Le webhook
  `invoice.paid` promeut `pendingPlan` → `plan` et passe le statut à
  `ACTIVE` uniquement à réception confirmée du paiement. La ligne `Invoice`
  pré-créée en `PENDING` à l'émission de la facture est mise à jour (upsert
  par `stripeInvoiceId`, désormais `@unique`) plutôt que dupliquée. Comme le
  reste de l'intégration Stripe de ce dépôt, **jamais exercé contre une
  vraie facture Stripe** (aucune clé fournie) — logique vérifiée par
  tests d'intégration reproduisant les requêtes exactes du webhook, pas par
  un paiement réel. Le rapprochement manuel des sous/trop-perçus mentionné
  dans `PLANS.md` (Phase 6) n'est pas implémenté — hors périmètre de cette
  session.

## 6. Intégration INSEE

- Clé serveur uniquement, jamais exposée au frontend.
- Confirmation humaine explicite exigée avant tout enregistrement
  (`POST /api/company/import` requiert `confirmed: true` dans le corps de la
  requête).
- Traçabilité : `Organization.siretSource`, `siretFetchedAt`,
  `siretConfirmedBy`, `siretConfirmedAt`.

## 7. RGPD

- `POST /api/rgpd/export` et `DELETE /api/rgpd/delete` existent
  (export/anonymisation des données personnelles d'un utilisateur).
- Pas d'audit RGPD/DPO formel effectué — hors périmètre technique de cette
  session (voir `DELIVERY_CHECKLIST.md` « Validation avant production »).

## 8. Ce qui reste à faire avant production

Voir aussi `docs/STATUS.md`.

1. Généraliser le rate limiting vers un store partagé (Redis) pour un
   déploiement multi-instance.
2. Auditer et tester chaque nouvelle route de mutation pour IDOR
   systématiquement (pattern établi, à industrialiser en CI).
3. Configurer les clés réelles (Stripe test d'abord, puis production
   seulement après validation explicite), et tester le webhook contre un
   vrai événement Stripe signé.
4. Configurer l'API Sirene avec une vraie clé et valider le comportement
   réel (jamais appelée en conditions réelles dans cette session).
5. ~~Mettre en place CSP/HSTS.~~ **Fait** : `middleware.ts`/`lib/security-headers.ts`
   posent sur chaque réponse `Content-Security-Policy` (nonce par requête,
   `script-src 'nonce-...' 'strict-dynamic'` — pas de `unsafe-inline`/`unsafe-eval`
   pour les scripts), `Strict-Transport-Security` (2 ans, sous-domaines,
   preload), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`,
   `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`
   (caméra/micro/géoloc désactivés). Le nonce est propagé via `app/layout.tsx`
   (`headers()`) pour que Next.js l'applique automatiquement à ses scripts
   inline d'hydratation/streaming. Vérifié : build de production + navigation
   Chromium headless sur `/`, `/login`, `/register` sans violation CSP ni
   erreur d'hydratation (`tests/unit/security-headers.test.ts` couvre la
   génération des en-têtes). `npm audit` : la vulnérabilité critique Next.js
   (DoS via Server Actions + exposition du serveur de dev) a été corrigée
   dans une session précédente en passant `next` de 15.0.4 à 15.5.20 (même
   version majeure). ~~Vulnérabilité critique sur `vitest`~~ **Corrigée** :
   `vitest` 2.1.8 → 4.1.10 (montée de version majeure, dépendance de test
   uniquement, jamais expédiée en production). Vérifiée méthodiquement plutôt
   que faite à l'aveugle : les 80 tests existants repassent tous sans
   modification après la montée de version, `vitest.config.mts` migré vers
   `resolve.tsconfigPaths` natif de Vite 6+ (dépréciant le plugin
   `vite-tsconfig-paths`, désormais retiré des dépendances), build/lint/
   `tsc --noEmit` re-vérifiés. Reste 3 vulnérabilités **modérées** :
   `postcss` (XSS via sortie CSS non échappée), vendorisée à l'intérieur de
   `next@15.5.20` lui-même — hors de notre contrôle direct tant que Next.js
   ne met pas à jour sa dépendance interne ; le correctif suggéré par
   `npm audit fix --force` est une **rétrogradation** de Next.js vers la
   version 9 (cassante), donc délibérément non appliqué.
6. Sauvegarde/restauration de la base : non testées dans cette session
   (voir `docs/RUNBOOKS.md` pour la procédure documentée mais non exercée
   en conditions réelles).
7. ~~Garde-fou SSRF (`lib/ssrf-guard.ts`) : protection partielle contre le
   DNS rebinding.~~ **Fait** (2026-12-24, sur demande explicite de
   Bertrand — voir §3sexies).
8. ~~`npm audit` signale `zod` en faille haute.~~ **Fait** (2026-12-24,
   sur demande explicite de Bertrand) : voir §3quinquies.
