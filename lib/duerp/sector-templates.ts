// Catalogue de risques standards par secteur d'activité (plan P1 du prompt
// PREUVIA 360, §9 — "client → propositions → revue → action → PDF").
//
// Contenu de niveau générique professionnel, construit à partir des
// catégories de danger usuelles (classification INRS, reprises dans le
// référentiel `Hazard` déjà seedé — voir prisma/seed.ts), tel qu'on les
// retrouve dans tout DUERP de référence pour ces secteurs. Chaque risque est
// une PROPOSITION : les cotations (fréquence/gravité/maîtrise) sont des
// valeurs par défaut prudentes destinées à être ajustées par l'utilisateur
// selon la réalité de son site — elles ne remplacent jamais une évaluation
// réelle. Voir Risk.origin (SECTOR_TEMPLATE) : un risque généré suit
// exactement le même cycle de vie qu'un risque saisi à la main, aucune
// porte de validation distincte.
//
// `key` doit être stable dans le temps (sert à l'idempotence de la
// génération, voir POST /api/risks/generate-from-sector) : ne jamais le
// renommer une fois en production, seulement en ajouter de nouveaux.

export interface SectorRiskTemplate {
  /** Doit exister dans la table Hazard (voir prisma/seed.ts). */
  hazardCode: string;
  hazardDescription: string;
  situationDangereux: string;
  /** 1-5 */
  grossFrequency: number;
  /** 1-5 */
  grossGravity: number;
  /** 1-3 */
  grossMastery: number;
  /** Mesures de prévention standards proposées (RiskMeasure.description). */
  measures: string[];
}

export interface SectorTemplate {
  key: string;
  /** Doit correspondre exactement à une valeur du secteur (Organization.sector). */
  sectorLabel: string;
  risks: SectorRiskTemplate[];
}

export const SECTOR_TEMPLATES: readonly SectorTemplate[] = [
  {
    key: "AGRICULTURE",
    sectorLabel: "Agriculture",
    risks: [
      {
        hazardCode: "MACHINES",
        hazardDescription: "Utilisation d'engins agricoles (tracteurs, moissonneuses, outils attelés)",
        situationDangereux: "Conduite et entretien d'engins motorisés, organes en mouvement, prise de force",
        grossFrequency: 3, grossGravity: 4, grossMastery: 2,
        measures: [
          "Vérification périodique des engins et protections (carters, arceaux de sécurité)",
          "Formation à la conduite en sécurité (CACES agricole le cas échéant)",
        ],
      },
      {
        hazardCode: "CHUTE_HAUTEUR",
        hazardDescription: "Chute depuis une plateforme, un silo ou un bâtiment agricole",
        situationDangereux: "Accès aux parties hautes des bâtiments, silos et plateformes de stockage",
        grossFrequency: 2, grossGravity: 4, grossMastery: 2,
        measures: [
          "Garde-corps et lignes de vie sur les points hauts fréquentés",
          "Port du harnais pour les travaux en hauteur ponctuels",
        ],
      },
      {
        hazardCode: "CHIMIQUE",
        hazardDescription: "Exposition à des produits phytosanitaires (épandage, manipulation, stockage)",
        situationDangereux: "Préparation et application de produits phytosanitaires, nettoyage du matériel",
        grossFrequency: 3, grossGravity: 4, grossMastery: 2,
        measures: [
          "EPI adaptés (combinaison, gants, masque) lors des traitements",
          "Respect des délais de rentrée après traitement et local phytosanitaire dédié",
        ],
      },
      {
        hazardCode: "BIOLOGIQUE",
        hazardDescription: "Contact avec des animaux d'élevage ou leurs déjections (zoonoses)",
        situationDangereux: "Soins aux animaux, nettoyage des bâtiments d'élevage",
        grossFrequency: 3, grossGravity: 2, grossMastery: 2,
        measures: [
          "Suivi médical et vaccinations adaptées au risque animal",
          "Hygiène des mains et équipements de protection au contact des animaux",
        ],
      },
      {
        hazardCode: "MANUTENTION",
        hazardDescription: "Manutention manuelle de charges (sacs, bottes, matériel)",
        situationDangereux: "Port de charges lourdes sans aide mécanique disponible",
        grossFrequency: 4, grossGravity: 2, grossMastery: 2,
        measures: [
          "Aides mécaniques à disposition (chariots, diables, monte-charges)",
          "Formation aux gestes et postures de manutention",
        ],
      },
      {
        hazardCode: "AMBIANCE_THERMIQUE",
        hazardDescription: "Travail en extérieur par forte chaleur ou grand froid",
        situationDangereux: "Travaux des champs et d'élevage exposés aux conditions météorologiques",
        grossFrequency: 3, grossGravity: 3, grossMastery: 2,
        measures: [
          "Aménagement des horaires et points d'eau accessibles en période de canicule",
          "Vêtements adaptés au froid en période hivernale",
        ],
      },
      {
        hazardCode: "BRUIT",
        hazardDescription: "Exposition au bruit des machines agricoles",
        situationDangereux: "Conduite prolongée d'engins bruyants",
        grossFrequency: 3, grossGravity: 2, grossMastery: 2,
        measures: ["Protections auditives à disposition", "Cabines insonorisées sur les engins récents"],
      },
      {
        hazardCode: "VIBRATIONS",
        hazardDescription: "Vibrations transmises par la conduite d'engins",
        situationDangereux: "Conduite prolongée sur terrains irréguliers",
        grossFrequency: 3, grossGravity: 2, grossMastery: 2,
        measures: ["Sièges suspendus amortissants", "Limitation du temps de conduite continue"],
      },
    ],
  },
  {
    key: "AGROALIMENTAIRE",
    sectorLabel: "Agroalimentaire",
    risks: [
      {
        hazardCode: "CHUTE_PLAIN_PIED",
        hazardDescription: "Sols glissants (eau, graisses, résidus de production)",
        situationDangereux: "Circulation en zone de production et de nettoyage",
        grossFrequency: 4, grossGravity: 2, grossMastery: 2,
        measures: ["Sols antidérapants et évacuation rapide des eaux", "Chaussures de sécurité antidérapantes"],
      },
      {
        hazardCode: "TMS",
        hazardDescription: "Gestes répétitifs sur ligne de production (découpe, conditionnement)",
        situationDangereux: "Cadence de production soutenue, gestes répétés",
        grossFrequency: 4, grossGravity: 2, grossMastery: 2,
        measures: ["Rotation des postes", "Ergonomie des postes de travail (hauteur, outils adaptés)"],
      },
      {
        hazardCode: "CHIMIQUE",
        hazardDescription: "Produits de nettoyage et désinfection (détergents, désinfectants concentrés)",
        situationDangereux: "Nettoyage et désinfection des lignes et locaux",
        grossFrequency: 3, grossGravity: 3, grossMastery: 2,
        measures: ["Fiches de données de sécurité disponibles et EPI adaptés", "Ventilation des locaux de nettoyage"],
      },
      {
        hazardCode: "BIOLOGIQUE",
        hazardDescription: "Exposition à des agents biologiques (matières premières, contaminations croisées)",
        situationDangereux: "Manipulation de matières premières périssables",
        grossFrequency: 2, grossGravity: 3, grossMastery: 2,
        measures: ["Procédures HACCP et hygiène stricte", "Formation à la sécurité alimentaire"],
      },
      {
        hazardCode: "MACHINES",
        hazardDescription: "Machines de découpe, conditionnement, emballage",
        situationDangereux: "Organes en mouvement, zones de coupe accessibles",
        grossFrequency: 2, grossGravity: 4, grossMastery: 2,
        measures: [
          "Carters de protection et arrêts d'urgence accessibles",
          "Consignation avant intervention de maintenance",
        ],
      },
      {
        hazardCode: "AMBIANCE_THERMIQUE",
        hazardDescription: "Travail en chambre froide ou zones à température élevée (cuisson)",
        situationDangereux: "Alternance entre zones froides et chaudes selon les postes",
        grossFrequency: 3, grossGravity: 3, grossMastery: 2,
        measures: ["Vêtements adaptés au froid et temps de pause encadrés", "Limitation du temps d'exposition continue"],
      },
      {
        hazardCode: "BRUIT",
        hazardDescription: "Bruit des lignes de production et machines",
        situationDangereux: "Exposition continue au bruit en zone de production",
        grossFrequency: 3, grossGravity: 2, grossMastery: 2,
        measures: ["Protections auditives à disposition", "Capotage acoustique des machines bruyantes"],
      },
    ],
  },
  {
    key: "ATELIER_AUTO",
    sectorLabel: "Atelier automobile / Garage",
    risks: [
      {
        hazardCode: "MACHINES",
        hazardDescription: "Utilisation de ponts élévateurs, outillage électroportatif et pneumatique",
        situationDangereux: "Levage de véhicules, utilisation d'outillage motorisé",
        grossFrequency: 3, grossGravity: 4, grossMastery: 2,
        measures: [
          "Vérification périodique des ponts élévateurs par un organisme agréé",
          "Formation à l'utilisation sécurisée des outils d'atelier",
        ],
      },
      {
        hazardCode: "CHIMIQUE",
        hazardDescription: "Manipulation d'huiles, solvants, liquides de frein et de refroidissement",
        situationDangereux: "Vidanges, nettoyage de pièces, remplissage de circuits",
        grossFrequency: 3, grossGravity: 3, grossMastery: 2,
        measures: [
          "Gants et lunettes de protection, stockage adapté des produits",
          "Fiches de données de sécurité à disposition de l'atelier",
        ],
      },
      {
        hazardCode: "BRUIT",
        hazardDescription: "Bruit des outils pneumatiques et compresseurs",
        situationDangereux: "Utilisation d'outillage pneumatique en continu",
        grossFrequency: 3, grossGravity: 2, grossMastery: 2,
        measures: ["Protections auditives à disposition", "Entretien régulier des compresseurs"],
      },
      {
        hazardCode: "MANUTENTION",
        hazardDescription: "Manutention de pièces et équipements lourds (moteurs, roues, batteries)",
        situationDangereux: "Démontage/remontage de pièces mécaniques lourdes",
        grossFrequency: 3, grossGravity: 3, grossMastery: 2,
        measures: ["Aides à la manutention (palans, chariots)", "Formation aux gestes et postures"],
      },
      {
        hazardCode: "INCENDIE",
        hazardDescription: "Stockage de carburants et solvants inflammables",
        situationDangereux: "Présence de liquides inflammables en zone d'atelier",
        grossFrequency: 2, grossGravity: 4, grossMastery: 2,
        measures: ["Stockage en armoire ventilée et ignifuge", "Extincteurs adaptés et consignes affichées"],
      },
      {
        hazardCode: "CHUTE_PLAIN_PIED",
        hazardDescription: "Sols souillés par huiles et graisses",
        situationDangereux: "Circulation en zone d'atelier pendant les interventions",
        grossFrequency: 3, grossGravity: 2, grossMastery: 2,
        measures: ["Nettoyage régulier et absorbants à disposition", "Chaussures de sécurité antidérapantes"],
      },
      {
        hazardCode: "ELECTRIQUE",
        hazardDescription: "Intervention sur circuits électriques de véhicules, bornes de recharge VE",
        situationDangereux: "Travaux sur véhicules électriques/hybrides et infrastructures de charge",
        grossFrequency: 2, grossGravity: 3, grossMastery: 2,
        measures: [
          "Habilitation électrique spécifique pour les interventions sur véhicules électriques/hybrides",
          "Consignation avant toute intervention",
        ],
      },
      {
        hazardCode: "VIBRATIONS",
        hazardDescription: "Vibrations transmises par l'outillage portatif",
        situationDangereux: "Utilisation prolongée d'outils vibrants",
        grossFrequency: 3, grossGravity: 2, grossMastery: 2,
        measures: ["Outils à faible émission vibratoire", "Pauses régulières lors d'un usage prolongé"],
      },
    ],
  },
  {
    key: "BTP",
    sectorLabel: "Bâtiment / BTP",
    risks: [
      {
        hazardCode: "CHUTE_HAUTEUR",
        hazardDescription: "Travaux en hauteur (toitures, échafaudages, échelles)",
        situationDangereux: "Intervention sur toitures, charpentes, échafaudages",
        grossFrequency: 3, grossGravity: 5, grossMastery: 2,
        measures: [
          "Garde-corps et échafaudages conformes, vérifiés périodiquement",
          "Port du harnais et formation au travail en hauteur",
        ],
      },
      {
        hazardCode: "MACHINES",
        hazardDescription: "Utilisation d'engins de chantier (pelleteuses, grues, bétonnières)",
        situationDangereux: "Conduite d'engins sur chantier en coactivité",
        grossFrequency: 3, grossGravity: 4, grossMastery: 2,
        measures: ["CACES pour la conduite d'engins de chantier", "Plan de circulation sur chantier"],
      },
      {
        hazardCode: "CHUTE_PLAIN_PIED",
        hazardDescription: "Chutes de plain-pied sur chantier (sols encombrés, tranchées)",
        situationDangereux: "Circulation sur sol irrégulier, encombré de matériaux et d'outils",
        grossFrequency: 4, grossGravity: 3, grossMastery: 2,
        measures: ["Rangement et balisage des zones de circulation", "Signalisation des tranchées et dénivelés"],
      },
      {
        hazardCode: "BRUIT",
        hazardDescription: "Bruit des engins et outils de chantier",
        situationDangereux: "Exposition continue au bruit des outils et engins",
        grossFrequency: 4, grossGravity: 2, grossMastery: 2,
        measures: ["Protections auditives à disposition", "Limitation des horaires des travaux bruyants"],
      },
      {
        hazardCode: "VIBRATIONS",
        hazardDescription: "Vibrations transmises par les outils (marteaux-piqueurs, perforateurs)",
        situationDangereux: "Utilisation prolongée d'outils de percussion",
        grossFrequency: 3, grossGravity: 3, grossMastery: 2,
        measures: ["Outils antivibratiles", "Rotation des postes pour limiter l'exposition"],
      },
      {
        hazardCode: "CHIMIQUE",
        hazardDescription: "Exposition à des poussières (ciment, peintures) et risque amiante en rénovation",
        situationDangereux: "Découpe de matériaux, travaux de rénovation en bâti ancien",
        grossFrequency: 3, grossGravity: 4, grossMastery: 2,
        measures: [
          "Repérage amiante avant travaux de rénovation",
          "Protections respiratoires adaptées et arrosage des poussières",
        ],
      },
      {
        hazardCode: "ELECTRIQUE",
        hazardDescription: "Travaux à proximité de réseaux électriques",
        situationDangereux: "Intervention à proximité de lignes ou réseaux enterrés",
        grossFrequency: 2, grossGravity: 4, grossMastery: 2,
        measures: [
          "Déclaration DT-DICT avant travaux",
          "Habilitation électrique pour les intervenants concernés",
        ],
      },
      {
        hazardCode: "AMBIANCE_THERMIQUE",
        hazardDescription: "Travail en extérieur (canicule, grand froid, intempéries)",
        situationDangereux: "Chantiers extérieurs toute saison",
        grossFrequency: 3, grossGravity: 3, grossMastery: 2,
        measures: [
          "Aménagement des horaires en période de forte chaleur",
          "Vêtements adaptés aux conditions météorologiques",
        ],
      },
    ],
  },
  {
    key: "BUREAUX",
    sectorLabel: "Bureaux / Tertiaire",
    risks: [
      {
        hazardCode: "CHUTE_PLAIN_PIED",
        hazardDescription: "Sols glissants, câbles au sol, encombrement des circulations",
        situationDangereux: "Circulation dans les bureaux, couloirs et salles de réunion",
        grossFrequency: 3, grossGravity: 2, grossMastery: 2,
        measures: [
          "Rangement des câbles et dégagement des circulations",
          "Signalisation des sols glissants (nettoyage, intempéries)",
        ],
      },
      {
        hazardCode: "TMS",
        hazardDescription: "Travail prolongé sur écran (posture, répétitivité des gestes)",
        situationDangereux: "Poste de travail bureautique sédentaire",
        grossFrequency: 4, grossGravity: 2, grossMastery: 2,
        measures: [
          "Aménagement ergonomique des postes (écran, siège, clavier)",
          "Pauses régulières et sensibilisation aux bonnes postures",
        ],
      },
      {
        hazardCode: "ELECTRIQUE",
        hazardDescription: "Équipements électriques de bureau (multiprises, câblage)",
        situationDangereux: "Installations électriques et équipements bureautiques",
        grossFrequency: 2, grossGravity: 3, grossMastery: 2,
        measures: [
          "Vérification périodique des installations électriques",
          "Interdiction des multiprises en cascade",
        ],
      },
      {
        hazardCode: "INCENDIE",
        hazardDescription: "Incendie dans les locaux (appareils électriques, stockage de papier)",
        situationDangereux: "Locaux de bureaux et archives",
        grossFrequency: 1, grossGravity: 4, grossMastery: 2,
        measures: ["Extincteurs et issues de secours dégagées", "Exercices d'évacuation périodiques"],
      },
      {
        hazardCode: "RPS",
        hazardDescription: "Charge de travail, stress, isolement (télétravail, open-space)",
        situationDangereux: "Organisation du travail, objectifs, relations interpersonnelles",
        grossFrequency: 3, grossGravity: 3, grossMastery: 1,
        measures: [
          "Entretiens réguliers sur la charge de travail",
          "Dispositif d'écoute et de soutien (RH, médecine du travail)",
        ],
      },
      {
        hazardCode: "ROUTIER",
        hazardDescription: "Déplacements professionnels et trajets domicile-travail",
        situationDangereux: "Déplacements en véhicule pour raisons professionnelles",
        grossFrequency: 2, grossGravity: 4, grossMastery: 2,
        measures: [
          "Sensibilisation au risque routier",
          "Organisation des déplacements limitant les trajets à risque",
        ],
      },
    ],
  },
  {
    key: "CHIMIE_PETROCHIMIE",
    sectorLabel: "Chimie / Pétrochimie",
    risks: [
      {
        hazardCode: "CHIMIQUE",
        hazardDescription: "Manipulation de substances chimiques dangereuses (réactifs, solvants, acides)",
        situationDangereux: "Production, transvasement et stockage de produits chimiques",
        grossFrequency: 3, grossGravity: 5, grossMastery: 2,
        measures: [
          "Fiches de données de sécurité à jour et accessibles",
          "EPI adaptés (gants, lunettes, protections respiratoires)",
        ],
      },
      {
        hazardCode: "ATEX",
        hazardDescription: "Atmosphères explosives (vapeurs inflammables, poussières)",
        situationDangereux: "Zones de stockage et de process de produits volatils",
        grossFrequency: 2, grossGravity: 5, grossMastery: 2,
        measures: ["Zonage ATEX et matériel certifié adapté", "Permis de travail pour les interventions à risque"],
      },
      {
        hazardCode: "INCENDIE",
        hazardDescription: "Incendie/explosion liés au stockage de produits inflammables",
        situationDangereux: "Stockage de produits inflammables ou comburants",
        grossFrequency: 2, grossGravity: 5, grossMastery: 2,
        measures: [
          "Stockage conforme et séparé des produits incompatibles",
          "Plan d'intervention incendie et formation du personnel",
        ],
      },
      {
        hazardCode: "BIOLOGIQUE",
        hazardDescription: "Exposition à des agents chimiques à effets différés (CMR)",
        situationDangereux: "Manipulation de substances cancérogènes, mutagènes ou reprotoxiques",
        grossFrequency: 2, grossGravity: 4, grossMastery: 2,
        measures: [
          "Suivi individuel de l'état de santé renforcé pour les postes exposés",
          "Substitution des produits CMR dès que possible",
        ],
      },
      {
        hazardCode: "MACHINES",
        hazardDescription: "Équipements sous pression, réacteurs, canalisations",
        situationDangereux: "Conduite et maintenance d'installations industrielles sous pression",
        grossFrequency: 2, grossGravity: 4, grossMastery: 2,
        measures: [
          "Vérifications réglementaires périodiques des équipements sous pression",
          "Consignation avant intervention de maintenance",
        ],
      },
      {
        hazardCode: "RAYONNEMENTS",
        hazardDescription: "Contrôles non destructifs par rayonnements ionisants (le cas échéant)",
        situationDangereux: "Contrôle qualité par radiographie industrielle",
        grossFrequency: 1, grossGravity: 4, grossMastery: 2,
        measures: [
          "Zone contrôlée et dosimétrie individuelle",
          "Personne compétente en radioprotection (PCR) désignée",
        ],
      },
    ],
  },
  {
    key: "COMMERCE",
    sectorLabel: "Commerce",
    risks: [
      {
        hazardCode: "CHUTE_PLAIN_PIED",
        hazardDescription: "Sols glissants en magasin (zones d'accueil, réserves)",
        situationDangereux: "Circulation en surface de vente et réserves",
        grossFrequency: 3, grossGravity: 2, grossMastery: 2,
        measures: ["Nettoyage et signalisation des sols mouillés", "Chaussures adaptées pour le personnel"],
      },
      {
        hazardCode: "MANUTENTION",
        hazardDescription: "Manutention de marchandises (réception, mise en rayon)",
        situationDangereux: "Réception de livraisons et approvisionnement des rayons",
        grossFrequency: 4, grossGravity: 2, grossMastery: 2,
        measures: ["Transpalettes et diables à disposition", "Formation aux gestes et postures"],
      },
      {
        hazardCode: "CHUTE_HAUTEUR",
        hazardDescription: "Utilisation d'échelles ou escabeaux pour la mise en rayon en hauteur",
        situationDangereux: "Accès aux rayonnages hauts",
        grossFrequency: 3, grossGravity: 3, grossMastery: 2,
        measures: [
          "Escabeaux conformes et stables mis à disposition",
          "Interdiction d'utiliser des moyens de fortune (chaises, cartons)",
        ],
      },
      {
        hazardCode: "RPS",
        hazardDescription: "Relation client difficile, incivilités, agressions",
        situationDangereux: "Contact avec la clientèle, gestion de caisse",
        grossFrequency: 3, grossGravity: 3, grossMastery: 1,
        measures: ["Formation à la gestion des conflits", "Procédure d'alerte et de soutien après incident"],
      },
      {
        hazardCode: "ROUTIER",
        hazardDescription: "Livraisons et déplacements professionnels",
        situationDangereux: "Déplacements pour livraisons ou approvisionnements",
        grossFrequency: 2, grossGravity: 4, grossMastery: 2,
        measures: ["Sensibilisation au risque routier", "Entretien régulier des véhicules de livraison"],
      },
    ],
  },
  {
    key: "ENERGIE",
    sectorLabel: "Énergie",
    risks: [
      {
        hazardCode: "ELECTRIQUE",
        hazardDescription: "Travaux sur installations électriques haute et basse tension",
        situationDangereux: "Intervention sur réseaux et installations électriques",
        grossFrequency: 2, grossGravity: 5, grossMastery: 2,
        measures: [
          "Habilitations électriques adaptées aux travaux (B1V/B2V/BR/BC...)",
          "Consignation systématique avant intervention",
        ],
      },
      {
        hazardCode: "CHUTE_HAUTEUR",
        hazardDescription: "Travaux en hauteur sur pylônes, éoliennes, toitures photovoltaïques",
        situationDangereux: "Accès à des installations en hauteur",
        grossFrequency: 2, grossGravity: 5, grossMastery: 2,
        measures: ["Harnais et lignes de vie certifiés", "Formation spécifique au travail en hauteur"],
      },
      {
        hazardCode: "MACHINES",
        hazardDescription: "Équipements de production et de distribution d'énergie",
        situationDangereux: "Maintenance d'installations de production/distribution",
        grossFrequency: 2, grossGravity: 4, grossMastery: 2,
        measures: [
          "Procédures de consignation/déconsignation (LOTO)",
          "Maintenance préventive réglementaire des installations",
        ],
      },
      {
        hazardCode: "ATEX",
        hazardDescription: "Atmosphères explosives sur sites gaz ou pétroliers",
        situationDangereux: "Zones de stockage et de traitement de gaz/hydrocarbures",
        grossFrequency: 2, grossGravity: 5, grossMastery: 2,
        measures: ["Zonage ATEX et matériel certifié adapté", "Permis de feu pour travaux par points chauds"],
      },
      {
        hazardCode: "RAYONNEMENTS",
        hazardDescription: "Champs électromagnétiques à proximité des installations haute tension",
        situationDangereux: "Travail à proximité de postes de transformation",
        grossFrequency: 2, grossGravity: 3, grossMastery: 2,
        measures: ["Zones de restriction d'accès signalées", "Mesures de champs électromagnétiques périodiques"],
      },
    ],
  },
  {
    key: "FORMATION_PROFESSIONNELLE",
    sectorLabel: "Formation professionnelle",
    risks: [
      {
        hazardCode: "RPS",
        hazardDescription: "Charge de travail, gestion de groupes, tensions avec apprenants",
        situationDangereux: "Animation de sessions, suivi pédagogique",
        grossFrequency: 3, grossGravity: 3, grossMastery: 1,
        measures: ["Soutien pédagogique et supervision", "Espaces d'échange entre formateurs"],
      },
      {
        hazardCode: "TMS",
        hazardDescription: "Posture prolongée (animation, travail sur écran de préparation)",
        situationDangereux: "Préparation pédagogique et animation prolongée",
        grossFrequency: 3, grossGravity: 2, grossMastery: 2,
        measures: ["Aménagement ergonomique des postes", "Alternance des positions pendant les sessions"],
      },
      {
        hazardCode: "CHUTE_PLAIN_PIED",
        hazardDescription: "Circulation dans les salles de formation et ateliers pratiques",
        situationDangereux: "Déplacement des apprenants et du matériel pédagogique",
        grossFrequency: 2, grossGravity: 2, grossMastery: 2,
        measures: ["Rangement des espaces de circulation", "Signalisation des obstacles temporaires"],
      },
      {
        hazardCode: "MACHINES",
        hazardDescription: "Utilisation d'équipements techniques lors de formations pratiques (ateliers)",
        situationDangereux: "Travaux pratiques sur matériel technique",
        grossFrequency: 2, grossGravity: 3, grossMastery: 2,
        measures: [
          "Vérification des équipements avant chaque session",
          "Encadrement renforcé lors des travaux pratiques",
        ],
      },
      {
        hazardCode: "INCENDIE",
        hazardDescription: "Locaux recevant du public (ERP)",
        situationDangereux: "Accueil de groupes d'apprenants en salle",
        grossFrequency: 1, grossGravity: 4, grossMastery: 2,
        measures: ["Registre de sécurité ERP à jour", "Exercices d'évacuation périodiques"],
      },
    ],
  },
  {
    key: "HOTELLERIE_RESTAURATION",
    sectorLabel: "Hôtellerie / Restauration",
    risks: [
      {
        hazardCode: "CHUTE_PLAIN_PIED",
        hazardDescription: "Sols glissants en cuisine (eau, graisses)",
        situationDangereux: "Circulation en cuisine et zones de plonge",
        grossFrequency: 4, grossGravity: 2, grossMastery: 2,
        measures: ["Sols antidérapants et nettoyage immédiat", "Chaussures de sécurité antidérapantes"],
      },
      {
        hazardCode: "AMBIANCE_THERMIQUE",
        hazardDescription: "Exposition à la chaleur en cuisine (fourneaux, fours)",
        situationDangereux: "Travail prolongé en cuisine chaude",
        grossFrequency: 4, grossGravity: 2, grossMastery: 2,
        measures: ["Ventilation et hottes adaptées", "Pauses et hydratation régulières"],
      },
      {
        hazardCode: "MANUTENTION",
        hazardDescription: "Port de charges (réserves, plonge, service)",
        situationDangereux: "Transport de marchandises et vaisselle",
        grossFrequency: 4, grossGravity: 2, grossMastery: 2,
        measures: ["Aides à la manutention pour les charges lourdes", "Formation aux gestes et postures"],
      },
      {
        hazardCode: "CHIMIQUE",
        hazardDescription: "Produits de nettoyage et désinfection en cuisine",
        situationDangereux: "Nettoyage quotidien des surfaces et équipements",
        grossFrequency: 3, grossGravity: 2, grossMastery: 2,
        measures: ["EPI adaptés (gants) et ventilation", "Stockage séparé des produits incompatibles"],
      },
      {
        hazardCode: "RPS",
        hazardDescription: "Rythme de travail soutenu, relation client, horaires décalés",
        situationDangereux: "Service en période de forte affluence, horaires atypiques",
        grossFrequency: 3, grossGravity: 3, grossMastery: 1,
        measures: [
          "Organisation des plannings et temps de repos",
          "Formation à la gestion des tensions avec la clientèle",
        ],
      },
      {
        hazardCode: "MACHINES",
        hazardDescription: "Équipements de cuisine (trancheuses, friteuses, fours)",
        situationDangereux: "Utilisation d'équipements de cuisine professionnels",
        grossFrequency: 2, grossGravity: 4, grossMastery: 2,
        measures: ["Protections et formation à l'utilisation sécurisée", "Maintenance régulière des équipements"],
      },
    ],
  },
  {
    key: "INDUSTRIE_MANUFACTURIERE",
    sectorLabel: "Industrie manufacturière",
    risks: [
      {
        hazardCode: "MACHINES",
        hazardDescription: "Utilisation de machines-outils et lignes de production",
        situationDangereux: "Production sur machines-outils, organes en mouvement",
        grossFrequency: 3, grossGravity: 4, grossMastery: 2,
        measures: [
          "Carters de protection et arrêts d'urgence accessibles",
          "Formation habilitation machines et consignation avant maintenance",
        ],
      },
      {
        hazardCode: "TMS",
        hazardDescription: "Gestes répétitifs sur poste de production",
        situationDangereux: "Cadence de production, gestes répétés",
        grossFrequency: 4, grossGravity: 2, grossMastery: 2,
        measures: ["Rotation des postes et ergonomie", "Aides mécaniques pour les tâches répétitives"],
      },
      {
        hazardCode: "BRUIT",
        hazardDescription: "Exposition au bruit des machines de production",
        situationDangereux: "Ateliers de production bruyants",
        grossFrequency: 4, grossGravity: 2, grossMastery: 2,
        measures: ["Protections auditives et capotage acoustique", "Cartographie du bruit et zones signalées"],
      },
      {
        hazardCode: "MANUTENTION",
        hazardDescription: "Manutention de pièces et produits finis",
        situationDangereux: "Déplacement de pièces lourdes en atelier",
        grossFrequency: 3, grossGravity: 3, grossMastery: 2,
        measures: ["Ponts roulants et chariots élévateurs", "Formation CACES pour la conduite d'engins de manutention"],
      },
      {
        hazardCode: "CHIMIQUE",
        hazardDescription: "Produits utilisés en production (huiles de coupe, solvants, peintures)",
        situationDangereux: "Usinage, traitement de surface, peinture",
        grossFrequency: 3, grossGravity: 3, grossMastery: 2,
        measures: ["Ventilation des zones concernées", "EPI adaptés et fiches de données de sécurité à disposition"],
      },
      {
        hazardCode: "VIBRATIONS",
        hazardDescription: "Vibrations transmises par certains équipements",
        situationDangereux: "Utilisation d'outillage vibrant en production",
        grossFrequency: 2, grossGravity: 2, grossMastery: 2,
        measures: ["Outils antivibratiles", "Limitation du temps d'exposition continue"],
      },
    ],
  },
  {
    key: "LOGISTIQUE_TRANSPORT",
    sectorLabel: "Logistique / Transport",
    risks: [
      {
        hazardCode: "MANUTENTION",
        hazardDescription: "Manutention manuelle et mécanisée de marchandises",
        situationDangereux: "Réception, stockage et expédition de marchandises",
        grossFrequency: 4, grossGravity: 3, grossMastery: 2,
        measures: [
          "Chariots élévateurs et transpalettes, formation CACES",
          "Aides mécaniques pour limiter le port de charges",
        ],
      },
      {
        hazardCode: "ROUTIER",
        hazardDescription: "Conduite routière (livraison, trajets longue distance)",
        situationDangereux: "Conduite professionnelle prolongée",
        grossFrequency: 4, grossGravity: 4, grossMastery: 2,
        measures: [
          "Respect des temps de conduite et de repos",
          "Entretien régulier des véhicules et sensibilisation à la sécurité routière",
        ],
      },
      {
        hazardCode: "CHUTE_HAUTEUR",
        hazardDescription: "Chutes depuis les quais de chargement ou plateaux de véhicules",
        situationDangereux: "Chargement/déchargement sur quai ou plateau",
        grossFrequency: 2, grossGravity: 4, grossMastery: 2,
        measures: ["Garde-corps sur les quais de chargement", "Procédures d'arrimage sécurisé des charges"],
      },
      {
        hazardCode: "MACHINES",
        hazardDescription: "Utilisation de chariots élévateurs et engins de manutention",
        situationDangereux: "Circulation d'engins en entrepôt, coactivité avec les piétons",
        grossFrequency: 3, grossGravity: 4, grossMastery: 2,
        measures: ["Formation CACES obligatoire", "Plan de circulation séparant piétons et engins"],
      },
      {
        hazardCode: "TMS",
        hazardDescription: "Port de charges répété (colis, palettes)",
        situationDangereux: "Préparation de commandes et chargement répétitif",
        grossFrequency: 4, grossGravity: 2, grossMastery: 2,
        measures: ["Aides à la manutention à disposition", "Formation aux gestes et postures"],
      },
    ],
  },
  {
    key: "NUMERIQUE_IT",
    sectorLabel: "Numérique / IT",
    risks: [
      {
        hazardCode: "TMS",
        hazardDescription: "Travail prolongé sur écran (posture, sédentarité)",
        situationDangereux: "Poste de développement/bureautique sédentaire",
        grossFrequency: 4, grossGravity: 2, grossMastery: 2,
        measures: [
          "Aménagement ergonomique des postes de travail",
          "Pauses régulières et sensibilisation aux bonnes postures",
        ],
      },
      {
        hazardCode: "RPS",
        hazardDescription: "Charge de travail, délais serrés, télétravail isolé",
        situationDangereux: "Gestion de projets, astreintes, télétravail",
        grossFrequency: 3, grossGravity: 3, grossMastery: 1,
        measures: ["Suivi de la charge de travail et droit à la déconnexion", "Entretiens réguliers et dispositif d'écoute"],
      },
      {
        hazardCode: "ELECTRIQUE",
        hazardDescription: "Équipements informatiques et salles serveurs (câblage, onduleurs)",
        situationDangereux: "Maintenance d'infrastructures informatiques",
        grossFrequency: 2, grossGravity: 3, grossMastery: 2,
        measures: ["Vérification périodique des installations électriques", "Accès restreint aux salles techniques"],
      },
      {
        hazardCode: "CHUTE_PLAIN_PIED",
        hazardDescription: "Câbles au sol, encombrement des circulations",
        situationDangereux: "Circulation dans les bureaux et salles techniques",
        grossFrequency: 3, grossGravity: 2, grossMastery: 2,
        measures: ["Rangement et goulottes de câbles", "Dégagement des zones de circulation"],
      },
      {
        hazardCode: "INCENDIE",
        hazardDescription: "Incendie en salle serveurs (surchauffe, équipements électriques)",
        situationDangereux: "Présence d'équipements électriques sensibles",
        grossFrequency: 1, grossGravity: 4, grossMastery: 2,
        measures: ["Systèmes de détection et extinction adaptés", "Maintenance préventive des équipements"],
      },
    ],
  },
  {
    key: "SANTE_MEDICO_SOCIAL",
    sectorLabel: "Santé / Médico-social",
    risks: [
      {
        hazardCode: "BIOLOGIQUE",
        hazardDescription: "Exposition à des agents biologiques (contacts patients, fluides biologiques)",
        situationDangereux: "Soins directs aux patients/résidents",
        grossFrequency: 4, grossGravity: 3, grossMastery: 2,
        measures: [
          "EPI adaptés et procédures d'hygiène strictes",
          "Vaccination et suivi médical renforcé du personnel",
        ],
      },
      {
        hazardCode: "TMS",
        hazardDescription: "Manutention de personnes (aide au lever, transfert, toilette)",
        situationDangereux: "Aide aux actes de la vie quotidienne de patients/résidents",
        grossFrequency: 4, grossGravity: 3, grossMastery: 2,
        measures: [
          "Aides techniques (lève-personnes, rails de transfert)",
          "Formation aux gestes et postures spécifique à la manutention de patients",
        ],
      },
      {
        hazardCode: "RPS",
        hazardDescription: "Charge émotionnelle, confrontation à la souffrance, agressivité",
        situationDangereux: "Accompagnement de patients/résidents en situation difficile",
        grossFrequency: 3, grossGravity: 3, grossMastery: 1,
        measures: ["Groupes de parole et soutien psychologique", "Formation à la gestion de l'agressivité"],
      },
      {
        hazardCode: "CHIMIQUE",
        hazardDescription: "Exposition à des produits désinfectants et médicamenteux",
        situationDangereux: "Désinfection des locaux, préparation de traitements",
        grossFrequency: 3, grossGravity: 3, grossMastery: 2,
        measures: ["EPI adaptés et ventilation des locaux", "Procédures de manipulation sécurisée des produits"],
      },
      {
        hazardCode: "CHUTE_PLAIN_PIED",
        hazardDescription: "Sols glissants (soins, nettoyage)",
        situationDangereux: "Circulation en zone de soins et nettoyage",
        grossFrequency: 3, grossGravity: 2, grossMastery: 2,
        measures: ["Nettoyage immédiat et signalisation", "Chaussures antidérapantes"],
      },
      {
        hazardCode: "RAYONNEMENTS",
        hazardDescription: "Exposition à des rayonnements ionisants (imagerie médicale, le cas échéant)",
        situationDangereux: "Actes d'imagerie médicale",
        grossFrequency: 1, grossGravity: 4, grossMastery: 2,
        measures: ["Zone contrôlée et dosimétrie individuelle", "Personne compétente en radioprotection (PCR) désignée"],
      },
    ],
  },
  {
    key: "SERVICES_AUX_ENTREPRISES",
    sectorLabel: "Services aux entreprises",
    risks: [
      {
        hazardCode: "TMS",
        hazardDescription: "Travail sur écran, postures prolongées",
        situationDangereux: "Poste de travail bureautique sédentaire",
        grossFrequency: 4, grossGravity: 2, grossMastery: 2,
        measures: ["Aménagement ergonomique des postes", "Pauses régulières"],
      },
      {
        hazardCode: "RPS",
        hazardDescription: "Charge de travail, délais clients, pression commerciale",
        situationDangereux: "Relation client, objectifs et délais",
        grossFrequency: 3, grossGravity: 3, grossMastery: 1,
        measures: ["Suivi de la charge de travail", "Dispositif d'écoute et de soutien"],
      },
      {
        hazardCode: "ROUTIER",
        hazardDescription: "Déplacements chez les clients",
        situationDangereux: "Déplacements professionnels fréquents",
        grossFrequency: 2, grossGravity: 4, grossMastery: 2,
        measures: ["Sensibilisation au risque routier", "Organisation des déplacements"],
      },
      {
        hazardCode: "CHUTE_PLAIN_PIED",
        hazardDescription: "Circulation dans les locaux (câbles, sols)",
        situationDangereux: "Circulation dans les bureaux",
        grossFrequency: 2, grossGravity: 2, grossMastery: 2,
        measures: ["Rangement des espaces de circulation", "Signalisation des obstacles"],
      },
      {
        hazardCode: "ELECTRIQUE",
        hazardDescription: "Équipements électriques de bureau",
        situationDangereux: "Installations électriques et équipements bureautiques",
        grossFrequency: 2, grossGravity: 3, grossMastery: 2,
        measures: ["Vérification périodique des installations", "Interdiction des multiprises en cascade"],
      },
    ],
  },
] as const;

export function findSectorTemplate(sectorLabel: string | null | undefined): SectorTemplate | undefined {
  if (!sectorLabel) return undefined;
  return SECTOR_TEMPLATES.find((t) => t.sectorLabel === sectorLabel);
}
