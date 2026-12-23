/* =========================================================
   Horaire (étape 3.3) dans le vrai navigateur, à l'heure de Genève :
   ajout par l'interface et persistance (rechargement), hors ligne,
   semaine A/B inconnue puis choisie, cours annulé un jour précis,
   passage de minuit, passage à l'heure d'été ; compléments : cours
   déplacé vers un autre jour (rechargement), reprise après Noël
   corrigée, changement du jour habituel confirmé puis annulé.
   ========================================================= */
import { expect, test, type Page } from "@playwright/test";
import { addCourse, APP, completeCollegeSetup, HOLD, readStore, showWeek } from "./setup";

test.use({ timezoneId: "Europe/Zurich" });

interface StoredException {
  courseId: string;
  date: string;
  kind: string;
  newDate?: string;
  deletedAt?: string;
}

/** Vacances saisies par l'élève, dans les réglages de l'horaire. */
async function addHoliday(page: Page, label: string, start: string, end: string) {
  await page.getByRole("link", { name: /Réglages de l.horaire/ }).click();
  await page.getByRole("button", { name: "Ajouter des vacances" }).click();
  const form = page.getByRole("form", { name: "Ajouter des vacances" });
  await form.getByRole("textbox", { name: "Nom" }).fill(label);
  await form.getByRole("textbox", { name: "Premier jour" }).fill(start);
  await form.getByRole("textbox", { name: "Dernier jour" }).fill(end);
  await form.getByRole("button", { name: "Enregistrer" }).click();
  await expect(form).toHaveCount(0);
  await page.getByRole("link", { name: "Horaire", exact: true }).first().click();
  await showWeek(page);
}

interface StoredCourse {
  weekday: number;
  start: string;
  end: string;
  week: string;
  room?: string;
  slotNames?: string[];
}

test("ajout d'un cours, toujours là après rechargement ; semaine A/B inconnue puis choisie ; annulé ce jour-là", async ({ page }) => {
  // Mardi 1er décembre 2026, 10h48 à Genève
  await page.clock.install({ time: new Date("2026-12-01T10:48:00+01:00") });
  await completeCollegeSetup(page);
  await page.getByRole("link", { name: "Horaire" }).click();
  await showWeek(page);
  await expect(page.getByRole("heading", { name: "Ton horaire est vide" })).toBeVisible();

  await addCourse(page, { subject: "📐 Mathématiques", day: "mardi", from: "H3", to: "H4", room: "D305", teacher: "M. Rossi" });
  await addCourse(page, { subject: "📖 Français", day: "mardi", from: "H1", to: "H2", week: "Semaine B" });
  await expect(page.getByRole("button", { name: /^Math(?:s|ématiques) D305, 10h10–11h45, M\. Rossi, En cours, mardi 1 déc\.$/ })).toBeVisible();
  // Semaine A/B inconnue : le cours B est montré, signalé « ? »
  await expect(page.getByRole("button", { name: /^Français B\?, .*B\? semaine inconnue, mardi 1 déc\.$/ })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("button", { name: /^Math(?:s|ématiques)\b.*, mardi 1 déc\.$/ })).toBeVisible();
  const stored = await readStore<StoredCourse>(page, "courses");
  expect(stored.map((c) => [c.weekday, c.start, c.end, c.week, c.room, c.slotNames])).toContainEqual([2, "10:10", "11:45", "AB", "D305", ["H3", "H4"]]);

  // « Cette semaine est A » : le cours de la semaine B disparaît, plus de « ? »
  await page.getByRole("button", { name: "Semaine A/B ? : choisir la semaine A ou B" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Une semaine A" }).click();
  await expect(page.getByRole("button", { name: /^Français\b.*, mardi 1 déc\.$/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Semaine A : choisir la semaine A ou B" })).toBeVisible();

  // Annulé ce jour-là seulement
  await page.getByRole("button", { name: /^Math(?:s|ématiques)\b.*, mardi 1 déc\.$/ }).click();
  const sheet = page.getByRole("dialog", { name: "Mathématiques" });
  await sheet.getByRole("button", { name: "Annulé ce jour-là" }).click();
  await expect(sheet.getByText("Cours annulé le 01.12.2026.")).toBeVisible();
  await sheet.getByRole("button", { name: "Fermer", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Math(?:s|ématiques)\b.*, Annulé, mardi 1 déc\.$/ })).toBeVisible();
  await page.getByRole("button", { name: "Semaine suivante" }).click();
  await expect(page.getByRole("button", { name: /^Math(?:s|ématiques) D305, 10h10–11h45, M\. Rossi, mardi 8 déc\.$/ })).toBeVisible();
});

test("hors ligne : un cours ajouté sans réseau est enregistré et reste après rechargement", async ({ page, context }) => {
  await page.clock.install({ time: new Date("2026-12-01T10:48:00+01:00") });
  await completeCollegeSetup(page);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  await page.getByRole("link", { name: "Horaire" }).click();
  await showWeek(page);
  await addCourse(page, { subject: "🇬🇧 Anglais", day: "mercredi", from: "13h30", to: "15h05", room: "BE05" });
  await page.reload();
  await expect(page.getByRole("button", { name: /^Anglais BE05, 13h30–15h05, mercredi 2 déc\.$/ })).toBeVisible();
  expect((await readStore<StoredCourse>(page, "courses")).map((c) => [c.weekday, c.start, c.end])).toEqual([[3, "13:30", "15:05"]]);
});

test("minuit : la vue jour passe seule au lendemain", async ({ page }) => {
  // Lundi 30 novembre 2026, 23h59
  await page.clock.install({ time: new Date("2026-11-30T23:59:00+01:00") });
  await completeCollegeSetup(page);
  await page.goto(`${APP}#/schedule`);
  await addCourse(page, { subject: "📐 Mathématiques", day: "mardi", from: "H1", to: "H1" });
  await expect(page.getByRole("heading", { name: "Lundi 30 novembre", level: 2 })).toBeVisible();
  await page.clock.fastForward("02:00");
  await expect(page.getByRole("heading", { name: "Mardi 1er décembre", level: 2 })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Math(?:s|ématiques), 8h15–9h00, mardi 1 déc\.$/ })).toBeVisible();
});

test("heure d'été : à 2h00 il est 3h00, l'heure affichée suit le téléphone", async ({ page }) => {
  // Dimanche 28 mars 2027, 1h58 (heure d'hiver)
  await page.clock.install({ time: new Date("2027-03-28T01:58:00+01:00") });
  await completeCollegeSetup(page);
  await page.goto(`${APP}#/schedule`);
  await addCourse(page, { subject: "📐 Mathématiques", day: "dimanche", from: "0h30", to: "2h15" });
  await addCourse(page, { subject: "📖 Français", day: "dimanche", from: "3h00", to: "4h00" });
  await expect(page.getByRole("heading", { name: "Dimanche 28 mars", level: 2 })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Math(?:s|ématiques)/ })).toContainText("jusqu'à 2h15");
  // Quatre minutes plus tard il est 3h02 : les maths sont finies, le français a commencé
  await page.clock.fastForward("04:00");
  await expect(page.getByRole("button", { name: /^Français, 3h00–4h00, En cours/ })).toContainText("jusqu'à 4h00");
  await expect(page.getByRole("heading", { name: "Déjà passé" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Dimanche 28 mars", level: 2 })).toBeVisible();
});

test("supprimer : un toucher court ne fait rien ; maintenir supprime, « Annuler » rend le cours", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-01T10:48:00+01:00") });
  await completeCollegeSetup(page);
  await page.goto(`${APP}#/schedule`);
  await addCourse(page, { subject: "📐 Mathématiques", day: "mardi", from: "H3", to: "H4" });
  const maths = page.getByRole("button", { name: /^Math(?:s|ématiques)\b/ });
  await maths.click();
  const remove = page.getByRole("button", { name: "Maintenir pour supprimer" });
  await remove.click({ delay: 300 });
  await expect(remove).toBeVisible();
  expect((await readStore<StoredException>(page, "courses")).filter((c) => c.deletedAt === undefined)).toHaveLength(1);
  await remove.click(HOLD);
  await expect(page.getByText("Cours de Mathématiques supprimé.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ton horaire est vide" })).toBeVisible();
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(maths).toBeVisible();
});

test("cours déplacé exceptionnellement vers un autre jour (samedi) : visible aux deux jours, gardé après rechargement, rétabli", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-01T10:48:00+01:00") });
  await completeCollegeSetup(page);
  await page.getByRole("link", { name: "Horaire" }).click();
  await showWeek(page);
  await addCourse(page, { subject: "📐 Mathématiques", day: "mardi", from: "H3", to: "H4", room: "D305" });
  await page.getByRole("button", { name: /^Math(?:s|ématiques)\b.*, mardi 1 déc\.$/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Déplacé ce jour-là…" }).click();
  const form = page.getByRole("form", { name: "Mathématiques : déplacé le 01.12.2026" });
  await form.getByRole("radio", { name: "Un autre jour" }).check();
  await form.getByRole("textbox", { name: "Nouvelle date" }).fill("05.12.2026");
  await form.getByRole("textbox", { name: "Nouveau début" }).fill("9h00");
  await form.getByRole("textbox", { name: "Nouvelle fin" }).fill("10h30");
  await form.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Cours de Mathématiques déplacé.")).toBeVisible();

  await page.reload();
  await expect(page.getByRole("button", { name: /^Math(?:s|ématiques) D305, 10h10–11h45, Déplacé au samedi 5 déc\., mardi 1 déc\.$/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "samedi 5 déc." })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Math(?:s|ématiques) D305, 9h00–10h30, Déplacé ici \(du mardi 1 déc\.\), samedi 5 déc\.$/ })).toBeVisible();
  const stored = await readStore<StoredException>(page, "courseExceptions");
  expect(stored.map((e) => [e.date, e.kind, e.newDate])).toEqual([["2026-12-01", "moved", "2026-12-05"]]);
  // Le cours habituel et les autres semaines ne changent pas
  expect((await readStore<StoredCourse>(page, "courses")).map((c) => [c.weekday, c.start])).toEqual([[2, "10:10"]]);
  await page.getByRole("button", { name: "Semaine suivante" }).click();
  await expect(page.getByRole("button", { name: /^Math(?:s|ématiques) D305, 10h10–11h45, mardi 8 déc\.$/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "samedi 12 déc." })).toHaveCount(0);

  // Rétabli depuis le nouveau jour
  await page.getByRole("button", { name: "Semaine précédente" }).click();
  await page.getByRole("button", { name: /Déplacé ici/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Rétablir le cours le 01.12.2026" }).click();
  await expect(page.getByRole("dialog").getByText("Cours rétabli le 01.12.2026.")).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Fermer", exact: true }).click();
  await expect(page.getByRole("region", { name: "samedi 5 déc." })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: /^Math(?:s|ématiques) D305, 10h10–11h45, En cours, mardi 1 déc\.$/ })).toBeVisible();
});

test("reprise après Noël : rappel, semaine corrigée à partir du 4 janvier, les semaines d'avant inchangées", async ({ page }) => {
  // Lundi 14 décembre 2026 : dernière semaine d'école avant les vacances
  await page.clock.install({ time: new Date("2026-12-14T09:00:00+01:00") });
  await completeCollegeSetup(page);
  await page.getByRole("link", { name: "Horaire" }).click();
  await showWeek(page);
  await addCourse(page, { subject: "📐 Mathématiques", day: "lundi", from: "H1", to: "H2", week: "Semaine A" });
  await page.getByRole("button", { name: "Semaine A/B ? : choisir la semaine A ou B" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Une semaine A" }).click();
  await addHoliday(page, "Vacances de Noël", "21.12.2026", "01.01.2027");
  const notices = page.getByRole("list", { name: "À vérifier" });
  await expect(notices).toContainText("Après « Vacances de Noël », la semaine du 4 janv. sera une semaine B (selon l'alternance). Est-ce bien le cas ?");
  await notices.getByRole("button", { name: "Non, semaine A" }).click();
  await expect(page.getByText("Semaine du 4 janv. : semaine A.")).toBeVisible();
  await expect(notices).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole("button", { name: "Semaine A : choisir la semaine A ou B" })).toBeVisible(); // 14 décembre : inchangée
  await page.getByRole("button", { name: "Semaine suivante" }).click();
  await expect(page.getByRole("button", { name: "Vacances : choisir la semaine A ou B" })).toBeVisible();
  await page.getByRole("button", { name: "Semaine suivante" }).click();
  await page.getByRole("button", { name: "Semaine suivante" }).click();
  await expect(page.getByText("4 au 8 janv.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Semaine A : choisir la semaine A ou B" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Math(?:s|ématiques)\b.*, lundi 4 janv\.$/ })).toBeVisible();
  await page.getByRole("button", { name: "Semaine suivante" }).click();
  await expect(page.getByRole("button", { name: "Semaine B : choisir la semaine A ou B" })).toBeVisible();
  // Réglages : la correction est listée
  await page.getByRole("link", { name: /Réglages de l.horaire/ }).click();
  await expect(page.getByText("Dès le 04.01.2027 : semaine A")).toBeVisible();
});

test("changer le jour habituel d'un cours qui a une annulation : présentée, confirmée, puis « Annuler » rend tout", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-01T10:48:00+01:00") });
  await completeCollegeSetup(page);
  await page.getByRole("link", { name: "Horaire" }).click();
  await showWeek(page);
  await addCourse(page, { subject: "📐 Mathématiques", day: "mardi", from: "H3", to: "H4" });
  await page.getByRole("button", { name: /^Math(?:s|ématiques)\b.*, mardi 1 déc\.$/ }).click();
  const sheet = page.getByRole("dialog", { name: "Mathématiques" });
  await sheet.getByRole("button", { name: "Annulé ce jour-là" }).click();
  await expect(sheet.getByText("Cours annulé le 01.12.2026.")).toBeVisible();
  await sheet.getByRole("button", { name: "Modifier le cours" }).click();
  const form = page.getByRole("form", { name: "Modifier le cours" });
  await form.getByRole("radio", { name: "jeudi", exact: true }).check();
  await form.getByRole("button", { name: "Enregistrer" }).click();
  const dialog = page.getByRole("alertdialog", { name: "Changer le jour du cours de Mathématiques ?" });
  await expect(dialog.getByRole("listitem")).toHaveText(["Annulé le 01.12.2026"]);
  await dialog.getByRole("button", { name: "Changer le jour" }).click();
  await expect(page.getByText("Cours de Mathématiques modifié. Retirés de l'ancien jour : 1.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Math(?:s|ématiques)\b.*, jeudi 3 déc\.$/ })).toBeVisible();
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(page.getByRole("button", { name: /^Math(?:s|ématiques)\b.*, Annulé, mardi 1 déc\.$/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: /^Math(?:s|ématiques)\b.*, Annulé, mardi 1 déc\.$/ })).toBeVisible();
  const stored = await readStore<StoredException>(page, "courseExceptions");
  expect(stored.filter((e) => e.deletedAt === undefined).map((e) => [e.date, e.kind])).toEqual([["2026-12-01", "cancelled"]]);
  expect((await readStore<StoredCourse>(page, "courses")).map((c) => c.weekday)).toEqual([2]);
});
