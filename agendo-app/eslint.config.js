/* =========================================================
   Règles de code d'Agendo (ESLint, configuration « flat »)
   Trois règles de sécurité/architecture sont bloquantes :
   1. aucun texte en dur dans le JSX (tout passe par i18n)
   2. jamais de HTML injecté (dangerouslySetInnerHTML)
   3. le moteur de calcul (src/engine) reste indépendant de l'interface
   ========================================================= */
import js from "@eslint/js";
import tseslint from "typescript-eslint";
import react from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";

export default tseslint.config(
  { ignores: ["node_modules", "coverage", "test-results", "playwright-report", "../app"] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    files: ["src/**/*.{ts,tsx}"],
    languageOptions: { globals: globals.browser },
    plugins: { react, "react-hooks": reactHooks },
    settings: { react: { version: "18.3" } },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react/no-danger": "error",
      "react/jsx-no-literals": ["error", { noStrings: true, ignoreProps: true, allowedStrings: ["·", "—", "/", ":"] }],
      "react/jsx-no-target-blank": "error",
      "no-eval": "error",
      "no-implied-eval": "error",
    },
  },
  {
    // Moteur de calcul : fonctions pures, sans React, stockage ni navigateur
    files: ["src/engine/**/*.ts"],
    languageOptions: { globals: {} },
    rules: {
      "no-restricted-imports": ["error", {
        patterns: [
          { group: ["react", "react-*", "dexie", "*/db/*", "*/ui/*", "*/features/*", "*/pages/*", "*/app/*", "*/services/*"],
            message: "Le moteur de calcul doit rester indépendant de l'interface et du stockage." },
        ],
      }],
      "no-restricted-globals": ["error", "window", "document", "localStorage", "indexedDB", "navigator"],
      "no-restricted-properties": ["error", { object: "Date", property: "now", message: "Passer l'heure en paramètre." }],
    },
  },
  {
    // Modèle de données : sans React, sans stockage ni interface (seul Zod est autorisé)
    files: ["src/domain/**/*.ts"],
    rules: {
      "no-restricted-imports": ["error", {
        patterns: [
          { group: ["react", "react-*", "dexie", "*/db/*", "*/ui/*", "*/features/*", "*/pages/*", "*/app/*", "*/services/*", "*/engine/*"],
            message: "Le modèle de données ne dépend d'aucune autre couche." },
        ],
      }],
      "no-restricted-globals": ["error", "window", "document", "localStorage", "indexedDB"],
    },
  },
  {
    // Requêtes métier : fonctions pures (pas d'horloge, pas de navigateur, pas de stockage direct)
    files: ["src/services/queries/**/*.ts"],
    ignores: ["src/**/*.test.ts"],
    rules: {
      "no-restricted-imports": ["error", {
        patterns: [
          { group: ["react", "react-*", "dexie", "fake-indexeddb", "*/db/*", "*/ui/*", "*/features/*", "*/pages/*", "*/app/*"],
            message: "Les requêtes reçoivent un jeu de données : elles ne lisent ni la base ni l'interface." },
        ],
      }],
      "no-restricted-globals": ["error", "window", "document", "localStorage", "indexedDB", "navigator"],
      "no-restricted-properties": ["error", { object: "Date", property: "now", message: "Passer la date en paramètre." }],
      "no-restricted-syntax": ["error", { selector: "NewExpression[callee.name='Date']", message: "Passer la date en paramètre." }],
    },
  },
  {
    // Sauvegarde et santé du stockage : lecture et contrôle des fichiers, sans écrire dans la base
    // (l'écriture passe par src/db/backup.ts : une transaction, une copie de sécurité)
    files: ["src/services/backup/**/*.ts", "src/services/storage-health.ts"],
    ignores: ["src/**/*.test.ts"],
    rules: {
      "no-restricted-imports": ["error", {
        patterns: [
          { group: ["react", "react-*", "dexie", "fake-indexeddb", "*/db/*", "*/ui/*", "*/features/*", "*/pages/*", "*/app/*"],
            message: "Ce service lit et contrôle ; l'écriture passe par src/db." },
        ],
      }],
      "no-restricted-globals": ["error", "window", "document", "localStorage", "indexedDB"],
      "no-restricted-properties": ["error", { object: "Date", property: "now", message: "Passer la date en paramètre." }],
      "no-restricted-syntax": ["error", { selector: "NewExpression[callee.name='Date']", message: "Passer la date en paramètre." }],
    },
  },
  {
    // Stockage : seuls les fichiers de src/db parlent à Dexie (et donc à IndexedDB)
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/db/**", "src/engine/**", "src/domain/**", "src/services/queries/**", "src/services/backup/**", "src/services/storage-health.ts"],
    rules: {
      "no-restricted-imports": ["error", {
        patterns: [
          { group: ["dexie", "fake-indexeddb"], message: "Passer par les dépôts de src/db (validation, transactions, journal)." },
        ],
      }],
    },
  },
  {
    // Tests : les textes en dur sont autorisés
    files: ["src/**/*.test.{ts,tsx}", "tests/**/*.{ts,tsx}"],
    rules: { "react/jsx-no-literals": "off" },
  },
  {
    files: ["*.config.{js,ts}", "scripts/**/*.mjs", "tests/e2e/**/*.ts"],
    languageOptions: { globals: globals.node },
  },
  {
    // Scripts chargés tels quels par la page
    files: ["public/**/*.js"],
    languageOptions: { globals: globals.browser },
  },
);
