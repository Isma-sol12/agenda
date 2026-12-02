/* =========================================================
   Vérifie la version compilée (../app) telle que GitHub Pages la servira,
   sous /agenda/app/ : affichage, ressources, manifest, CSP et hors ligne.
   ========================================================= */
import { expect, test } from "@playwright/test";

const APP = "/agenda/app/";

test("l'app s'affiche sous /agenda/app/ sans erreur ni ressource manquante", async ({ page }) => {
  const erreurs: string[] = [];
  const echecs: string[] = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") erreurs.push(m.text()); });
  page.on("response", (r) => { if (r.status() >= 400) echecs.push(`${r.status()} ${r.url()}`); });

  await page.goto(APP);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Aujourd'hui");
  await expect(page.getByRole("navigation", { name: "Navigation principale" }).getByRole("link")).toHaveCount(5);

  // Toutes les ressources sont chargées depuis /agenda/app/ (aucun service externe)
  const ressources = await page.evaluate(() => performance.getEntriesByType("resource").map((r) => r.name));
  for (const url of ressources) expect(new URL(url).pathname.startsWith(APP), url).toBe(true);

  expect(erreurs, "erreurs JavaScript ou CSP").toEqual([]);
  expect(echecs, "ressources introuvables").toEqual([]);
});

test("la navigation par onglets fonctionne (routes #/…)", async ({ page }) => {
  await page.goto(APP);
  await page.getByRole("link", { name: "Moyennes" }).click();
  await expect(page).toHaveURL(/#\/grades$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Moyennes");
});

test("le manifest PWA est valide pour /agenda/app/", async ({ page, request }) => {
  await page.goto(APP);
  const href = (await page.locator('link[rel="manifest"]').getAttribute("href")) ?? "";
  expect(href).not.toBe("");
  const manifestUrl = new URL(href, page.url());
  const manifest = await (await request.get(manifestUrl.toString())).json();
  expect(manifest.name).toBe("Agendo");
  expect(manifest.start_url).toBe(APP);
  expect(manifest.scope).toBe(APP);
  for (const icon of manifest.icons) {
    expect((await request.get(new URL(icon.src, manifestUrl).toString())).status(), icon.src).toBe(200);
  }
});

test("une politique de sécurité du contenu (CSP) est présente", async ({ page }) => {
  await page.goto(APP);
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute("content");
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("object-src 'none'");
});

test("l'app fonctionne hors ligne après une première visite", async ({ page, context }) => {
  await page.goto(APP);
  // Attend que le service worker soit actif et contrôle la page
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.scope);
  expect(new URL(scope ?? "http://x/").pathname).toBe(APP);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Aujourd'hui");
  await page.getByRole("link", { name: "Devoirs" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Devoirs");
});
