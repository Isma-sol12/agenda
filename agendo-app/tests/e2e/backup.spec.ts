/* =========================================================
   Sauvegarde (étape 3.2) sur la version compilée, au format iPhone,
   avec la vraie IndexedDB et de vrais fichiers téléchargés :
   export → modification → restauration (aperçu) → annulation, fichiers
   refusés sans rien modifier, rappel d'export après 30 jours.
   ========================================================= */
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { completeCollegeSetup, completeQuickSetup, countLive, insertGrade, readStore } from "./setup";

type Grade = { id: string; subjectId: string; periodId: string; deletedAt?: string };

async function openBackup(page: Page) {
  await page.getByRole("link", { name: "Réglages" }).click();
  await page.getByRole("link", { name: "Ouvrir la sauvegarde" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sauvegarde");
}

/** Exporte et renvoie le chemin du fichier téléchargé et son contenu. */
async function exportFile(page: Page) {
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exporter mes données" }).click();
  const download = await downloading;
  const path = test.info().outputPath(download.suggestedFilename());
  await download.saveAs(path);
  const bytes = await readFile(path);
  // Le fichier téléchargé, tel quel, redonné au sélecteur (octets : le chemin du dossier de test peut contenir des caractères spéciaux)
  const upload = { name: download.suggestedFilename(), mimeType: "application/json", buffer: bytes };
  return { upload, name: download.suggestedFilename(), json: JSON.parse(bytes.toString("utf8")) as { format: string; formatVersion: number; content: Record<string, Array<{ id: string }>> } };
}

test("export → modification → restauration avec aperçu → annulation : aucune donnée perdue, relations intactes", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await completeCollegeSetup(page);
  const gradeId = await insertGrade(page, 1);
  const [original] = await readStore<Grade>(page, "grades");
  await openBackup(page);

  const exported = await exportFile(page);
  expect(exported.name).toMatch(/^agendo-\d{4}-\d{2}-\d{2}\.json$/);
  expect(exported.json).toMatchObject({ format: "agendo-backup", formatVersion: 2 });
  expect(exported.json.content["grades"]?.map((g) => g.id)).toEqual([gradeId]);
  expect(exported.json.content["subjects"]).toHaveLength(12);
  expect(exported.json.content["periods"]).toHaveLength(2);
  await expect(page.getByText(/^Le \d\d\.\d\d\.\d{4} à \d\d:\d\d$/)).toBeVisible();

  // Modification après l'export : une deuxième note
  await insertGrade(page, 2);
  expect(await countLive(page, "grades")).toBe(2);

  await page.locator('input[type="file"]').setInputFiles(exported.upload);
  const sheet = page.getByRole("dialog", { name: "Avant de restaurer" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText(/^Données de : Léa · /)).toBeVisible();
  await expect(sheet.getByRole("row", { name: "Notes 1 2" })).toBeVisible();
  await expect(sheet.getByRole("row", { name: "Matières 12 12" })).toBeVisible();
  await expect(sheet.getByText(/Une copie de sécurité est faite avant/)).toBeVisible();
  await sheet.getByRole("button", { name: "Remplacer mes données" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("status")).toContainText("Sauvegarde restaurée.");

  // Les données du fichier sont revenues, avec leurs relations
  const restored = await readStore<Grade>(page, "grades");
  expect(restored).toEqual([original]);
  const periods = await readStore<{ id: string }>(page, "periods");
  const subjects = await readStore<{ id: string }>(page, "subjects");
  expect(periods.map((p) => p.id)).toContain(original?.periodId);
  expect(subjects.map((s) => s.id)).toContain(original?.subjectId);
  await expect(page.getByText("avant une restauration de fichier")).toBeVisible();

  // Message « Sauvegarde restaurée » encore affiché : il ne cache jamais les boutons d'une confirmation
  await expect(page.getByRole("status")).toContainText("Sauvegarde restaurée.");
  await page.getByRole("button", { name: /^Remettre ces données : copie du/ }).click();
  const layers = await page.evaluate(() => {
    const z = (el: Element | null | undefined) => Number(el === null || el === undefined ? Number.NaN : getComputedStyle(el).zIndex);
    return { sheet: z(document.querySelector('[role="alertdialog"]')?.parentElement), toast: z(document.querySelector('[role="status"]')) };
  });
  expect(layers.sheet, "la feuille passe au-dessus du message temporaire").toBeGreaterThan(layers.toast);
  await page.getByRole("alertdialog").getByRole("button", { name: "Annuler" }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);

  // Annuler : la deuxième note revient
  await page.getByRole("region", { name: "Restauration terminée" }).getByRole("button", { name: "Annuler la restauration" }).click();
  await expect(page.getByRole("status")).toContainText("Restauration annulée");
  expect(await countLive(page, "grades")).toBe(2);

  // Persistance après rechargement
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sauvegarde");
  expect(await countLive(page, "grades")).toBe(2);
  await expect(page.getByText("avant le retour à une copie")).toBeVisible();
  expect(errors).toEqual([]);
});

test("fichiers abîmé, incomplet ou d'une version plus récente : refusés, rien n'est modifié", async ({ page }) => {
  await completeCollegeSetup(page);
  await insertGrade(page, 1);
  await openBackup(page);
  const exported = await exportFile(page);
  const before = { grades: await readStore(page, "grades"), subjects: await readStore(page, "subjects") };
  const input = page.locator('input[type="file"]');
  const text = JSON.stringify(exported.json);

  await input.setInputFiles({ name: "coupe.json", mimeType: "application/json", buffer: Buffer.from(text.slice(0, text.length / 2)) });
  await expect(page.getByRole("alert")).toHaveText("Ce fichier est abîmé ou n'est pas une sauvegarde Agendo. Rien n'a été modifié.");

  const incomplete = structuredClone(exported.json);
  delete incomplete.content["grades"];
  await input.setInputFiles({ name: "incomplet.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(incomplete)) });
  await expect(page.getByRole("alert")).toContainText("Le fichier contient des données invalides");

  await input.setInputFiles({ name: "futur.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ ...exported.json, formatVersion: 3 })) });
  await expect(page.getByRole("alert")).toContainText("version plus récente d'Agendo");
  // Ancien fichier (format 1, avant les compléments de l'étape 3.3) : toujours accepté
  await input.setInputFiles({ name: "ancien.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ ...exported.json, formatVersion: 1 })) });
  await expect(page.getByRole("dialog").getByText("Format de sauvegarde : version 1")).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Annuler" }).click();

  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect({ grades: await readStore(page, "grades"), subjects: await readStore(page, "subjects") }).toEqual(before);
  await expect(page.getByText("Aucune copie pour l'instant.")).toBeVisible();
});

test("rappel d'export : rien le premier mois, rappel après 30 jours, plus rien juste après un export", async ({ page }) => {
  await completeQuickSetup(page);
  await page.getByRole("button", { name: "Ajouter une matière" }).click();
  await page.getByRole("textbox", { name: "Nom" }).fill("Chimie");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByRole("region", { name: "Rappel de sauvegarde" })).toHaveCount(0);

  await page.clock.install({ time: new Date(Date.now() + 31 * 86_400_000) });
  await page.reload();
  const reminder = page.getByRole("region", { name: "Rappel de sauvegarde" });
  await expect(reminder).toContainText("Tu n'as encore jamais exporté tes données.");
  await reminder.getByRole("link", { name: "Exporter maintenant" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sauvegarde");
  await expect(reminder).toHaveCount(0);
  await exportFile(page);
  await page.getByRole("link", { name: "Retour aux réglages" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Réglages");
  await expect(reminder).toHaveCount(0);
});
