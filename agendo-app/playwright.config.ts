/* Tests de bout en bout : la version compilée (../app) servie sous /agenda/app/ */
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: "http://localhost:4173",
    trace: "off",
    // En local (environnement de développement), navigateur déjà installé
    ...(process.env.PW_CHROMIUM_PATH ? { launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH } } : {}),
  },
  projects: [{ name: "iphone", use: { ...devices["iPhone 13"], browserName: "chromium" } }],
  webServer: {
    // Petit serveur statique qui reproduit GitHub Pages : ../app servi sous /agenda/app/
    command: "node scripts/serve-pages.mjs",
    url: "http://localhost:4173/agenda/app/",
    reuseExistingServer: !process.env.CI,
  },
});
