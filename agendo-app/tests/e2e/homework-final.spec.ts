/* =========================================================
   Étape Devoirs, vérification finale (3.4.5) dans le vrai navigateur, au
   format téléphone, à l'heure de Genève : un parcours complet de l'élève,
   uniquement par l'interface, qui enchaîne les sous-étapes 3.4.1 à 3.4.4
   (régressions entre elles), puis la sauvegarde et la restauration de ces
   devoirs (liens, « fait », priorités, dates) ; et la fiche d'un cours
   hors ligne, gardée après rechargement.
   ========================================================= */
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { addCourse, APP, completeCollegeSetup, readStore } from "./setup";

test.use({ timezoneId: "Europe/Zurich" });

interface StoredHomework {
  id: string;
  text: string;
  subjectId: string;
  courseId?: string;
  dueDate: string;
  priority: number;
  doneAt?: string;
  deletedAt?: string;
}
interface StoredCourse {
  id: string;
  subjectId: string;
  deletedAt?: string;
}

const MATHS = /^Mathématiques\b.*, mardi 1 déc\.$/;
const sections = (page: Page) => page.getByRole("heading", { level: 2 });
const live = async (page: Page) => (await readStore<StoredHomework>(page, "homework")).filter((h) => h.deletedAt === undefined);
/** Ce qui compte pour l'élève, sans les champs de suivi. */
const business = (list: StoredHomework[]) =>
  list.map(({ id, text, subjectId, courseId, dueDate, priority, doneAt }) => ({ id, text, subjectId, courseId, dueDate, priority, doneAt })).sort((a, b) => a.id.localeCompare(b.id));

async function newHomework(page: Page, values: { subject?: RegExp; text: string; due: RegExp; priority?: "Haute" | "Basse" }) {
  const form = page.getByRole("dialog", { name: "Nouveau devoir" });
  if (values.subject !== undefined) await form.getByRole("radio", { name: values.subject }).click();
  await form.getByRole("textbox", { name: "À faire" }).fill(values.text);
  await form.getByRole("radio", { name: values.due }).click();
  if (values.priority !== undefined) await form.getByRole("radio", { name: values.priority }).click();
  await form.getByRole("button", { name: "Ajouter le devoir" }).click();
  await expect(form).toHaveCount(0);
}

/** Réglages (depuis l'onglet Matières) puis Sauvegarde. */
async function openBackup(page: Page) {
  await page.getByRole("link", { name: "Matières" }).click();
  await page.getByRole("link", { name: "Réglages" }).click();
  await page.getByRole("link", { name: "Ouvrir la sauvegarde" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sauvegarde");
}

async function openDetail(page: Page) {
  await page.getByRole("button", { name: MATHS }).click();
  const sheet = page.getByRole("dialog", { name: "Mathématiques" });
  return { sheet, section: sheet.getByRole("region", { name: "Devoirs pour ce cours" }) };
}

test("parcours complet : horaire, devoirs (ajout, groupes, priorités, retard, filtres, fait, modification, suppression), liens ; sauvegarde et restauration", async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // Mardi 1er décembre 2026, 8h00
  await page.clock.install({ time: new Date("2026-12-01T08:00:00+01:00") });
  await completeCollegeSetup(page);

  // Horaire (3.3) : deux cours
  await page.getByRole("link", { name: "Horaire" }).click();
  await addCourse(page, { subject: "📐 Mathématiques", day: "mardi", from: "H3", to: "H4", room: "D305" });
  await addCourse(page, { subject: "📖 Français", day: "jeudi", from: "H1", to: "H2" });

  // Onglet Devoirs (3.4.2, 3.4.3) : ajout par la feuille, « Prochain cours » tiré de l'horaire
  await page.getByRole("link", { name: /^Devoirs/ }).click();
  await page.getByRole("button", { name: "Ajouter un devoir" }).click();
  await newHomework(page, { subject: /Français/, text: "Fiche de lecture", due: /^Prochain cours/, priority: "Haute" });
  await page.getByRole("button", { name: "Ajouter un devoir" }).click();
  await newHomework(page, { subject: /Anglais/, text: "Vocabulaire", due: /^Demain/, priority: "Basse" });

  // Fiche du cours (3.4.4) : devoir lié, pour aujourd'hui (« Autre » date)
  await page.getByRole("link", { name: "Horaire" }).click();
  let { sheet, section } = await openDetail(page);
  await section.getByRole("button", { name: "Ajouter un devoir pour ce cours" }).click();
  const linkedForm = page.getByRole("dialog", { name: "Nouveau devoir" });
  await linkedForm.getByRole("textbox", { name: "À faire" }).fill("Série 3, ex. 1 à 8");
  await linkedForm.getByRole("radio", { name: /^Autre/ }).click();
  await linkedForm.getByRole("textbox", { name: "Date limite" }).fill("01.12.2026");
  await linkedForm.getByRole("button", { name: "Ajouter le devoir" }).click();
  await expect(section.getByText("« Série 3, ex. 1 à 8 » ajouté.")).toBeVisible();
  await expect(section.getByRole("listitem")).toHaveCount(1);
  await sheet.getByRole("button", { name: "Fermer", exact: true }).click();

  // Groupes, priorités, dates limites, pastille de l'onglet
  await page.getByRole("link", { name: /^Devoirs/ }).click();
  await expect(sections(page)).toHaveText(["Aujourd'hui", "Demain · mercredi", "Cette semaine"]);
  await expect(page.getByRole("link", { name: "Devoirs 1 à rendre aujourd'hui ou en retard" })).toBeVisible();
  const fiche = page.getByRole("listitem").filter({ hasText: "Fiche de lecture" });
  await expect(fiche).toContainText("Je");
  await expect(fiche.getByText("Priorité haute")).toBeAttached();
  await expect(page.getByRole("listitem").filter({ hasText: "Vocabulaire" }).getByText("Priorité basse")).toBeAttached();

  // Date passée : acceptée avec avertissement, classée « En retard »
  await page.getByRole("button", { name: /^Modifier : Vocabulaire/ }).click();
  const edit = page.getByRole("dialog", { name: "Modifier le devoir" });
  await edit.getByRole("radio", { name: /^Autre/ }).click();
  await edit.getByRole("textbox", { name: "Date limite" }).fill("30.11.2026");
  await expect(edit.getByText("Cette date est déjà passée")).toBeVisible();
  await edit.getByRole("button", { name: "Enregistrer" }).click();
  await expect(sections(page)).toHaveText(["En retard", "Aujourd'hui", "Cette semaine"]);
  await expect(page.getByRole("link", { name: "Devoirs 2 à rendre aujourd'hui ou en retard" })).toBeVisible();

  // « Fait » et « Annuler », puis fait pour de bon
  await page.getByRole("checkbox", { name: "Fait : Vocabulaire" }).click();
  await expect(page.getByRole("status")).toContainText("« Vocabulaire » : fait.");
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(page.getByRole("checkbox", { name: "Fait : Vocabulaire" })).not.toBeChecked();
  await page.getByRole("checkbox", { name: "Fait : Vocabulaire" }).click();
  await expect(page.getByText("Vocabulaire", { exact: true })).toHaveCount(0);

  // Filtres : statut et matière
  await page.getByRole("button", { name: "Faits" }).click();
  await expect(page.getByRole("checkbox", { name: "Fait : Vocabulaire" })).toBeChecked();
  await page.getByRole("button", { name: "À faire" }).click();
  // Comme l'élève : le choix suivant après l'affichage du premier (l'adresse change à l'image suivante)
  await expect(page.getByRole("button", { name: "À faire" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("combobox", { name: "Matière" }).selectOption({ label: "Mathématiques" });
  await expect(page.getByRole("listitem")).toHaveCount(1);
  await expect(page).toHaveURL(/subject=/);
  await page.getByRole("combobox", { name: "Matière" }).selectOption({ label: "Toutes les matières" });

  // Suppression puis « Annuler » : le devoir lié revient AVEC son lien
  await page.getByRole("button", { name: /^Modifier : Série 3/ }).click();
  await expect(page.getByRole("dialog", { name: "Modifier le devoir" }).getByText(/^Lié au cours du mardi /)).toBeVisible();
  await page.getByRole("dialog", { name: "Modifier le devoir" }).getByRole("button", { name: "Supprimer le devoir" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Supprimer" }).click();
  await expect(page.getByRole("status")).toContainText("supprimé.");
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(page.getByText("Série 3, ex. 1 à 8", { exact: true })).toBeVisible();

  // Rechargement : tout est là
  await page.reload();
  await expect(sections(page)).toHaveText(["Aujourd'hui", "Cette semaine"]);
  const course = (await readStore<StoredCourse>(page, "courses")).find((c) => c.deletedAt === undefined && (c as { weekday?: number }).weekday === 2);
  const saved = await live(page);
  expect(saved).toHaveLength(3);
  expect(saved.find((h) => h.text === "Série 3, ex. 1 à 8")).toMatchObject({ courseId: course?.id, dueDate: "2026-12-01", priority: 2 });
  expect(saved.find((h) => h.text === "Fiche de lecture")).toMatchObject({ dueDate: "2026-12-03", priority: 3 });
  expect(saved.find((h) => h.text === "Vocabulaire")).toMatchObject({ dueDate: "2026-11-30", priority: 1, doneAt: expect.any(String) as unknown as string });

  // Sauvegarde : export
  await openBackup(page);
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exporter mes données" }).click();
  const download = await downloading;
  const path = test.info().outputPath(download.suggestedFilename());
  await download.saveAs(path);
  const bytes = await readFile(path);
  const exported = JSON.parse(bytes.toString("utf8")) as { content: { homework: StoredHomework[] } };
  expect(business(exported.content.homework.filter((h) => h.deletedAt === undefined))).toEqual(business(saved));

  // Changements après l'export : lien retiré (matière du cours changée), devoir supprimé, « fait » retiré
  await page.getByRole("link", { name: "Horaire" }).click();
  ({ sheet } = await openDetail(page));
  await sheet.getByRole("button", { name: "Modifier le cours" }).click();
  const courseForm = page.getByRole("form", { name: "Modifier le cours" });
  await courseForm.getByRole("combobox", { name: "Matière" }).selectOption({ label: "🎵 Musique" });
  await courseForm.getByRole("button", { name: "Enregistrer" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Changer la matière" }).click();
  await expect(page.getByRole("status")).toContainText("Liens retirés : 1.");
  await page.getByRole("link", { name: /^Devoirs/ }).click();
  await page.getByRole("button", { name: /^Modifier : Fiche de lecture/ }).click();
  await page.getByRole("dialog", { name: "Modifier le devoir" }).getByRole("button", { name: "Supprimer le devoir" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Supprimer" }).click();
  await expect(page.getByText("Fiche de lecture", { exact: true })).toHaveCount(0);
  const changed = business(await live(page));
  expect(changed).toHaveLength(2);

  // Restauration du fichier : devoirs, liens, « fait », priorités et dates reviennent exactement
  await openBackup(page);
  await page.locator('input[type="file"]').setInputFiles({ name: download.suggestedFilename(), mimeType: "application/json", buffer: bytes });
  const preview = page.getByRole("dialog", { name: "Avant de restaurer" });
  await expect(preview.getByRole("row", { name: "Devoirs 3 2" })).toBeVisible();
  await preview.getByRole("button", { name: "Remplacer mes données" }).click();
  await expect(page.getByRole("status")).toContainText("Sauvegarde restaurée.");
  expect(business(await live(page))).toEqual(business(saved));
  await page.getByRole("link", { name: "Horaire" }).click();
  ({ section } = await openDetail(page));
  await expect(section.getByRole("listitem")).toHaveCount(1);
  await expect(section).toContainText("Série 3, ex. 1 à 8");
  await page.getByRole("dialog", { name: "Mathématiques" }).getByRole("button", { name: "Fermer", exact: true }).click();

  // Copie de sécurité faite avant la restauration, gardée après avoir quitté la page : les changements
  // faits après l'export reviennent
  await openBackup(page);
  await page.getByRole("listitem").filter({ hasText: "avant une restauration de fichier" }).getByRole("button", { name: /^Remettre ces données : copie du/ }).click();
  const confirm = page.getByRole("alertdialog", { name: "Remettre cette copie ?" });
  await confirm.getByRole("button", { name: "Remettre ces données" }).click();
  await expect(page.getByRole("status")).toContainText("Copie remise en place.");
  expect(business(await live(page))).toEqual(changed);
  await page.reload();
  expect(business(await live(page))).toEqual(changed);
  expect(errors).toEqual([]);
});

test("hors ligne : fiche du cours (ajout lié, « Fait », suppression du cours puis « Annuler », matière changée puis « Annuler ») gardée après rechargement", async ({ page, context }) => {
  test.setTimeout(90_000);
  await page.clock.install({ time: new Date("2026-12-01T08:00:00+01:00") });
  await completeCollegeSetup(page);
  await page.goto(`${APP}#/schedule`);
  await addCourse(page, { subject: "📐 Mathématiques", day: "mardi", from: "H3", to: "H4" });
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();

  let { sheet, section } = await openDetail(page);
  for (const text of ["Hors ligne 1", "Hors ligne 2"]) {
    await section.getByRole("button", { name: "Ajouter un devoir pour ce cours" }).click();
    await newHomework(page, { text, due: /^Demain/ });
    await expect(section.getByText(`« ${text} » ajouté.`)).toBeVisible();
  }
  await section.getByRole("checkbox", { name: "Fait : Hors ligne 2" }).click();
  await expect(section.getByText("« Hors ligne 2 » : fait.")).toBeVisible();
  await expect(section.getByRole("listitem")).toHaveCount(1);

  // Suppression du cours puis « Annuler » : le lien revient
  await sheet.getByRole("button", { name: "Supprimer le cours" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Supprimer" }).click();
  await page.getByRole("button", { name: "Annuler" }).tap();
  await expect(page.getByRole("button", { name: MATHS })).toBeVisible();
  const course = (await readStore<StoredCourse>(page, "courses"))[0];
  await expect.poll(async () => (await live(page)).filter((h) => h.courseId === course?.id).length).toBe(2);

  // Matière changée puis « Annuler » : matière et liens reviennent
  ({ sheet } = await openDetail(page));
  await sheet.getByRole("button", { name: "Modifier le cours" }).click();
  const form = page.getByRole("form", { name: "Modifier le cours" });
  await form.getByRole("combobox", { name: "Matière" }).selectOption({ label: "📖 Français" });
  await form.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("Devoirs liés à ce cours : 2.");
  await page.getByRole("alertdialog").getByRole("button", { name: "Changer la matière" }).click();
  await expect(page.getByRole("status")).toContainText("Liens retirés : 2.");
  await page.getByRole("button", { name: "Annuler" }).tap();
  await expect(page.getByRole("status")).toContainText("Modification annulée. Liens rétablis : 2.");

  await page.reload();
  ({ section } = await openDetail(page));
  await expect(section.getByRole("listitem")).toHaveCount(1);
  await expect(section).toContainText("Hors ligne 1");
  const stored = await live(page);
  expect(stored.map((h) => [h.text, h.courseId === course?.id, h.doneAt !== undefined]).sort()).toEqual([["Hors ligne 1", true, false], ["Hors ligne 2", true, true]]);
  expect((await readStore<StoredCourse>(page, "courses"))[0]?.subjectId).toBe(course?.subjectId);
  await context.setOffline(false);
});
