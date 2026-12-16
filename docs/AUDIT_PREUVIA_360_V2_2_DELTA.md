# Audit delta — CDC PREUVIA 360 V2.2 vs V1 (lecture seule)

Document complémentaire à `docs/AUDIT_PREUVIA_360_GAP_MATRIX.md` (qui reste la référence pour l'état du code). Ici : uniquement ce qui change entre la V1 déjà auditée (`CDC_PREUVIA_360.md` + `SHARED_DIGITAL_CORE.md`) et la nouvelle V2.2 fournie par Bertrand (`CDC_PREUVIA_360_V2_2.docx`, 16 décembre 2026, 2,2 Mo texte extrait).

Méthode : conversion du .docx en texte via `pandoc`, lecture intégrale (2148 lignes), comparaison section par section. Aucune modification de code, aucun commit.

## Résumé exécutif

La V2.2 n'est pas une réécriture mais une **version condensée et plus opérationnelle** de la même cible produit (toujours 19 modules PRE-F01–F19, même socle CORE). Elle remplace la prose narrative de la V1 par des fiches courtes et actionnables : Lot (P0–P3), acteurs, parcours, règles à préserver, un contrat d'API candidat par module (entités/endpoints/événements/états), et des cas de recette nommés. Elle ajoute aussi des sections opérationnelles concrètes absentes de la V1 : un guide de diagnostic de Preview Vercel en échec, un parcours de publication GitHub→Vercel par paliers, un modèle économique mensuel, et les 130 « expertises CHBIE » sous forme de tableau (ID/nom/module/contrôle), pas de référentiel méthodologique détaillé.

Point le plus important pour la suite : **le document lui-même confirme, dans son propre texte, que plusieurs des éléments que Bertrand a cités (matrices V2.1, socle V2, grille CHBIE V1.1 détaillée, Registre.csv, assets de marque, état-projet v0.1) sont censés exister dans des dossiers `references/v21`, `references/base`, `marque/` — mais aucun de ces dossiers n'a été transmis.** Seul le .docx a été fourni. Ce n'est donc pas un manque de ma part : le document audité annonce lui-même des pièces jointes qui ne sont pas arrivées jusqu'ici.

Aucune contradiction de fond trouvée entre V1 et V2.2 sur les règles déjà respectées par le code (pas de certification affichée, pas de décision d'habilitation par IA, abstention sans source pour PRE-F16, SHA-256 + append-only pour les preuves). La V2.2 confirme et durcit plutôt qu'elle ne change.

## Nouveautés V2.2 vs V1

| ID | Nouveauté | Impact sur le périmètre déjà audité |
|---|---|---|
| N1 | Attribution explicite d'un Lot P0/P1/P2/P3 à chacun des 19 modules | Confirme l'ordre déjà retenu dans notre audit : P1 = F01 Risk, F03 Safety, F06 Compliance, F07 Audit, F11 Evidence, F17 Analytics. Pas de contradiction — notre consolidation récente (F11, F07) correspond à du P1. F17 Analytics (P1) reste la prochaine brique logique, comme déjà noté. |
| N2 | Contrat API candidat par module (entités, endpoints `/api/v1/...`, événements, machine à états) | Première fois que ces contrats sont donnés sous forme exploitable. Aucun n'est implémenté sous ce chemin `/api/v1` dans le code actuel (nos routes sont sous `/api/...` sans préfixe de version) — à traiter comme une proposition, pas une exigence déjà actée ("contrat **candidat**"). |
| N3 | Cas de recette nommés par module (`PRE-Fxx-T01`, `PRE-Fxx-X22`) | Donne une base concrète pour écrire de vrais tests d'acceptation métier, actuellement absents sous cette forme (nos tests existants sont des tests d'intégration techniques, pas des scénarios de recette numérotés). |
| N4 | Section "Diagnostiquer une Preview en échec" (symptômes/contrôles/preuves pour 10 pannes Vercel types) | Directement utile à l'incident Vercel traité cette session. Rien de contradictoire avec le diagnostic déjà posé (branche par défaut GitHub désynchronisée) ; une des causes qu'elle liste ("Deux publications : Git natif et workflow CLI concurrents, conserver un seul déclencheur approuvé") est conceptuellement la même famille de problème. |
| N5 | Section "De la branche au service disponible" : 5 paliers de contrôle (GitHub → Preview → Candidat → Autorisation → Ouverture progressive 1%/10%/50%/100%) | Aucun déploiement public n'a eu lieu — cohérent avec "aucun déploiement public sans autorisation". Fixe une méthode d'ouverture progressive à proposer pour le vrai lancement, pas encore mise en place (actuellement tout-ou-rien). |
| N6 | "Économie et pilotage du lancement" : modèle de coûts mensuels, CAC/rétention, et surtout — **"Vercel Hobby est réservé aux usages personnels ou non commerciaux. Avant un lancement commercial, documenter le plan admis"** | **Point d'attention direct** : si le projet Vercel actuel est sur le plan gratuit Hobby, il n'est pas éligible à un usage commercial selon les conditions Vercel elles-mêmes citées dans le document. À vérifier par Bertrand dans son dashboard Vercel (Settings → General → plan). Je ne peux pas le lire moi-même, je n'ai pas accès au dashboard. |
| N7 | 130 expertises CHBIE listées comme tableau (EX-001 à EX-130 : nom, module associé, code de contrôle CHBIE-Cxx) + deux micro-révisions UX par groupe de 10 | Ce n'est **pas** un référentiel méthodologique CHBIE complet — juste une nomenclature de compétences à mobiliser au cas par cas ("Pour chaque changement, sélectionner les lignes EX pertinentes, justifier les exclusions"). Le "CHBIE MASTER SPEC V1.1" cité par Bertrand comme fichier séparé n'existe pas en tant que tel dans ce qui a été transmis — son contenu attendu (au moins pour la liste des 130 expertises) est très probablement ce tableau, intégré ici. |
| N8 | Seuils de capacité chiffrés à valider (2M comptes, pic 2000 req/s, p95 <400ms lecture / <800ms écriture, RPO 15min/RTO 2h) | Chiffres cohérents avec l'ambition "millions d'utilisateurs" mentionnée par Bertrand — mais explicitement qualifiés "candidats, sans résultat mesuré" et "aucun choix n'est entériné". Aucun test de charge n'a été exécuté sur le code actuel ; à ne pas confondre avec une capacité démontrée. |
| N9 | "Plan de recette et décisions" : 385 contrôles au total (326 scénarios V2.1 incluant 193 lignes V2, + 30 contrôles CHBIE V1.1 + 19 cas X22 + 10 contrôles VER) | Ces 385 contrôles ne sont **pas** inclus dans le .docx lui-même — seuls 19 cas X22 (un par module PRE-F01–F19) sont effectivement rédigés dans ce document. Les 326 + 30 + 10 restants renvoient à des matrices (V2.1, CHBIE V1.1, VER) non fournies. |

## Contradictions identifiées entre V1 et V2.2

Aucune contradiction de fond sur les règles métier ou de sécurité. Deux écarts de forme, sans conflit réel :

1. **Niveau de détail par module** : la V1 (`CDC_PREUVIA_360.md`) développe chaque module sur plusieurs pages de prose (exemples utilisateurs longs, discussions de cas). La V2.2 réduit chaque module à une fiche d'une demi-page. La V2.2 dit explicitement renvoyer vers `references/v21` pour les "cinq sections détaillées par module" — ce n'est donc pas un remplacement du détail de la V1, mais une couche de synthèse par-dessus. Les deux sont a priori complémentaires, pas contradictoires, mais je n'ai pas pu vérifier que les deux racontent exactement la même chose point par point (`references/v21` n'existe pas ici).
2. **F08 Academy et F14 Contractors** sont marqués ✅ (terminés) dans notre audit de code existant, mais classés Lot **P3** (le plus bas) dans la V2.2. Ce n'est pas contradictoire — un module déjà fini n'a pas besoin d'être une priorité de *travail à venir* — mais c'est à signaler pour éviter une fausse impression que ces modules seraient "moins importants" : ils sont simplement déjà faits.

## Éléments cités par Bertrand : confirmés absents ou décrits dans le .docx

| Élément cité | Statut réel | Détail |
|---|---|---|
| `PREUVIA_360_PROMPT_GITHUB_VERCEL.md` (prompt maître) | **Absent**, jamais mentionné dans le .docx (recherche texte intégrale : aucune occurrence de "prompt", "GITHUB_VERCEL") | Doit provenir d'un autre dossier/outil que Bertrand n'a pas joint à cette conversation. |
| `SHARED_DIGITAL_CORE_V2` | **Absent** du disque. Le .docx y renvoie ("socle V2... dans references/base") sans en reproduire le contenu | Le socle déjà audité (`SHARED_DIGITAL_CORE.md`, CORE-01–43) est probablement une version antérieure (V1) de ce même socle — à confirmer avec Bertrand. |
| CHBIE MASTER SPEC V1.1 | **Absent en tant que document séparé.** Son contenu le plus concret (la liste des 130 expertises EX-001 à EX-130 avec module et code de contrôle) est inclus dans le .docx lui-même, fin de document | Pas de méthodologie détaillée par expertise — juste la nomenclature. |
| Matrices de traçabilité et de recette | **Absentes.** Le .docx cite "326 scénarios V2.1", "30 contrôles CHBIE V1.1", "10 contrôles VER", "192 entrées de Registre.csv" — aucun de ces fichiers n'est fourni | Seuls les 19 cas X22 (un par module) sont rédigés dans le .docx consulté. |
| Contrats JSON | **Absents.** Le .docx donne des contrats "candidats" en tableau texte (entités/endpoints/événements/états) par module, pas de schéma JSON exécutable | À produire nous-mêmes si on veut formaliser ces contrats en OpenAPI/JSON Schema. |
| Référentiels internationaux | **Absents** comme fichiers. Le .docx mentionne "32 pays et neuf familles linguistiques candidats" en une page, sans détail pays par pays | Cohérent avec notre audit précédent : tout le périmètre international reste bloqué en attente de décisions de Bertrand (budget, pays, entité juridique). |
| Éléments graphiques / charte | **Partiellement décrits, fichiers sources absents.** Le .docx donne 4 couleurs hex, des règles typographiques et de contraste WCAG 2.2 AA, et renvoie vers un dossier `marque/` et un fichier `CONTRASTES.csv` non fournis. Deux images basse résolution sont embarquées dans le .docx (logos). | Exploitable pour les couleurs/règles de base ; pas pour les fichiers sources (logos HD, pictogrammes réglementaires). |
| HANDOFF.md / ETAT_PROJET.md | **Absents du disque.** Le .docx mentionne en prose "la version 0.1 de l'état projet est préparatoire" — confirmant qu'un tel fichier est *prévu* côté Bertrand, mais ce n'est pas le .docx lui-même et il n'a pas été transmis ici | Je proposerai une première version de ces deux fichiers en fin de session, comme demandé dans les instructions de pilotage. |

## Faisabilité du "parcours témoin" (diagnostic gratuit + 5 actions) à périmètre constant

Vérification faite sur le code réel (`app/`, `lib/`), pas de supposition :

- **Le palier gratuit existe déjà dans le modèle de facturation** : `lib/billing/plans.ts` définit un plan `DIAGNOSTIC` avec `priceHT: 0`, aucun lien de paiement Stripe associé (`paymentLinkEnvVar: null`), limité à 1 site / 3 utilisateurs, et explicitement exclu de `PAYABLE_PLAN_IDS`. C'est la base technique exacte dont a besoin le parcours "sans carte bancaire" décrit dans le CDC — **déjà en place, pas à construire**.
- **L'inscription (`app/(auth)/register`), l'onboarding (`app/(dashboard)/onboarding`), la création de risques (`app/api/risks`, `app/api/duerp`) et l'export PDF du DUERP (`app/api/duerp/[id]/export/pdf/route.ts`) existent déjà** et couvrent la mécanique Observer → Évaluer → Prioriser → Agir du parcours témoin.
- **Ce qui n'est PAS vérifié** (je ne l'affirme pas faute de preuve) : que l'export PDF actuel respecte exactement le "Contrat de l'export" du CDC V2.2 — à savoir : périmètre + date + sources + versions + statut des vérifications + limites explicites + maximum 5 actions distinctes et justifiées + mention explicite qu'aucune conformité n'est acquise + émission d'un événement `first_value_achieved` une seule fois après confirmation complète + hash du PDF enregistré. Je n'ai pas lu le contenu de la route d'export dans cette tâche (hors périmètre de ce delta, qui est en lecture des cahiers des charges) ; il faudra relire ce fichier spécifiquement avant de déclarer ce parcours conforme.
- **Conclusion honnête** : le parcours de démonstration demandé est **plausible à court terme sans changement d'architecture** — la brique de base (palier gratuit, saisie de risques, export PDF) existe déjà. Ce qui manque probablement, c'est l'alignement précis du contenu de l'export PDF sur le contrat détaillé du CDC (limite à 5 actions, mentions obligatoires, non-affichage de "conformité"). C'est un ajustement de fonctionnalité existante, pas une nouvelle brique.

## Ce qui est vérifié vs ce qui reste incertain

**Vérifié (preuve directe)** :
- Contenu intégral du .docx V2.2 lu en entier (2148 lignes converties, toutes parcourues).
- Absence réelle sur disque de tous les fichiers cités par Bertrand autres que le .docx (confirmé par le contexte transmis, non re-vérifié ici par une nouvelle recherche disque puisque déjà acté).
- Existence et contenu du plan `DIAGNOSTIC` gratuit dans `lib/billing/plans.ts`.
- Existence des routes d'inscription, onboarding, risques, DUERP et export PDF dans l'arborescence du code.
- Correspondance des Lots P0–P3 de la V2.2 avec les priorités déjà retenues dans l'audit existant (pas de contradiction).

**Incertain / à faire vérifier par un humain ou une tâche dédiée** :
- Le plan Vercel actuel (Hobby vs commercial) — je n'ai pas accès au dashboard Vercel.
- Le contenu exact de `app/api/duerp/[id]/export/pdf/route.ts` au regard du "Contrat de l'export" détaillé (5 actions max, mentions obligatoires, hash, événement `first_value_achieved`) — non lu dans cette tâche.
- Si les dossiers `references/v21`, `references/base`, `marque/` et les fichiers `Registre.csv`, `CONTRASTES.csv` existent ailleurs chez Bertrand (dans IONOS, Google Drive, un autre outil) — je ne peux pas le savoir sans qu'il les fournisse.
- Si `SHARED_DIGITAL_CORE.md` déjà audité correspond à la version "V1" ou "V2" du socle évoqué par la V2.2 — nomenclature ambiguë, à clarifier avec Bertrand.
