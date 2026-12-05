/* =========================================================
   Devoirs et horaire (étape 3.4.4b) dans le vrai navigateur, au format
   téléphone, à l'heure de Genève : « Devoirs pour ce cours » dans la
   fiche (sans doublon), ajout lié au cours, « Fait » et « Annuler »
   (dans la fiche, touchable : rien ne le recouvre),
   rechargement, modification et suppression (« Annuler ») depuis la fiche,
   feuille d'un devoir lié depuis l'onglet Devoirs,
   changement de matière d'un cours (avertissement, « Annuler » qui rétablit
   les liens), suppression du cours
   puis « Annuler » (le lien revient).
   ========================================================= */
import { expect, test, type Page } from "@playwright/test";
import { addCourse, APP, completeCollegeSetup, insertHomework, readStore } from "./setup";

test.use({ timezoneId: "Europe/Zurich" });

interface StoredHomework {
  id: string;
  text: string;
  subjectId: string;
  courseId?: string;
  dueDate: string;
  doneAt?: string;
  deletedAt?: string;
}
interface StoredCourse {
  id: string;
  subjectId: string;
}

const MATHS = /^Mathématiques\b.*, mardi 1 déc\.$/;

/** Mardi 1er décembre 2026, 8h00 : un cours de maths le mardi (H3–H4) et un devoir de maths pour ce jour, sans lien. */
async function openSchedule(page: Page) {
  await page.clock.install({ time: new Date("2026-12-01T08:00:00+01:00") });
  await completeCollegeSetup(page);
  await insertHomework(page, [
    { subject: "maths", text: "Série 3, ex. 1 à 8", dueDate: "2026-12-01", priority: 3 },
    { subject: "francais", text: "Fiche de lecture", dueDate: "2026-12-01" },
  ]);
  await page.goto(`${APP}#/schedule`);
  await page.reload();
  await addCourse(page, { subject: "📐 Mathématiques", day: "mardi", from: "H3", to: "H4", room: "D305" });
}

async function openDetail(page: Page) {
  await page.getByRole("button", { name: MATHS }).click();
  const sheet = page.getByRole("dialog", { name: "Mathématiques" });
  return { sheet, section: sheet.getByRole("region", { name: "Devoirs pour ce cours" }) };
}

const live = async (page: Page) => (await readStore<StoredHomework>(page, "homework")).filter((h) => h.deletedAt === undefined);

/** Aucun défilement horizontal de la page (largeur du téléphone). */
async function expectNoHorizontalScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
}

test("fiche du cours : devoir du jour une fois ; ajout lié au cours ; « Fait » puis « Annuler » ; gardé après rechargement", async ({ page }) => {
  await openSchedule(page);
  let { sheet, section } = await openDetail(page);
  await expect(section.getByRole("listitem")).toHaveCount(1);
  await expect(section.getByRole("listitem")).toContainText("Série 3, ex. 1 à 8");
  await expect(section).not.toContainText("Fiche de lecture");
  // Zone tactile du « ＋ » : au moins 44 px ; pas de défilement horizontal
  const add = section.getByRole("button", { name: "Ajouter un devoir pour ce cours" });
  const size = await add.boundingBox();
  expect(Math.min(size?.width ?? 0, size?.height ?? 0)).toBeGreaterThanOrEqual(44);
  await expectNoHorizontalScroll(page);

  await add.click();
  const form = page.getByRole("dialog", { name: "Nouveau devoir" });
  await expect(form.getByRole("radio", { name: /Mathématiques/ })).toBeChecked();
  await expect(form.getByText(/^Lié au cours du mardi /)).toBeVisible();
  await form.getByRole("textbox", { name: "À faire" }).fill("Relire le chapitre 4");
  await form.getByRole("radio", { name: /^Demain/ }).click();
  await form.getByRole("button", { name: "Ajouter le devoir" }).click();
  // Message DANS la fiche : visible et non recouvert (le message temporaire de l'app serait derrière la feuille)
  await expect(section.getByText("« Relire le chapitre 4 » ajouté.")).toBeVisible();
  // Retour à la fiche, qui montre le nouveau devoir
  await expect(section.getByRole("listitem")).toHaveCount(2);
  await expect(section).toContainText("Relire le chapitre 4");
  const course = (await readStore<StoredCourse>(page, "courses"))[0];
  const added = (await live(page)).find((h) => h.text === "Relire le chapitre 4");
  expect(added?.courseId).toBe(course?.id);
  expect(added?.dueDate).toBe("2026-12-02");

  await section.getByRole("checkbox", { name: "Fait : Série 3, ex. 1 à 8" }).click();
  await expect(section.getByText("« Série 3, ex. 1 à 8 » : fait.")).toBeVisible();
  await expect(section.getByRole("listitem")).toHaveCount(1);
  // Un vrai toucher (Playwright vérifie que rien ne recouvre le bouton)
  await section.getByRole("button", { name: "Annuler" }).tap();
  await expect(section.getByRole("listitem")).toHaveCount(2);

  await page.reload();
  ({ sheet, section } = await openDetail(page));
  await expect(section.getByRole("listitem")).toHaveCount(2);
  await expect(sheet.getByRole("link", { name: "Tous les devoirs de Mathématiques" })).toBeVisible();
  await sheet.getByRole("link", { name: "Tous les devoirs de Mathématiques" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Devoirs");
  await expect(page.getByRole("combobox", { name: "Matière" })).toHaveValue(course?.subjectId ?? "");
  await expect(page.getByText("Fiche de lecture", { exact: true })).toHaveCount(0);
});

test("modifier depuis la fiche : le cours est indiqué ; autre matière : prévenu, lien retiré ; onglet Devoirs : idem", async ({ page }) => {
  await openSchedule(page);
  let { section } = await openDetail(page);
  await section.getByRole("button", { name: "Ajouter un devoir pour ce cours" }).click();
  let form = page.getByRole("dialog", { name: "Nouveau devoir" });
  await form.getByRole("textbox", { name: "À faire" }).fill("Exercices 4 à 7");
  await form.getByRole("radio", { name: /^Demain/ }).click();
  await form.getByRole("button", { name: "Ajouter le devoir" }).click();
  await expect(section.getByRole("listitem")).toHaveCount(2);

  // Depuis l'onglet Devoirs : la feuille du devoir lié indique son cours
  await page.getByRole("dialog", { name: "Mathématiques" }).getByRole("button", { name: "Fermer", exact: true }).click();
  await page.getByRole("link", { name: /^Devoirs/ }).click();
  await page.getByRole("button", { name: /Exercices 4 à 7/ }).click();
  form = page.getByRole("dialog", { name: "Modifier le devoir" });
  await expect(form.getByText(/^Lié au cours du mardi /)).toBeVisible();
  await form.getByRole("button", { name: "Annuler" }).click();

  // Depuis la fiche : autre matière → avertissement, puis lien retiré
  await page.getByRole("link", { name: "Horaire" }).click();
  ({ section } = await openDetail(page));
  await section.getByRole("button", { name: /Exercices 4 à 7/ }).click();
  form = page.getByRole("dialog", { name: "Modifier le devoir" });
  await form.getByRole("radio", { name: /Français/ }).click();
  await expect(form.getByText(/le devoir ne sera plus lié à ce cours/)).toBeVisible();
  await expectNoHorizontalScroll(page);
  await form.getByRole("button", { name: "Enregistrer" }).click();
  await expect(section.getByText("« Exercices 4 à 7 » modifié.")).toBeVisible();
  await expect(section.getByRole("listitem")).toHaveCount(1);
  const edited = (await live(page)).find((h) => h.text === "Exercices 4 à 7");
  expect(edited?.courseId).toBeUndefined();

  // Supprimer depuis la fiche, puis « Annuler » dans la fiche : le devoir revient
  await section.getByRole("button", { name: /Série 3, ex. 1 à 8/ }).click();
  await page.getByRole("dialog", { name: "Modifier le devoir" }).getByRole("button", { name: "Supprimer le devoir" }).click();
  await page.getByRole("alertdialog", { name: "Supprimer ce devoir ?" }).getByRole("button", { name: "Supprimer" }).click();
  await expect(section.getByText("« Série 3, ex. 1 à 8 » supprimé.")).toBeVisible();
  await expect(section.getByRole("listitem")).toHaveCount(0);
  await section.getByRole("button", { name: "Annuler" }).tap();
  await expect(section.getByRole("listitem")).toHaveCount(1);
  expect((await live(page)).some((h) => h.text === "Série 3, ex. 1 à 8")).toBe(true);
});

test("cours : changement de matière prévenu puis confirmé (liens retirés) ; suppression puis « Annuler » : le lien revient", async ({ page }) => {
  await openSchedule(page);
  let { sheet, section } = await openDetail(page);
  await section.getByRole("button", { name: "Ajouter un devoir pour ce cours" }).click();
  const form = page.getByRole("dialog", { name: "Nouveau devoir" });
  await form.getByRole("textbox", { name: "À faire" }).fill("Exercices 4 à 7");
  await form.getByRole("radio", { name: /^Demain/ }).click();
  await form.getByRole("button", { name: "Ajouter le devoir" }).click();
  await expect(section.getByRole("listitem")).toHaveCount(2);

  // Suppression du cours, puis « Annuler » : le devoir reste, puis retrouve son lien
  await sheet.getByRole("button", { name: "Supprimer le cours" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Supprimer" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Cours de Mathématiques supprimé." })).toBeVisible();
  expect((await live(page)).find((h) => h.text === "Exercices 4 à 7")?.courseId).toBeUndefined();
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(page.getByRole("button", { name: MATHS })).toBeVisible();
  const course = (await readStore<StoredCourse>(page, "courses"))[0];
  await expect.poll(async () => (await live(page)).find((h) => h.text === "Exercices 4 à 7")?.courseId).toBe(course?.id);

  // Changement de matière : avertissement d'abord ; confirmé, les liens sont retirés, les devoirs gardés
  ({ sheet, section } = await openDetail(page));
  await expect(section.getByRole("listitem")).toHaveCount(2);
  await sheet.getByRole("button", { name: "Modifier le cours" }).click();
  const edit = page.getByRole("form", { name: "Modifier le cours" });
  await edit.getByRole("combobox", { name: "Matière" }).selectOption({ label: "📖 Français" });
  await edit.getByRole("button", { name: "Enregistrer" }).click();
  const dialog = page.getByRole("alertdialog", { name: "Changer la matière du cours de Mathématiques ?" });
  await expect(dialog).toContainText("Devoirs liés à ce cours : 1.");
  await dialog.getByRole("button", { name: "Changer la matière" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Cours de Français modifié. Liens retirés : 1." })).toBeVisible();
  expect((await live(page)).find((h) => h.text === "Exercices 4 à 7")?.courseId).toBeUndefined();
  // « Annuler » (vrai toucher) : matière ET lien reviennent, gardés après rechargement
  await page.getByRole("button", { name: "Annuler" }).tap();
  await expect(page.getByRole("status").filter({ hasText: "Modification annulée. Liens rétablis : 1." })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: MATHS })).toBeVisible();
  expect((await live(page)).find((h) => h.text === "Exercices 4 à 7")?.courseId).toBe(course?.id);
  ({ sheet, section } = await openDetail(page));
  await expect(section.getByRole("listitem")).toHaveCount(2);

  // De nouveau, sans annuler : les liens restent retirés, les devoirs gardés
  await sheet.getByRole("button", { name: "Modifier le cours" }).click();
  await edit.getByRole("combobox", { name: "Matière" }).selectOption({ label: "📖 Français" });
  await edit.getByRole("button", { name: "Enregistrer" }).click();
  await dialog.getByRole("button", { name: "Changer la matière" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Cours de Français modifié. Liens retirés : 1." })).toBeVisible();
  const kept = (await live(page)).find((h) => h.text === "Exercices 4 à 7");
  expect(kept?.courseId).toBeUndefined();
  expect(kept?.subjectId).toBe(course?.subjectId);
  await page.reload();
  await expect(page.getByRole("button", { name: /^Français\b.*, mardi 1 déc\.$/ })).toBeVisible();
});
