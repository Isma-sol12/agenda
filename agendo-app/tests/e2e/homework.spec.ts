/* =========================================================
   Devoirs — liste (étape 3.4.2) dans le vrai navigateur, à l'heure de
   Genève : cinq groupes, pastille de l'onglet, « Fait » et « Annuler »,
   rechargement, filtres gardés dans l'adresse, hors ligne, passage de
   minuit, deux onglets ouverts en même temps.
   ========================================================= */
import { expect, test, type Page } from "@playwright/test";
import { APP, completeCollegeSetup, insertHomework, readStore } from "./setup";

test.use({ timezoneId: "Europe/Zurich" });

interface StoredHomework {
  text: string;
  doneAt?: string;
}

/** Jeudi 3 décembre 2026 : un devoir par groupe, plus un devoir déjà fait. */
async function openWithHomework(page: Page, time = "2026-12-03T10:00:00+01:00") {
  await page.clock.install({ time: new Date(time) });
  await completeCollegeSetup(page);
  await insertHomework(page, [
    { subject: "maths", text: "Exercices p. 52", dueDate: "2026-12-01" },
    { subject: "francais", text: "Fiche de lecture ch. 3", dueDate: "2026-12-03" },
    { subject: "anglais", text: "Essay « My hero »", dueDate: "2026-12-04" },
    { subject: "maths", text: "Série 3, ex. 1 à 8", dueDate: "2026-12-06", priority: 3 },
    { subject: "histoire", text: "Exposé sur la Révolution", dueDate: "2026-12-14", priority: 1 },
    { subject: "francais", text: "Résumé déjà rendu", dueDate: "2026-12-02", doneAt: "2026-12-02T17:00:00.000Z" },
  ]);
  await page.goto(`${APP}#/homework`);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Devoirs");
}

const sections = (page: Page) => page.getByRole("heading", { level: 2 });
const box = (page: Page, text: string) => page.getByRole("checkbox", { name: `Fait : ${text}` });

test("cinq groupes, pastille ; « Fait », « Annuler », puis fait pour de bon : gardé après rechargement", async ({ page }) => {
  await openWithHomework(page);
  await expect(sections(page)).toHaveText(["En retard", "Aujourd'hui", "Demain · vendredi", "Cette semaine", "Plus tard"]);
  await expect(page.getByText("Résumé déjà rendu", { exact: true })).toHaveCount(0);
  const tab = page.getByRole("link", { name: "Devoirs 2 à rendre aujourd'hui ou en retard" });
  await expect(tab).toContainText("2");

  await box(page, "Fiche de lecture ch. 3").click();
  await expect(page.getByRole("status")).toContainText("« Fiche de lecture ch. 3 » : fait.");
  await expect(page.getByText("Fiche de lecture ch. 3", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Devoirs 1 à rendre aujourd'hui ou en retard" })).toBeVisible();
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(box(page, "Fiche de lecture ch. 3")).not.toBeChecked();
  await expect(page.getByRole("link", { name: "Devoirs 2 à rendre aujourd'hui ou en retard" })).toBeVisible();

  await box(page, "Exercices p. 52").click();
  await expect(page.getByText("Exercices p. 52", { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(sections(page)).toHaveText(["Aujourd'hui", "Demain · vendredi", "Cette semaine", "Plus tard"]);
  const stored = await readStore<StoredHomework>(page, "homework");
  expect(stored.find((h) => h.text === "Exercices p. 52")?.doneAt).toBeDefined();
  expect(stored.find((h) => h.text === "Fiche de lecture ch. 3")?.doneAt).toBeUndefined();
});

test("filtres : statut et matière, gardés dans l'adresse et après rechargement ; « Faits » : remettre à faire", async ({ page }) => {
  await openWithHomework(page);
  await page.getByRole("button", { name: "En retard · 1" }).click();
  await expect(sections(page)).toHaveText(["En retard"]);
  await page.getByRole("button", { name: "Faits" }).click();
  await expect(sections(page)).toHaveText(["Faits"]);
  await page.getByRole("combobox", { name: "Matière" }).selectOption({ label: "Français" });
  await expect(page).toHaveURL(/#\/homework\?status=done&subject=/);
  await page.reload();
  await expect(page.getByRole("button", { name: "Faits" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("combobox", { name: "Matière" })).toHaveValue(/.+/);
  await expect(box(page, "Résumé déjà rendu")).toBeChecked();
  await box(page, "Résumé déjà rendu").click();
  await expect(page.getByRole("status")).toContainText("remis à faire");
  await expect(page.getByRole("heading", { level: 2, name: "Aucun devoir fait" })).toBeVisible();
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(box(page, "Résumé déjà rendu")).toBeChecked();
  const stored = await readStore<StoredHomework>(page, "homework");
  expect(stored.find((h) => h.text === "Résumé déjà rendu")?.doneAt).toBe("2026-12-02T17:00:00.000Z");
});

test("hors ligne : la liste s'affiche et « Fait » est enregistré sur l'appareil", async ({ page, context }) => {
  await openWithHomework(page);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(sections(page).first()).toHaveText("En retard");
  await box(page, "Série 3, ex. 1 à 8").click();
  await expect(page.getByText("Série 3, ex. 1 à 8", { exact: true })).toHaveCount(0);
  await page.reload();
  await page.getByRole("button", { name: "Faits" }).click();
  await expect(box(page, "Série 3, ex. 1 à 8")).toBeChecked();
  await context.setOffline(false);
});

test("minuit : les devoirs changent de groupe et la pastille suit, sans recharger", async ({ page }) => {
  await openWithHomework(page, "2026-12-03T23:59:00+01:00");
  await expect(sections(page)).toHaveText(["En retard", "Aujourd'hui", "Demain · vendredi", "Cette semaine", "Plus tard"]);
  await page.clock.fastForward("02:00");
  await expect(sections(page)).toHaveText(["En retard", "Aujourd'hui", "Cette semaine", "Plus tard"]);
  await expect(page.getByRole("link", { name: "Devoirs 3 à rendre aujourd'hui ou en retard" })).toBeVisible();
});

test("deux onglets : « Fait » dans l'un, l'autre se met à jour seul", async ({ page, context }) => {
  await openWithHomework(page);
  const other = await context.newPage();
  await other.goto(`${APP}#/homework`);
  await expect(other.getByText("Essay « My hero »")).toBeVisible();
  await box(page, "Essay « My hero »").click();
  await expect(other.getByText("Essay « My hero »", { exact: true })).toHaveCount(0);
  await other.close();
});
