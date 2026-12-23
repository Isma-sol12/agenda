/* =========================================================
   Accessibilité vérifiée automatiquement par axe (WCAG 2.1 A et AA)
   sur la version compilée, au format iPhone : chaque onglet, et les
   états de l'onglet Matières (vide, feuille ouverte, erreur, liste,
   message temporaire), l'Horaire (vues, fiche, formulaires, réglages),
   les Devoirs (groupes, pastille, filtres, message), les devoirs dans la
   fiche d'un cours (message, feuille d'un devoir lié, avertissements)
   et la modification d'une matière, en thème clair et sombre. Toute violation fait
   échouer la CI.
   ========================================================= */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { addCourse, APP, completeCollegeSetup, completeQuickSetup, continueStep, insertGrade, insertHomework, showWeek } from "./setup";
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

    test("onglet Devoirs : groupes, priorités, pastille, filtres, « Faits », filtre vide, message", async ({ page }) => {
      await page.clock.install({ time: new Date("2026-12-03T10:00:00+01:00") });
      await completeCollegeSetup(page);
      await insertHomework(page, [
        { subject: "maths", text: "Exercices p. 52", dueDate: "2026-12-01" },
        { subject: "francais", text: "Fiche de lecture ch. 3", dueDate: "2026-12-03" },
        { subject: "anglais", text: "Essay « My hero »", dueDate: "2026-12-04" },
        { subject: "maths", text: "Série 3, ex. 1 à 8", dueDate: "2026-12-06", priority: 3 },
        { subject: "histoire", text: "Exposé sur la Révolution", dueDate: "2027-01-11", priority: 1 },
        { subject: "francais", text: "Résumé déjà rendu", dueDate: "2026-12-02", doneAt: "2026-12-02T17:00:00.000Z" },
      ]);
      await page.goto(`${APP}#/homework`);
      await page.reload();
      await expect(page.getByRole("heading", { level: 2, name: "En retard" })).toBeVisible();
      await expectNoViolations(page, "Devoirs : groupes et pastille");

      await page.getByRole("checkbox", { name: "Fait : Fiche de lecture ch. 3" }).click();
      await expect(page.getByRole("status")).toContainText("fait.");
      await expectNoViolations(page, "Devoirs : message avec Annuler");

      await page.getByRole("button", { name: "Faits" }).click();
      await expect(page.getByRole("heading", { level: 2, name: "Faits" })).toBeVisible();
      await expectNoViolations(page, "Devoirs : faits");

      await page.getByRole("combobox", { name: "Matière" }).selectOption({ label: "Histoire" });
      await expect(page.getByRole("heading", { level: 2, name: "Aucun devoir fait" })).toBeVisible();
      await expectNoViolations(page, "Devoirs : filtre sans résultat");
    });

    test("Devoirs : feuille d'ajout (vide, erreurs, remplie, date passée), modification, confirmations", async ({ page }) => {
      await page.clock.install({ time: new Date("2026-12-03T10:00:00+01:00") });
      await completeCollegeSetup(page);
      await page.goto(`${APP}#/schedule`);
      await addCourse(page, { subject: "📐 Mathématiques", day: "lundi", from: "H1", to: "H1" });
      await insertHomework(page, [{ subject: "francais", text: "Fiche de lecture ch. 3", dueDate: "2026-12-03", priority: 3 }]);
      await page.goto(`${APP}#/homework`);
      await page.reload();
      await expect(page.getByRole("heading", { level: 2, name: "Aujourd'hui" })).toBeVisible();
      await expectNoViolations(page, "Devoirs : bouton d'ajout");

      await page.getByRole("button", { name: "Ajouter un devoir" }).click();
      const add = page.getByRole("dialog", { name: "Nouveau devoir" });
      await expect(add).toBeVisible();
      await expectNoViolations(page, "feuille Nouveau devoir");

      await add.getByRole("button", { name: "Ajouter le devoir" }).click();
      await expect(add.getByText("Choisis une matière.")).toBeVisible();
      await expectNoViolations(page, "feuille : erreurs");

      for (const name of [/Mathématiques/, /Français/, /Histoire/]) {
        await add.getByRole("radio", { name }).click();
        await expectNoViolations(page, `feuille : matière choisie ${String(name)}`);
      }
      await add.getByRole("radio", { name: /Mathématiques/ }).click();
      await add.getByRole("textbox", { name: "À faire" }).fill("x".repeat(450));
      await add.getByRole("radio", { name: /^Prochain cours/ }).click();
      await add.getByRole("radio", { name: "Haute" }).click();
      await expectNoViolations(page, "feuille remplie, compteur, prochain cours, priorité haute");

      await add.getByRole("radio", { name: /Autre/ }).click();
      await add.getByRole("textbox", { name: "Date limite" }).fill("01.12.2026");
      await expect(add.getByRole("status")).toContainText("déjà passée");
      await expectNoViolations(page, "feuille : date passée");

      await page.keyboard.press("Escape");
      await expect(page.getByRole("alertdialog", { name: "Abandonner ce devoir ?" })).toBeVisible();
      await expectNoViolations(page, "confirmation d'abandon");
      await page.getByRole("button", { name: "Abandonner" }).click();

      await page.getByRole("button", { name: /^Modifier : Fiche de lecture/ }).click();
      await expect(page.getByRole("dialog", { name: "Modifier le devoir" })).toBeVisible();
      await expectNoViolations(page, "feuille Modifier le devoir");
      await page.getByRole("button", { name: "Supprimer le devoir" }).click();
      await expect(page.getByRole("alertdialog", { name: "Supprimer ce devoir ?" })).toBeVisible();
      await expectNoViolations(page, "confirmation de suppression");
      await page.getByRole("button", { name: "Supprimer", exact: true }).click();
      await expect(page.getByRole("status")).toContainText("supprimé.");
      await expectNoViolations(page, "message de suppression avec Annuler");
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
      await page.getByLabel("Premier jour").fill("24.08.2026");
      await page.getByLabel("Dernier jour").fill("25.06.2027");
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

    test("Sauvegarde : écran, export, refus, aperçu (incohérence à accepter), restauration, copies, confirmation, rappel", async ({ page }) => {
      await completeCollegeSetup(page);
      await insertGrade(page, 1);
      await page.getByRole("link", { name: "Réglages" }).click();
      await page.getByRole("link", { name: "Ouvrir la sauvegarde" }).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sauvegarde");
      await expectNoViolations(page, "Sauvegarde");

      const downloading = page.waitForEvent("download");
      await page.getByRole("button", { name: "Exporter mes données" }).click();
      const file = JSON.parse(await (await downloading).createReadStream().then(async (stream) => {
        const chunks: Buffer[] = [];
        for await (const chunk of stream) chunks.push(chunk as Buffer);
        return Buffer.concat(chunks).toString("utf8");
      })) as { content: { grades: Array<{ periodId: string }> } };
      await expect(page.getByRole("heading", { name: "À savoir sur ce fichier" })).toBeVisible();
      await expectNoViolations(page, "après l'export");

      const input = page.locator('input[type="file"]');
      await input.setInputFiles({ name: "abime.json", mimeType: "application/json", buffer: Buffer.from("{") });
      await expect(page.getByRole("alert")).toBeVisible();
      await expectNoViolations(page, "fichier refusé");

      (file.content.grades[0] as { periodId: string }).periodId = "00000000-0000-4000-8000-0000000fffff";
      await input.setInputFiles({ name: "incoherent.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) });
      const sheet = page.getByRole("dialog", { name: "Avant de restaurer" });
      await expect(sheet).toBeVisible();
      await expectNoViolations(page, "aperçu avant restauration");
      await sheet.getByRole("checkbox").check();
      await sheet.getByRole("button", { name: "Remplacer mes données" }).click();
      await expect(page.getByRole("region", { name: "Restauration terminée" })).toBeVisible();
      await expectNoViolations(page, "restauration terminée, copies de sécurité");

      await page.getByRole("button", { name: /^Remettre ces données : copie du/ }).click();
      await expect(page.getByRole("alertdialog")).toBeVisible();
      await expectNoViolations(page, "confirmation : remettre une copie");
      await page.getByRole("alertdialog").getByRole("button", { name: "Annuler" }).click();

      await page.clock.install({ time: new Date(Date.now() + 40 * 86_400_000) });
      await page.goto(`${APP}#/subjects`);
      await page.reload();
      await expect(page.getByRole("region", { name: "Rappel de sauvegarde" })).toBeVisible();
      await expectNoViolations(page, "rappel d'export");
    });

    test("Horaire : semaine (en cours, annulé, A/B inconnue), jour, fiche, formulaires, semaine A/B, réglages, matière", async ({ page }) => {
      test.setTimeout(120_000);
      await page.clock.install({ time: new Date("2026-12-01T10:48:00+01:00") });
      await completeCollegeSetup(page);
      await page.getByRole("link", { name: "Horaire" }).click();
      await showWeek(page);
      await expect(page.getByRole("heading", { name: "Ton horaire est vide" })).toBeVisible();
      await expectNoViolations(page, "horaire vide");
      await addCourse(page, { subject: "📐 Mathématiques", day: "mardi", from: "H3", to: "H4", room: "D305", teacher: "M. Rossi" });
      await addCourse(page, { subject: "📖 Français", day: "mardi", from: "H1", to: "H2", week: "Semaine B" });
      await addCourse(page, { subject: "🌍 Géographie", day: "lundi", from: "H5", to: "H5" });
      await page.getByRole("button", { name: /^Géo(?:graphie)?\b/ }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Annulé ce jour-là" }).click();
      await expect(page.getByRole("dialog").getByText(/Cours annulé le/)).toBeVisible();
      await page.getByRole("dialog").getByRole("button", { name: "Fermer", exact: true }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expectNoViolations(page, "vue semaine");

      await page.getByRole("button", { name: "Jour", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Mardi 1er décembre", level: 2 })).toBeVisible();
      await expectNoViolations(page, "vue jour");

      await page.getByRole("button", { name: /^Math(?:s|ématiques)\b/ }).click();
      await expect(page.getByRole("dialog", { name: "Mathématiques" })).toBeVisible();
      await expectNoViolations(page, "fiche d'un cours");
      await page.getByRole("button", { name: "Déplacé ce jour-là…" }).click();
      await expect(page.getByRole("form", { name: /déplacé le/ })).toBeVisible();
      await expectNoViolations(page, "feuille de déplacement");
      await page.getByRole("form", { name: /déplacé le/ }).getByRole("button", { name: "Annuler" }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);

      await page.getByRole("button", { name: "Ajouter un cours" }).first().click();
      const form = page.getByRole("form", { name: "Nouveau cours" });
      await form.getByRole("button", { name: "Enregistrer" }).click();
      await expect(form.getByText("Choisis la matière.")).toBeVisible();
      await expectNoViolations(page, "formulaire de cours avec erreurs");
      await form.getByRole("button", { name: "Annuler" }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);

      await showWeek(page);
      await page.getByRole("button", { name: "Semaine A/B ? : choisir la semaine A ou B" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await expectNoViolations(page, "feuille semaine A/B");
      await page.getByRole("dialog").getByRole("button", { name: "Je ne sais pas" }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);

      await page.getByRole("link", { name: /Réglages de l.horaire/ }).click();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Réglages de l'horaire");
      await expectNoViolations(page, "réglages de l'horaire");
      await page.getByRole("button", { name: "Modifier les plages" }).click();
      await expect(page.getByRole("form", { name: "Plages horaires" })).toBeVisible();
      await expectNoViolations(page, "feuille des plages");
      await page.getByRole("form", { name: "Plages horaires" }).getByRole("button", { name: "Annuler" }).click();
      await page.getByRole("button", { name: "Ajouter des vacances" }).click();
      await expect(page.getByRole("form", { name: "Ajouter des vacances" })).toBeVisible();
      await expectNoViolations(page, "feuille des vacances");
      await page.getByRole("form", { name: "Ajouter des vacances" }).getByRole("button", { name: "Annuler" }).click();

      await page.goto(`${APP}#/subjects`);
      await page.getByRole("button", { name: "Modifier Mathématiques" }).click();
      await expect(page.getByRole("dialog", { name: "Modifier la matière" })).toBeVisible();
      await expectNoViolations(page, "modifier une matière");
      await page.getByRole("button", { name: "Archiver la matière" }).click();
      await expect(page.getByRole("alertdialog")).toBeVisible();
      await expectNoViolations(page, "confirmation d'archivage");
      await page.getByRole("alertdialog").getByRole("button", { name: "Archiver" }).click();
      await expect(page.getByRole("heading", { name: "Archivées (1)" })).toBeVisible();
      await expectNoViolations(page, "matières archivées");
    });

    test("Horaire et devoirs (3.4.4) : fiche avec ses devoirs et un message, feuille d'un devoir lié, avertissements", async ({ page }) => {
      await page.clock.install({ time: new Date("2026-12-01T08:00:00+01:00") });
      await completeCollegeSetup(page);
      await insertHomework(page, [
        { subject: "maths", text: "Série 3, ex. 1 à 8", dueDate: "2026-12-01", priority: 3 },
        { subject: "maths", text: "Relire le chapitre 4", dueDate: "2026-12-04", priority: 1 },
      ]);
      await page.goto(`${APP}#/schedule`);
      await page.reload();
      await addCourse(page, { subject: "📐 Mathématiques", day: "mardi", from: "H3", to: "H4" });
      await page.getByRole("button", { name: /^Math(?:s|ématiques)\b.*, mardi 1 déc\.$/ }).click();
      const section = page.getByRole("dialog", { name: "Mathématiques" }).getByRole("region", { name: "Devoirs pour ce cours" });
      await expect(section.getByRole("listitem")).toHaveCount(1);
      await expectNoViolations(page, "fiche d'un cours avec ses devoirs");
      await section.getByRole("checkbox", { name: "Fait : Série 3, ex. 1 à 8" }).click();
      await expect(section.getByRole("button", { name: "Annuler" })).toBeVisible();
      await expectNoViolations(page, "fiche : message avec Annuler, aucun devoir");
      await section.getByRole("button", { name: "Ajouter un devoir pour ce cours" }).click();
      const sheet = page.getByRole("dialog", { name: "Nouveau devoir" });
      await expect(sheet.getByText(/^Lié au cours du mardi /)).toBeVisible();
      await expectNoViolations(page, "feuille d'un devoir lié au cours");
      await sheet.getByRole("radio", { name: /Français/ }).click();
      await expect(sheet.getByText(/ne sera plus lié à ce cours/)).toBeVisible();
      await expectNoViolations(page, "feuille : avertissement, lien retiré");
      await sheet.getByRole("radio", { name: /Mathématiques/ }).click();
      await sheet.getByRole("textbox", { name: "À faire" }).fill("Fiche 12");
      await sheet.getByRole("radio", { name: /^Demain/ }).click();
      await sheet.getByRole("button", { name: "Ajouter le devoir" }).click();
      await expect(section.getByText("« Fiche 12 » ajouté.")).toBeVisible();
      await page.getByRole("dialog", { name: "Mathématiques" }).getByRole("button", { name: "Modifier le cours" }).click();
      const edit = page.getByRole("form", { name: "Modifier le cours" });
      await edit.getByRole("combobox", { name: "Matière" }).selectOption({ label: "📖 Français" });
      await edit.getByRole("button", { name: "Enregistrer" }).click();
      await expect(page.getByRole("alertdialog", { name: /Changer la matière/ })).toBeVisible();
      await expectNoViolations(page, "avertissement : changement de matière du cours");
      await page.getByRole("alertdialog").getByRole("button", { name: "Changer la matière" }).click();
      await expect(page.getByRole("status").filter({ hasText: "Liens retirés : 1." })).toBeVisible();
      await expectNoViolations(page, "message : liens retirés, avec Annuler");
      await page.getByRole("button", { name: "Annuler" }).click();
      await expect(page.getByRole("status").filter({ hasText: "Modification annulée. Liens rétablis : 1." })).toBeVisible();
      await expectNoViolations(page, "message : résultat de l'annulation");
    });

    test("Horaire, compléments : déplacement vers un autre jour (vacances, conflit), semaine A/B datée, reprise, changement de jour", async ({ page }) => {
      test.setTimeout(120_000);
      // Lundi 14 décembre 2026 : le rappel de reprise après Noël est affiché
      await page.clock.install({ time: new Date("2026-12-14T09:00:00+01:00") });
      await completeCollegeSetup(page);
      await page.getByRole("link", { name: "Horaire" }).click();
      await showWeek(page);
      await addCourse(page, { subject: "📐 Mathématiques", day: "lundi", from: "H1", to: "H2", room: "D305", week: "Semaine A" });
      await addCourse(page, { subject: "📖 Français", day: "mardi", from: "H1", to: "H2" });
      await page.getByRole("button", { name: "Semaine A/B ? : choisir la semaine A ou B" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Une semaine A" }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await page.getByRole("link", { name: /Réglages de l.horaire/ }).click();
      await page.getByRole("button", { name: "Ajouter des vacances" }).click();
      const holiday = page.getByRole("form", { name: "Ajouter des vacances" });
      await holiday.getByRole("textbox", { name: "Nom" }).fill("Vacances de Noël");
      await holiday.getByRole("textbox", { name: "Premier jour" }).fill("21.12.2026");
      await holiday.getByRole("textbox", { name: "Dernier jour" }).fill("01.01.2027");
      await holiday.getByRole("button", { name: "Enregistrer" }).click();
      await page.getByRole("link", { name: "Horaire", exact: true }).first().click();
      await showWeek(page);
      await expect(page.getByRole("list", { name: "À vérifier" })).toContainText("Vacances de Noël");
      await expectNoViolations(page, "rappel de reprise");

      // Feuille A/B avec la portée (« À partir de cette semaine » par défaut)
      await page.getByRole("button", { name: "Semaine A : choisir la semaine A ou B" }).click();
      await expect(page.getByRole("dialog").getByRole("radio", { name: /^À partir de cette semaine/ })).toBeChecked();
      await expectNoViolations(page, "feuille semaine A/B avec portée");
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await page.getByRole("list", { name: "À vérifier" }).getByRole("button", { name: "Non, semaine A" }).click();
      await expect(page.getByRole("list", { name: "À vérifier" })).toHaveCount(0);

      // Déplacement vers un jour de vacances, au même moment qu'un autre cours
      await page.getByRole("button", { name: /^Français\b.*, mardi 15 déc\.$/ }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Déplacé ce jour-là…" }).click();
      const move = page.getByRole("form", { name: /déplacé le/ });
      await move.getByRole("radio", { name: "Un autre jour" }).check();
      await move.getByRole("textbox", { name: "Nouvelle date" }).fill("14.12.2026");
      await expect(move.getByText(/au même moment que Mathématiques/)).toBeVisible();
      await expectNoViolations(page, "déplacement : conflit");
      await move.getByRole("textbox", { name: "Nouvelle date" }).fill("22.12.2026");
      await expect(move.getByRole("checkbox", { name: /Je confirme/ })).toBeVisible();
      await move.getByRole("button", { name: "Enregistrer" }).click();
      await expect(move.getByRole("alert")).toBeVisible();
      await expectNoViolations(page, "déplacement : vacances à confirmer");
      await move.getByRole("checkbox", { name: /Je confirme/ }).check();
      await move.getByRole("button", { name: "Enregistrer" }).click();
      await expect(move).toHaveCount(0);
      await expectNoViolations(page, "vue semaine : cours parti un autre jour");
      await page.getByRole("button", { name: "Semaine suivante" }).click();
      await expect(page.getByRole("button", { name: /Déplacé ici/ })).toBeVisible();
      await expectNoViolations(page, "vue semaine : vacances avec un cours déplacé ici");
      await page.getByRole("button", { name: "Jour", exact: true }).click();
      await page.getByRole("button", { name: /^mar\. 22 / }).click();
      await expect(page.getByRole("button", { name: /Déplacé ici/ })).toBeVisible();
      await expectNoViolations(page, "vue jour : vacances avec un cours déplacé ici");
      await page.getByRole("button", { name: /Déplacé ici/ }).click();
      await expect(page.getByRole("dialog", { name: "Français" })).toBeVisible();
      await expectNoViolations(page, "fiche : cours déplacé ici");
      await page.getByRole("dialog").getByRole("button", { name: "Fermer", exact: true }).click();
      await page.getByRole("button", { name: "Semaine", exact: true }).click();

      // Changement du jour habituel : exceptions présentées
      await page.getByRole("button", { name: "Semaine précédente" }).click();
      await page.getByRole("button", { name: /^Français\b.*, mardi 15 déc\.$/ }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Modifier le cours" }).click();
      const edit = page.getByRole("form", { name: "Modifier le cours" });
      await edit.getByRole("radio", { name: "jeudi", exact: true }).check();
      await edit.getByRole("button", { name: "Enregistrer" }).click();
      await expect(page.getByRole("alertdialog")).toBeVisible();
      await expectNoViolations(page, "confirmation du changement de jour");
      await page.getByRole("alertdialog").getByRole("button", { name: "Annuler" }).click();
      await edit.getByRole("button", { name: "Annuler" }).click();

      await page.getByRole("link", { name: /Réglages de l.horaire/ }).click();
      await expect(page.getByText("Dès le 04.01.2027 : semaine A")).toBeVisible();
      await expectNoViolations(page, "réglages : corrections A/B");
    });
  });
}
