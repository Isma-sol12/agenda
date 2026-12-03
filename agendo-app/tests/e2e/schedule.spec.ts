/* =========================================================
   Horaire (étape 3.3) dans le vrai navigateur, à l'heure de Genève :
   ajout par l'interface et persistance (rechargement), hors ligne,
   semaine A/B inconnue puis choisie, cours annulé un jour précis,
   passage de minuit, passage à l'heure d'été.
   ========================================================= */
import { expect, test } from "@playwright/test";
import { addCourse, APP, completeCollegeSetup, readStore } from "./setup";

test.use({ timezoneId: "Europe/Zurich" });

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
  await expect(page.getByRole("heading", { name: "Ton horaire est vide" })).toBeVisible();

  await addCourse(page, { subject: "📐 Mathématiques", day: "mardi", from: "H3", to: "H4", room: "D305", teacher: "M. Rossi" });
  await addCourse(page, { subject: "📖 Français", day: "mardi", from: "H1", to: "H2", week: "Semaine B" });
  await expect(page.getByRole("button", { name: /^Mathématiques D305, 10h10–11h45, M\. Rossi, En cours, mardi 1 déc\.$/ })).toBeVisible();
  // Semaine A/B inconnue : le cours B est montré, signalé « ? »
  await expect(page.getByRole("button", { name: /^Français B\?, .*B\? semaine inconnue, mardi 1 déc\.$/ })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("button", { name: /^Mathématiques\b.*, mardi 1 déc\.$/ })).toBeVisible();
  const stored = await readStore<StoredCourse>(page, "courses");
  expect(stored.map((c) => [c.weekday, c.start, c.end, c.week, c.room, c.slotNames])).toContainEqual([2, "10:10", "11:45", "AB", "D305", ["H3", "H4"]]);

  // « Cette semaine est A » : le cours de la semaine B disparaît, plus de « ? »
  await page.getByRole("button", { name: "Semaine A/B ? : choisir la semaine A ou B" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Une semaine A" }).click();
  await expect(page.getByRole("button", { name: /^Français\b.*, mardi 1 déc\.$/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Semaine A : choisir la semaine A ou B" })).toBeVisible();

  // Annulé ce jour-là seulement
  await page.getByRole("button", { name: /^Mathématiques\b.*, mardi 1 déc\.$/ }).click();
  const sheet = page.getByRole("dialog", { name: "Mathématiques" });
  await sheet.getByRole("button", { name: "Annulé ce jour-là" }).click();
  await expect(sheet.getByText("Cours annulé le 01.12.2026.")).toBeVisible();
  await sheet.getByRole("button", { name: "Fermer", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Mathématiques\b.*, Annulé, mardi 1 déc\.$/ })).toBeVisible();
  await page.getByRole("button", { name: "Semaine suivante" }).click();
  await expect(page.getByRole("button", { name: /^Mathématiques D305, 10h10–11h45, M\. Rossi, mardi 8 déc\.$/ })).toBeVisible();
});

test("hors ligne : un cours ajouté sans réseau est enregistré et reste après rechargement", async ({ page, context }) => {
  await page.clock.install({ time: new Date("2026-12-01T10:48:00+01:00") });
  await completeCollegeSetup(page);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  await page.getByRole("link", { name: "Horaire" }).click();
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
  await page.getByRole("button", { name: "Jour", exact: true }).click();
  await expect(page.getByRole("heading", { name: "lundi 30 nov.", level: 2 })).toBeVisible();
  await page.clock.fastForward("02:00");
  await expect(page.getByRole("heading", { name: "mardi 1 déc.", level: 2 })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Mathématiques, 8h15–9h00, mardi 1 déc\.$/ })).toBeVisible();
});

test("heure d'été : à 2h00 il est 3h00, l'heure affichée suit le téléphone", async ({ page }) => {
  // Dimanche 28 mars 2027, 1h58 (heure d'hiver)
  await page.clock.install({ time: new Date("2027-03-28T01:58:00+01:00") });
  await completeCollegeSetup(page);
  await page.goto(`${APP}#/schedule`);
  await addCourse(page, { subject: "📐 Mathématiques", day: "dimanche", from: "8h00", to: "9h00" });
  await page.getByRole("button", { name: "Jour", exact: true }).click();
  await expect(page.getByRole("heading", { name: "dimanche 28 mars", level: 2 })).toBeVisible();
  await expect(page.getByText(/^Maintenant · 1h5\d$/)).toBeVisible();
  await page.clock.fastForward("04:00");
  await expect(page.getByText(/^Maintenant · 3h0\d$/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "dimanche 28 mars", level: 2 })).toBeVisible();
});
