/* =========================================================
   Onglet Matières sur la version compilée (format iPhone) :
   ajout → rechargement → toujours là, y compris hors ligne.
   Chaque test a son propre navigateur vierge (IndexedDB réelle).
   ========================================================= */
import { expect, test, type Page } from "@playwright/test";
import { APP, completeQuickSetup } from "./setup";

/** Premier lancement terminé (sans matière), puis l'onglet Matières. */
async function openSubjects(page: Page) {
  await completeQuickSetup(page);
  await page.goto(`${APP}#/subjects`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Matières");
}

async function addSubject(page: Page, name: string, icon = "🧪") {
  await page.getByRole("button", { name: "Ajouter une matière" }).click();
  await page.getByRole("textbox", { name: "Nom" }).fill(name);
  await page.getByRole("radio", { name: icon }).check();
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByRole("status")).toHaveText(`« ${name} » ajoutée.`);
}

const subjectList = (page: Page) => page.getByRole("list", { name: "Matières" });

test("première visite : liste vide expliquée, sans erreur", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await openSubjects(page);
  await expect(page.getByRole("heading", { name: "Aucune matière pour l'instant" })).toBeVisible();
  expect(errors, "erreurs JavaScript ou CSP").toEqual([]);
});

test("ajout d'une matière → rechargement → toujours là", async ({ page }) => {
  await openSubjects(page);
  await addSubject(page, "Chimie organique");
  await expect(subjectList(page).getByText("Chimie organique")).toBeVisible();

  await page.reload();
  await expect(subjectList(page).getByText("Chimie organique")).toBeVisible();
  await expect(page.getByText("1 matière(s)")).toBeVisible();

  // Navigation vers un autre onglet puis retour : toujours là
  await page.getByRole("link", { name: "Devoirs" }).click();
  await page.getByRole("link", { name: "Matières" }).click();
  await expect(subjectList(page).getByText("Chimie organique")).toBeVisible();
});

test("nom vide refusé ; rien n'est enregistré", async ({ page }) => {
  await openSubjects(page);
  await page.getByRole("button", { name: "Ajouter une matière" }).click();
  await page.getByRole("textbox", { name: "Nom" }).fill("   ");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByRole("alert")).toHaveText("Donne un nom à la matière.");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Aucune matière pour l'instant" })).toBeVisible();
});

test("hors ligne : ajout, rechargement, tout reste sur l'appareil", async ({ page, context }) => {
  await openSubjects(page);
  await addSubject(page, "Physique", "⚛️");
  // Service worker actif : l'app se recharge sans réseau
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(subjectList(page).getByText("Physique")).toBeVisible();
  await addSubject(page, "Histoire", "🏛️");
  await page.reload();
  await expect(subjectList(page).getByText("Physique")).toBeVisible();
  await expect(subjectList(page).getByText("Histoire")).toBeVisible();
  await context.setOffline(false);
});

test("couleurs Néon : la carte prend la couleur choisie", async ({ page }) => {
  await openSubjects(page);
  await page.getByRole("button", { name: "Ajouter une matière" }).click();
  await page.getByRole("textbox", { name: "Nom" }).fill("Maths");
  await page.getByRole("radio", { name: "Cyan" }).check();
  await page.getByRole("button", { name: "Enregistrer" }).click();
  const card = subjectList(page).getByRole("listitem").filter({ hasText: "Maths" });
  await expect(card).toBeVisible();
  expect(await card.evaluate((el) => getComputedStyle(el).getPropertyValue("--c").trim())).toBe("#22D3EE");
});
