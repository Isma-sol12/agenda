/* Aujourd'hui sur la version compilée : cours, devoirs, épreuve, accessibilité, petits écrans et texte agrandi, clair et sombre */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { addCourse, APP, completeCollegeSetup, insertHomework } from "./setup";

/** Captures pour la relecture : SHOTS=dossier npx playwright test today */
const SHOTS = process.env.SHOTS;

async function check(page: Page, name: string) {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  if (SHOTS !== undefined) await page.screenshot({ path: `${SHOTS}/${name}.png` });
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(violations.map((v) => `${v.id} : ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), name).toEqual([]);
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`journée d'un élève, thème ${colorScheme}`, async ({ browser }) => {
    const context = await browser.newContext({ colorScheme, timezoneId: "Europe/Zurich", viewport: { width: 375, height: 812 }, deviceScaleFactor: SHOTS === undefined ? 1 : 2, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await page.clock.install({ time: new Date("2026-12-03T10:00:00+01:00") });
    await completeCollegeSetup(page);
    await page.goto(APP);
    await expect(page.getByRole("heading", { level: 2, name: "Ton horaire est vide" })).toBeVisible();
    await check(page, `vide-${colorScheme}`);

    await page.getByRole("link", { name: "Remplir mon horaire" }).click();
    await addCourse(page, { subject: "📐 Mathématiques", day: "jeudi", from: "9h30", to: "10h15", room: "A203" });
    await addCourse(page, { subject: "📖 Français", day: "jeudi", from: "10h20", to: "11h05", room: "B104" });
    await insertHomework(page, [
      { subject: "francais", text: "Lire le chapitre 4", dueDate: "2026-12-03" },
      { subject: "anglais", text: "Rapport sur la lumière, avec les trois schémas au propre", dueDate: "2026-12-04", priority: 3 },
    ]);
    await page.goto(APP);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Salut Léa");
    await expect(page.getByRole("button", { name: /^Mathématiques, 9h30/ })).toContainText("jusqu'à 10h15");

    await page.getByRole("button", { name: "Ajouter une épreuve" }).click();
    const form = page.getByRole("dialog", { name: "Nouvelle épreuve" });
    await form.getByRole("radio", { name: /Mathématiques/ }).check();
    await form.getByRole("radio", { name: "jeu. 10 déc." }).check();
    await form.getByRole("textbox", { name: "Sujet, si tu veux" }).fill("Les fonctions");
    await check(page, `epreuve-${colorScheme}`);
    await form.getByRole("button", { name: "Ajouter" }).click();
    await expect(page.getByRole("button", { name: /Les fonctions/ })).toContainText("jeu. 10");
    await page.getByRole("button", { name: "Fermer le message" }).click();
    await page.locator("main section > div").last().locator("> div").evaluate((el) => el.scrollTo(0, 0));
    await check(page, `aujourdhui-${colorScheme}`);

    // Tout en bas : le dernier bouton n'est caché ni par « + » ni par la barre
    const last = page.getByRole("button", { name: "Ajouter une épreuve" });
    await last.evaluate((el) => el.scrollIntoView({ block: "end" }));
    await page.locator("[data-floating-action]").evaluate((el) => el.closest("section")?.querySelectorAll("div").forEach((d) => d.scrollTo(0, 99999)));
    const box = await last.boundingBox();
    const plus = await page.getByRole("button", { name: "Ajouter un devoir" }).boundingBox();
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(plus?.y ?? 0);
    await check(page, `bas-${colorScheme}`);

    // Petits écrans, texte du téléphone agrandi : rien ne dépasse sur le côté
    for (const width of [320, 375, 393]) {
      for (const scale of [100, 150]) {
        await page.setViewportSize({ width, height: 812 });
        await page.evaluate((s) => document.documentElement.style.setProperty("-webkit-text-size-adjust", `${String(s)}%`), scale);
        const over = await page.evaluate(() => Array.from(document.querySelectorAll("main, main *")).filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== "visible" && !/srOnly/.test(e.className.toString())).map((e) => e.className.toString()));
        expect(over, `${String(width)} px, ${String(scale)} %`).toEqual([]);
        if (SHOTS !== undefined) await page.screenshot({ path: `${SHOTS}/taille-${colorScheme}-${String(width)}-${String(scale)}.png` });
      }
    }

    await page.goto(`${APP}#/schedule`);
    await expect(page.getByRole("button", { name: /^Mathématiques, 9h30/ })).toBeVisible();
    await check(page, `horaire-${colorScheme}`);
    await context.close();
  });
}
