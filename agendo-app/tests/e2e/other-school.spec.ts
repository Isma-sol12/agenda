/* =========================================================
   Autre établissement (fictif) : matières, salles, enseignant·es et
   horaires sont ceux de l'élève, jamais ceux d'André-Chavanne.
   « Lycée du Lac » n'existe dans aucun catalogue : canton « autre »,
   matières créées à la main, salles et professeurs inventés, heures
   libres. Tout s'affiche dans la grille, se modifie et reste après
   rechargement.
   ========================================================= */
import { expect, test, type Page } from "@playwright/test";
import { addCourse, APP, completeQuickSetup } from "./setup";

test.use({ timezoneId: "Europe/Zurich" });

async function addSubject(page: Page, name: string, icon: string) {
  await page.goto(`${APP}#/subjects`);
  await page.getByRole("button", { name: "Ajouter une matière" }).click();
  await page.getByRole("textbox", { name: "Nom" }).fill(name);
  await page.getByRole("radio", { name: icon }).check();
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByRole("status")).toHaveText(`« ${name} » ajoutée.`);
}

test("Lycée du Lac : matières, salles et professeurs personnalisés, rien d'André-Chavanne", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-02T09:30:00+01:00"));
  await completeQuickSetup(page, "Lycée du Lac");
  await addSubject(page, "Robotique", "⚛️");
  await addSubject(page, "Théâtre d'improvisation", "🏛️");
  await page.goto(`${APP}#/schedule?view=week`);

  // Aucune plage horaire d'un autre établissement n'est proposée : l'élève saisit ses heures
  await page.getByRole("button", { name: "Ajouter un cours" }).first().click();
  await expect(page.getByRole("form", { name: "Nouveau cours" }).getByRole("radio", { name: "Plages H1, H2…" })).toHaveCount(0);
  await page.getByRole("form", { name: "Nouveau cours" }).getByRole("button", { name: "Annuler" }).click();

  await addCourse(page, { subject: "⚛️ Robotique", day: "mardi", from: "8h05", to: "9h20", room: "Atelier 3", teacher: "M. Okafor" });
  await addCourse(page, { subject: "🏛️ Théâtre d'improvisation", day: "jeudi", from: "13h40", to: "14h25", room: "Aula Nord", teacher: "Mme Lindqvist" });

  const robotics = page.getByRole("button", { name: /^Robotique Atelier 3, 8h05–9h20, M\. Okafor, .*mardi 1 déc\.$/ });
  const theatre = page.getByRole("button", { name: /^Théâtre d'improvisation Aula Nord, 13h40–14h25, Mme Lindqvist, .*jeudi 3 déc\.$/ });
  await expect(robotics).toBeVisible();
  await expect(theatre).toBeVisible();
  // rien d'André-Chavanne dans la page
  const text = await page.locator("body").innerText();
  for (const foreign of ["Chavanne", "B204", "Keller", "Mathématiques"]) expect(text).not.toContain(foreign);

  // les salles et les professeurs se modifient, et le changement reste après rechargement
  await robotics.click();
  const sheet = page.getByRole("dialog", { name: "Robotique" });
  await expect(sheet.getByText("M. Okafor")).toBeVisible();
  await expect(sheet.getByText("Atelier 3")).toBeVisible();
  await sheet.getByRole("button", { name: "Modifier le cours" }).click();
  const form = page.getByRole("form", { name: "Modifier le cours" });
  await form.getByRole("textbox", { name: "Salle" }).fill("Atelier 4");
  await form.getByLabel("Enseignant·e").fill("Mme Nakamura");
  await form.getByRole("button", { name: "Enregistrer" }).click();
  await expect(form).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: /^Robotique Atelier 4, 8h05–9h20, Mme Nakamura, .*mardi 1 déc\.$/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Théâtre d'improvisation Aula Nord, 13h40–14h25, Mme Lindqvist/ })).toBeVisible();
});
