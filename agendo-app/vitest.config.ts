/* Configuration des tests unitaires (Vitest) */
import { defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config";

export default mergeConfig(
  viteConfig,
  defineConfig({
    // Tests seulement : lecture (texte brut) des profils et des langues d'origine dans ../agendo,
    // pour vérifier que les copies de l'application leur sont identiques.
    server: { fs: { allow: [".", "../agendo/profils", "../agendo/langues"] } },
    test: {
      environment: "jsdom",
      setupFiles: ["./tests/setup.ts"],
      include: ["src/**/*.test.{ts,tsx}", "tests/unit/**/*.test.{ts,tsx}"],
      coverage: {
        provider: "v8",
        include: ["src/**/*.{ts,tsx}"],
        exclude: ["src/**/*.test.{ts,tsx}", "src/main.tsx", "src/vite-env.d.ts"],
        reporter: ["text", "html"],
        // Seuils bloquants : 100 % lignes, branches, fonctions pour le moteur de calcul
        // et le modèle de données (lot 2)
        thresholds: {
          "src/engine/**": { lines: 100, branches: 100, functions: 100, statements: 100 },
          "src/domain/**": { lines: 100, branches: 100, functions: 100, statements: 100 },
          "src/profiles/**": { lines: 100, branches: 100, functions: 100, statements: 100 },
          "src/db/**": { lines: 100, branches: 100, functions: 100, statements: 100 },
          "src/services/**": { lines: 100, branches: 100, functions: 100, statements: 100 },
          "src/utils/**": { lines: 100, branches: 100, functions: 100, statements: 100 },
          // Étape 2.8 : première tranche visible (onglet Matières) et accès de l'interface à la base
          "src/features/**": { lines: 100, branches: 100, functions: 100, statements: 100 },
          "src/i18n/**": { lines: 100, branches: 100, functions: 100, statements: 100 },
          "src/app/{database,RescueNotice}.tsx": { lines: 100, branches: 100, functions: 100, statements: 100 },
          "src/app/download.ts": { lines: 100, branches: 100, functions: 100, statements: 100 },
          // Étape 3.0 : composants Néon, horloge, données vivantes, coquille
          "src/ui/**": { lines: 100, branches: 100, functions: 100, statements: 100 },
          "src/app/{clock,AppShell}.tsx": { lines: 100, branches: 100, functions: 100, statements: 100 },
          "src/app/live.ts": { lines: 100, branches: 100, functions: 100, statements: 100 },
        },
      },
    },
  }),
);
