/* =========================================================
   Configuration Vite d'Agendo
   - Sources : agendo-app/ · Version compilée : ../app/ (publiée sur GitHub Pages)
   - Chemin public : /agenda/app/ (le dépôt s'appelle « agenda »)
   ========================================================= */
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { readFileSync } from "node:fs";

const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };

const BASE = "/agenda/app/";

/* Politique de sécurité du contenu (CSP), ajoutée uniquement au build :
   en développement, Vite injecte des scripts en ligne qui seraient bloqués. */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

function contentSecurityPolicy(): Plugin {
  return {
    name: "agendo-csp",
    apply: "build",
    transformIndexHtml: (html) =>
      html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
  };
}

/* Fichiers d'accompagnement du dossier compilé ../app/ */
function buildMarkers(): Plugin {
  return {
    name: "agendo-build-markers",
    apply: "build",
    generateBundle() {
      // Jekyll (GitHub Pages) ignore les fichiers commençant par « _ » : on le désactive pour app/ seulement
      this.emitFile({ type: "asset", fileName: ".nojekyll", source: "" });
      this.emitFile({
        type: "asset",
        fileName: "README.txt",
        source:
          "Dossier COMPILÉ d'Agendo, généré par « npm run build » dans agendo-app/.\n" +
          "Ne pas modifier à la main : toute modification se fait dans agendo-app/.\n",
      });
    },
  };
}

export default defineConfig({
  base: BASE,
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [
    react(),
    contentSecurityPolicy(),
    buildMarkers(),
    VitePWA({
      registerType: "prompt", // une mise à jour n'est jamais imposée en pleine utilisation
      injectRegister: false, // enregistrement fait dans src/app/pwa.ts (code empaqueté, compatible CSP)
      includeAssets: ["icons/*.svg", "icons/*.png"],
      manifest: {
        name: "Agendo",
        short_name: "Agendo",
        description: "Ton agenda scolaire, en mieux.",
        lang: "fr",
        start_url: BASE,
        scope: BASE,
        display: "standalone",
        background_color: "#0B0D17",
        theme_color: "#0B0D17",
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,woff2,webmanifest}"],
        navigateFallback: `${BASE}index.html`,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: {
    outDir: "../app",
    emptyOutDir: true, // obligatoire : outDir est hors du dossier du projet
    sourcemap: false,
    rollupOptions: {
      output: {
        // Bibliothèques dans des fichiers séparés : mises en cache indépendamment du code d'Agendo
        // (une mise à jour de l'app ne fait pas retélécharger React, Zod ou Dexie)
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (/node_modules\/(react|react-dom|react-router|scheduler)\//.test(id)) return "react";
          if (id.includes("node_modules/zod/")) return "zod";
          if (id.includes("node_modules/dexie/")) return "dexie";
          return undefined;
        },
      },
    },
  },
});
