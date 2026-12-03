/* Configuration des tests unitaires (Vitest) */
import { defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config";

export default mergeConfig(
  viteConfig,
  defineConfig({
    // Tests seulement : lecture (texte brut) des profils d'origine dans ../agendo/profils,
    // pour vérifier que les copies de l'application leur sont identiques.
    server: { fs: { allow: [".", "../agendo/profils"] } },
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
        },
      },
    },
  }),
);
