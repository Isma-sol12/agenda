/* =========================================================
   Premier lancement et Réglages (étape 3.1) sur la version compilée,
   au format iPhone, avec la vraie IndexedDB : configuration complète,
   persistance, puis corrections sans réinitialiser ni rien perdre.
   ========================================================= */
import { expect, test, type Page } from "@playwright/test";
import { APP, continueStep, countLive, insertGrade } from "./setup";

/** Collège de Genève, André-Chavanne, 1re, deux périodes, matières suggérées. */
async function completeCollegeSetup(page: Page) {
  await page.goto(APP);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Comment t'appelles-tu ?");
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await page.getByRole("textbox", { name: "Prénom (facultatif)" }).fill("Léa");
  await continueStep(page);
  await page.getByRole("combobox", { name: "Canton" }).selectOption("geneve");
  await page.getByRole("radio", { name: "Collège de Genève" }).check();
  await continueStep(page);
  await page.getByRole("combobox", { name: "Établissement" }).selectOption("andre-chavanne");
  await page.getByRole("radio", { name: "1re" }).check();
  await expect(page.getByRole("region", { name: "Ce qu'Agendo sait de ton école" })).toContainText("Règles vérifiées : 10 · à confirmer : 5");
  await continueStep(page);
  await page.getByLabel("Premier jour").fill("2026-08-24");
  await page.getByLabel("Dernier jour").fill("2027-06-25");
  await continueStep(page);
  await page.getByRole("radio", { name: "2", exact: true }).check();
  await continueStep(page);
  await expect(page.getByRole("checkbox", { name: "Mathématiques" })).toBeChecked();
  await continueStep(page, "Terminer · matières : 12");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Matières");
  await expect(page.getByText("12 matière(s)")).toBeVisible();
}

test("premier lancement complet → rechargement : configuré, rien à refaire", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await completeCollegeSetup(page);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Matières");
  await expect(page.getByText("12 matière(s)")).toBeVisible();
  expect(errors, "erreurs JavaScript ou CSP").toEqual([]);
});

test("premier lancement interrompu (rechargement) : on recommence, rien n'a été écrit", async ({ page }) => {
  await page.goto(APP);
  await continueStep(page, "Passer");
  await page.getByRole("combobox", { name: "Canton" }).selectOption("geneve");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Comment t'appelles-tu ?");
  expect(await countLive(page, "profile")).toBe(0);
});

test("Réglages : école, année et périodes modifiées sans perte ; période avec notes protégée", async ({ page }) => {
  await completeCollegeSetup(page);
  const gradeId = await insertGrade(page, 2);
  await page.reload();
  await page.getByRole("link", { name: "Réglages" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Réglages");

  // Prénom effacé (facultatif)
  await page.getByRole("button", { name: "Modifier le prénom" }).click();
  await page.getByRole("dialog").getByRole("textbox", { name: "Prénom (facultatif)" }).fill("");
  await page.getByRole("dialog").getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Non renseigné (facultatif)")).toBeVisible();

  // École : autre établissement et degré
  await page.getByRole("button", { name: "Modifier l'école" }).click();
  await page.getByRole("dialog").getByRole("combobox", { name: "Établissement" }).selectOption("calvin");
  await page.getByRole("dialog").getByRole("radio", { name: "2e" }).check();
  await page.getByRole("dialog").getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText(/Collège Calvin · Collège de Genève · 2e · Genève/)).toBeVisible();

  // Retirer la période 2 (qui a une note) : refusé, rien n'est écrit
  await page.getByRole("button", { name: "Modifier l'année et les périodes" }).click();
  await page.getByRole("dialog").getByRole("radio", { name: "1", exact: true }).check();
  await page.getByRole("dialog").getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveText("Une période qui contient des notes ne peut pas être retirée.");
  await page.getByRole("dialog").getByRole("button", { name: "Annuler" }).click();
  await expect(page.getByText("2026-2027 · périodes : 2")).toBeVisible();

  // Trois périodes : accepté ; la note reste dans sa période
  await page.getByRole("button", { name: "Modifier l'année et les périodes" }).click();
  await page.getByRole("dialog").getByRole("radio", { name: "3", exact: true }).check();
  await page.getByRole("dialog").getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("2026-2027 · périodes : 3")).toBeVisible();

  // Matières ajoutées depuis le catalogue
  await page.getByRole("button", { name: "Ajouter des matières" }).click();
  await page.getByRole("dialog").getByRole("checkbox", { name: "Latin" }).check();
  await page.getByRole("dialog").getByRole("button", { name: "Ajouter · matières : 1" }).click();
  await expect(page.getByText("13 matière(s)")).toBeVisible();

  // Après rechargement : tout est là, aucune matière ni note perdue, pas de premier lancement
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Réglages");
  await expect(page.getByText("13 matière(s)")).toBeVisible();
  expect(await countLive(page, "subjects")).toBe(13);
  expect(await countLive(page, "grades")).toBe(1);
  expect(await countLive(page, "periods")).toBe(3);
  const grade = await page.evaluate(async (id) => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const r = indexedDB.open("agendo");
      r.onsuccess = () => resolve(r.result);
    });
    return new Promise<{ periodId: string } | undefined>((resolve) => {
      const r = db.transaction("grades").objectStore("grades").get(id);
      r.onsuccess = () => resolve(r.result as { periodId: string } | undefined);
    });
  }, gradeId);
  expect(grade?.periodId).toBeDefined();
});
