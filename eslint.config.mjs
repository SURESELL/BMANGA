import { FlatCompat } from "@eslint/eslintrc";
import { dirname } from "path";
import { fileURLToPath } from "url";
import security from "eslint-plugin-security";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({ baseDirectory: __dirname });

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  // SAST minimal (CORE-15 du CDC PREUVIA 360) : détecte en local et en CI
  // les motifs de code à risque (eval, regex non sûres, chemins de fichier
  // non validés, etc.) à chaque exécution d'ESLint, déjà en place dans les
  // vérifications avant commit/CI.
  security.configs.recommended,
  {
    rules: {
      // Ces deux règles sont connues pour leur fort taux de faux positifs
      // (cf. issues du paquet) : detect-object-injection signale tout accès
      // `obj[clé]` y compris sur des clés internes bornées (ex: lookup dans
      // un Record par un enum déjà validé), et
      // detect-possible-timing-attacks signale toute comparaison `!==`
      // impliquant une variable nommée "password"/"token", y compris une
      // simple validation de formulaire côté client qui ne compare aucun
      // secret. Désactivées ici après vérification que les 75 occurrences
      // relevées dans ce dépôt sont bien des faux positifs ; la comparaison
      // de secrets réels (mots de passe, jetons) passe par argon2.verify
      // (temps constant), jamais par une comparaison directe.
      "security/detect-object-injection": "off",
      "security/detect-possible-timing-attacks": "off",
    },
  },
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      "prisma/generated/**",
      "*.tsbuildinfo",
      "next-env.d.ts",
    ],
  },
  {
    rules: {
      // Convention du dépôt : préfixer d'un underscore une variable extraite
      // intentionnellement (ex. exclusion d'un champ via rest-destructuring)
      // pour signaler explicitement qu'elle n'est pas utilisée.
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
];

export default eslintConfig;
