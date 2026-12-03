/* =========================================================
   Accessibilité vérifiée automatiquement par axe (WCAG 2.1 A et AA)
   sur la version compilée, au format iPhone : chaque onglet, et les
   états de l'onglet Matières (vide, feuille ouverte, erreur, liste,
   message temporaire), en thème clair et sombre. Toute violation fait
   échouer la CI.
   ========================================================= */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { APP, completeQuickSetup, continueStep } from "./setup";
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

async function expectNoViolations(page: Page, label: string) {
  // Contrastes mesurés sur l'état final, pas au milieu d'une animation d'apparition (feuille, message)
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getTiming().iterations === Infinity));
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const summary = violations.map((v) => `${v.id} (${v.impact ?? "?"}) : ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
  expect(summary, `violations d'accessibilité — ${label}`).toEqual([]);
}

// Thème clair et thème sombre (les contrastes diffèrent)
for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`thème ${colorScheme === "light" ? "clair" : "sombre"}`, () => {
    test.use({ colorScheme });
    for (const [hash, title] of [["#/", "Aujourd'hui"], ["#/schedule", "Horaire"], ["#/homework", "Devoirs"], ["#/grades", "Moyennes"]] as const) {
      test(`onglet ${title}`, async ({ page }) => {
        await completeQuickSetup(page);
        await page.goto(`${APP}${hash}`);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
        await expectNoViolations(page, title);
      });
    }

    test("onglet Matières : vide, feuille d'ajout, erreur, liste, message", async ({ page }) => {
      await completeQuickSetup(page);
      await page.goto(`${APP}#/subjects`);
      await expect(page.getByRole("heading", { name: "Aucune matière pour l'instant" })).toBeVisible();
      await expectNoViolations(page, "Matières vide");

      await page.getByRole("button", { name: "Ajouter une matière" }).click();
      await expect(page.getByRole("dialog", { name: "Nouvelle matière" })).toBeVisible();
      await expectNoViolations(page, "feuille d'ajout");

      await page.getByRole("button", { name: "Enregistrer" }).click();
      await expect(page.getByRole("alert")).toHaveText("Donne un nom à la matière.");
      await expectNoViolations(page, "erreur de saisie");

      await page.getByRole("textbox", { name: "Nom" }).fill("Chimie");
      await page.getByRole("button", { name: "Enregistrer" }).click();
      await expect(page.getByRole("status")).toHaveText(/« Chimie » ajoutée\./);
      await expectNoViolations(page, "liste et message temporaire");
    });

    test("premier lancement : chaque étape, erreurs, carte des règles, matières, personnalisation", async ({ page }) => {
      await page.goto(APP);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Comment t'appelles-tu ?");
      await expectNoViolations(page, "étape prénom");
      await continueStep(page, "Passer");
      await continueStep(page);
      await expect(page.getByRole("alert")).toHaveText("Choisis un canton.");
      await expectNoViolations(page, "étape école, erreur");
      await page.getByRole("combobox", { name: "Canton" }).selectOption("geneve");
      await page.getByRole("radio", { name: "Collège de Genève" }).check();
      await expectNoViolations(page, "étape école, types");
      await continueStep(page);
      await page.getByRole("combobox", { name: "Établissement" }).selectOption("andre-chavanne");
      await page.getByRole("radio", { name: "1re" }).check();
      await expectNoViolations(page, "étape établissement et règles");
      await continueStep(page);
      await continueStep(page);
      await expect(page.getByRole("alert")).toHaveCount(2);
      await expectNoViolations(page, "étape année, erreurs");
      await page.getByLabel("Premier jour").fill("2026-08-24");
      await page.getByLabel("Dernier jour").fill("2027-06-25");
      await continueStep(page);
      await page.getByRole("radio", { name: "2", exact: true }).check();
      await expectNoViolations(page, "étape périodes");
      await continueStep(page);
      await expectNoViolations(page, "étape matières");
      await page.getByRole("button", { name: "Personnaliser Mathématiques" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await expectNoViolations(page, "feuille de personnalisation");
    });

    test("Réglages : résumé et feuilles de modification", async ({ page }) => {
      await completeQuickSetup(page);
      await page.getByRole("link", { name: "Réglages" }).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Réglages");
      await expectNoViolations(page, "Réglages");
      for (const name of ["Modifier le prénom", "Modifier l'école", "Modifier l'année et les périodes", "Ajouter des matières"]) {
        await page.getByRole("button", { name }).click();
        await expect(page.getByRole("dialog")).toBeVisible();
        await expectNoViolations(page, name);
        await page.getByRole("dialog").getByRole("button", { name: "Annuler" }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
      }
    });
  });
}
