/* Choix Automatique / Clair / Sombre (Réglages) : appliqué tout de suite, gardé au redémarrage, lisible */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { APP, completeQuickSetup } from "./setup";

const theme = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme);

for (const [scheme, label, chosen] of [["light", "Sombre", "dark"], ["dark", "Clair", "light"]] as const) {
  test(`téléphone en ${scheme}, choix « ${label} » : gagne sur le téléphone, tient au redémarrage, retour à automatique`, async ({ browser }) => {
    const context = await browser.newContext({ colorScheme: scheme, viewport: { width: 320, height: 800 } });
    const page = await context.newPage();
    await completeQuickSetup(page);
    await page.goto(`${APP}#/settings`);
    const group = page.getByRole("group", { name: "Apparence" });
    await expect(group.getByRole("radio", { name: "Automatique" })).toBeChecked();
    expect(await theme(page)).toBe(scheme);
    await group.getByRole("radio", { name: label }).click();
    await expect.poll(() => theme(page)).toBe(chosen);
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

    // Dès le démarrage, avant l'ouverture de la base
    await page.reload({ waitUntil: "domcontentloaded" });
    expect(await theme(page)).toBe(chosen);
    await expect(group.getByRole("radio", { name: label })).toBeChecked();

    await group.getByRole("radio", { name: "Automatique" }).click();
    await expect.poll(() => theme(page)).toBe(scheme);
    await page.emulateMedia({ colorScheme: chosen });
    await expect.poll(() => theme(page)).toBe(chosen);
    await context.close();
  });
}
