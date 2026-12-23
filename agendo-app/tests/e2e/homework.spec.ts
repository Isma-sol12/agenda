/* =========================================================
   Devoirs — liste (étape 3.4.2) dans le vrai navigateur, à l'heure de
   Genève : cinq groupes, pastille de l'onglet, « Fait » et « Annuler »,
   rechargement, filtres gardés dans l'adresse, hors ligne, passage de
   minuit, deux onglets ouverts en même temps.
   Feuille d'ajout et de modification (étape 3.4.3) : ajout réel par
   l'interface avec « Prochain cours » tiré de l'horaire, modification,
   suppression puis « Annuler », abandon confirmé, hors ligne.
   ========================================================= */
import { expect, test, type Page } from "@playwright/test";
import { addCourse, APP, completeCollegeSetup, insertHomework, readStore } from "./setup";

test.use({ timezoneId: "Europe/Zurich" });

interface StoredHomework {
  text: string;
  dueDate: string;
  priority: number;
  doneAt?: string;
  deletedAt?: string;
}

/** Jeudi 3 décembre 2026 : un devoir par groupe, plus un devoir déjà fait. */
async function openWithHomework(page: Page, time = "2026-12-03T10:00:00+01:00") {
  await page.clock.install({ time: new Date(time) });
  await completeCollegeSetup(page);
  await insertHomework(page, [
    { subject: "maths", text: "Exercices p. 52", dueDate: "2026-12-01" },
    { subject: "francais", text: "Fiche de lecture ch. 3", dueDate: "2026-12-03" },
    { subject: "anglais", text: "Essay « My hero »", dueDate: "2026-12-04" },
    { subject: "maths", text: "Série 3, ex. 1 à 8", dueDate: "2026-12-06", priority: 3 },
    { subject: "histoire", text: "Exposé sur la Révolution", dueDate: "2026-12-14", priority: 1 },
    { subject: "francais", text: "Résumé déjà rendu", dueDate: "2026-12-02", doneAt: "2026-12-02T17:00:00.000Z" },
  ]);
  await page.goto(`${APP}#/homework`);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Devoirs");
}

const sections = (page: Page) => page.getByRole("heading", { level: 2 });
const box = (page: Page, text: string) => page.getByRole("checkbox", { name: `Fait : ${text}` });

test("cinq groupes, pastille ; « Fait », « Annuler », puis fait pour de bon : gardé après rechargement", async ({ page }) => {
  await openWithHomework(page);
  await expect(sections(page)).toHaveText(["En retard", "Aujourd'hui", "Demain · vendredi", "Cette semaine", "Plus tard"]);
  await expect(page.getByText("Résumé déjà rendu", { exact: true })).toHaveCount(0);
  const tab = page.getByRole("link", { name: "Devoirs 2 à rendre aujourd'hui ou en retard" });
  await expect(tab).toContainText("2");

  await box(page, "Fiche de lecture ch. 3").click();
  await expect(page.getByRole("status")).toContainText("« Fiche de lecture ch. 3 » : fait.");
  await expect(page.getByText("Fiche de lecture ch. 3", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Devoirs 1 à rendre aujourd'hui ou en retard" })).toBeVisible();
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(box(page, "Fiche de lecture ch. 3")).not.toBeChecked();
  await expect(page.getByRole("link", { name: "Devoirs 2 à rendre aujourd'hui ou en retard" })).toBeVisible();

  await box(page, "Exercices p. 52").click();
  await expect(page.getByText("Exercices p. 52", { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(sections(page)).toHaveText(["Aujourd'hui", "Demain · vendredi", "Cette semaine", "Plus tard"]);
  const stored = await readStore<StoredHomework>(page, "homework");
  expect(stored.find((h) => h.text === "Exercices p. 52")?.doneAt).toBeDefined();
  expect(stored.find((h) => h.text === "Fiche de lecture ch. 3")?.doneAt).toBeUndefined();
});

test("filtres : statut et matière, gardés dans l'adresse et après rechargement ; « Faits » : remettre à faire", async ({ page }) => {
  await openWithHomework(page);
  await page.getByRole("button", { name: "En retard · 1" }).click();
  await expect(sections(page)).toHaveText(["En retard"]);
  await page.getByRole("button", { name: "Faits" }).click();
  await expect(sections(page)).toHaveText(["Faits"]);
  await page.getByRole("combobox", { name: "Matière" }).selectOption({ label: "Français" });
  await expect(page).toHaveURL(/#\/homework\?status=done&subject=/);
  await page.reload();
  await expect(page.getByRole("button", { name: "Faits" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("combobox", { name: "Matière" })).toHaveValue(/.+/);
  await expect(box(page, "Résumé déjà rendu")).toBeChecked();
  await box(page, "Résumé déjà rendu").click();
  await expect(page.getByRole("status")).toContainText("remis à faire");
  await expect(page.getByRole("heading", { level: 2, name: "Aucun devoir fait" })).toBeVisible();
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(box(page, "Résumé déjà rendu")).toBeChecked();
  const stored = await readStore<StoredHomework>(page, "homework");
  expect(stored.find((h) => h.text === "Résumé déjà rendu")?.doneAt).toBe("2026-12-02T17:00:00.000Z");
});

test("filtres : deux choix rapides sur un téléphone lent (processeur ×6) : statut et matière gardés dans l'adresse et à l'écran", async ({ page }) => {
  await openWithHomework(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 });
  const status = page.getByRole("group", { name: "Afficher" });
  const subject = page.getByRole("combobox", { name: "Matière" });
  const check = async (pressed: string, label: string) => {
    await expect(page).toHaveURL(new RegExp(`status=${pressed === "Tous" ? "all" : "done"}&subject=`));
    await expect(status.getByRole("button", { name: pressed })).toHaveAttribute("aria-pressed", "true");
    await expect(subject.locator("option:checked")).toHaveText(label);
  };
  // Les deux choix dans la même tâche : aucun affichage entre eux (cas le plus défavorable)
  await page.goto(`${APP}#/homework?status=done`);
  await expect(status.getByRole("button", { name: "Faits" })).toHaveAttribute("aria-pressed", "true");
  await page.evaluate(() => {
    const all = Array.from(document.querySelectorAll<HTMLButtonElement>("[role=group] button")).find((b) => b.textContent === "Tous");
    const select = document.querySelector<HTMLSelectElement>("#homework-subject");
    if (all === undefined || select === null) throw new Error("filtres absents");
    all.click();
    const maths = Array.from(select.options).find((o) => o.textContent === "Mathématiques");
    if (maths === undefined) throw new Error("Mathématiques absente");
    select.value = maths.value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await check("Tous", "Mathématiques");
  // Comme un élève pressé : trois fois de suite, sans attendre l'affichage entre les deux choix
  for (const [pressed, label] of [["Faits", "Français"], ["Tous", "Histoire"], ["Faits", "Mathématiques"]] as const) {
    await status.getByRole("button", { name: pressed }).click();
    await subject.selectOption({ label });
    await check(pressed, label);
  }
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
});

test("hors ligne : la liste s'affiche et « Fait » est enregistré sur l'appareil", async ({ page, context }) => {
  await openWithHomework(page);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(sections(page).first()).toHaveText("En retard");
  await box(page, "Série 3, ex. 1 à 8").click();
  await expect(page.getByText("Série 3, ex. 1 à 8", { exact: true })).toHaveCount(0);
  await page.reload();
  await page.getByRole("button", { name: "Faits" }).click();
  await expect(box(page, "Série 3, ex. 1 à 8")).toBeChecked();
  await context.setOffline(false);
});

test("minuit : les devoirs changent de groupe et la pastille suit, sans recharger", async ({ page }) => {
  await openWithHomework(page, "2026-12-03T23:59:00+01:00");
  await expect(sections(page)).toHaveText(["En retard", "Aujourd'hui", "Demain · vendredi", "Cette semaine", "Plus tard"]);
  await page.clock.fastForward("02:00");
  await expect(sections(page)).toHaveText(["En retard", "Aujourd'hui", "Cette semaine", "Plus tard"]);
  await expect(page.getByRole("link", { name: "Devoirs 3 à rendre aujourd'hui ou en retard" })).toBeVisible();
});

test("deux onglets : « Fait » dans l'un, l'autre se met à jour seul", async ({ page, context }) => {
  await openWithHomework(page);
  const other = await context.newPage();
  await other.goto(`${APP}#/homework`);
  await expect(other.getByText("Essay « My hero »")).toBeVisible();
  await box(page, "Essay « My hero »").click();
  await expect(other.getByText("Essay « My hero »", { exact: true })).toHaveCount(0);
  await other.close();
});

/* ---------- Feuille d'ajout et de modification (3.4.3) ---------- */

const sheet = (page: Page, name: string) => page.getByRole("dialog", { name });

test("ajout par la feuille : matière, texte sur deux lignes, « Prochain cours » de l'horaire, priorité haute ; gardé après rechargement", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-03T10:00:00+01:00") });
  await completeCollegeSetup(page);
  await page.goto(`${APP}#/schedule`);
  await addCourse(page, { subject: "📐 Mathématiques", day: "lundi", from: "H1", to: "H1" });
  await page.getByRole("link", { name: /^Devoirs/ }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Aucun devoir" })).toBeVisible();

  await page.getByRole("button", { name: "Ajouter un devoir" }).click();
  const form = sheet(page, "Nouveau devoir");
  await form.getByRole("radio", { name: /Mathématiques/ }).click();
  await form.getByRole("textbox", { name: "À faire" }).fill("Série 3\nexercices 1 à 8");
  const next = form.getByRole("radio", { name: /^Prochain cours/ });
  await expect(next).toHaveAccessibleName("Prochain cours Lu 7 déc. · 8h15");
  await next.click();
  await form.getByRole("radio", { name: "Haute" }).click();
  await form.getByRole("button", { name: "Ajouter le devoir" }).click();
  await expect(form).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText("« Série 3 » ajouté.");

  await page.reload();
  await expect(page.getByRole("heading", { level: 2, name: "Plus tard" })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Série 3" })).toContainText("Priorité haute");
  const stored = await readStore<StoredHomework>(page, "homework");
  expect(stored).toHaveLength(1);
  expect(stored[0]).toMatchObject({ text: "Série 3\nexercices 1 à 8", dueDate: "2026-12-07", priority: 3 });
});

test("modification (valeurs reprises), suppression confirmée puis « Annuler » ; abandon d'une saisie confirmé", async ({ page }) => {
  await openWithHomework(page);
  await page.getByRole("button", { name: /^Modifier : Exposé sur la Révolution/ }).click();
  const edit = sheet(page, "Modifier le devoir");
  await expect(edit.getByRole("textbox", { name: "À faire" })).toHaveValue("Exposé sur la Révolution");
  await expect(edit.getByRole("radio", { name: /Histoire/ })).toBeChecked();
  await expect(edit.getByRole("radio", { name: "Basse" })).toBeChecked();
  await expect(edit.getByRole("radio", { name: /Autre/ })).toBeChecked();
  await expect(edit.getByRole("textbox", { name: "Date limite" })).toHaveValue("14.12.2026");
  await edit.getByRole("textbox", { name: "Date limite" }).fill("16.12.2026");
  await edit.getByRole("radio", { name: "Normale" }).click();
  await edit.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByRole("status")).toContainText("« Exposé sur la Révolution » modifié.");
  let stored = await readStore<StoredHomework>(page, "homework");
  expect(stored.find((h) => h.text === "Exposé sur la Révolution")).toMatchObject({ dueDate: "2026-12-16", priority: 2 });

  await page.getByRole("button", { name: /^Modifier : Exposé sur la Révolution/ }).click();
  await sheet(page, "Modifier le devoir").getByRole("button", { name: "Supprimer le devoir" }).click();
  const confirm = page.getByRole("alertdialog", { name: "Supprimer ce devoir ?" });
  await confirm.getByRole("button", { name: "Supprimer" }).click();
  await expect(page.getByRole("status")).toContainText("« Exposé sur la Révolution » supprimé.");
  await expect(page.getByText("Exposé sur la Révolution", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(page.getByText("Exposé sur la Révolution", { exact: true })).toBeVisible();
  stored = await readStore<StoredHomework>(page, "homework");
  expect(stored.find((h) => h.text === "Exposé sur la Révolution")?.deletedAt).toBeUndefined();

  // Saisie commencée puis Échap : confirmation, rien n'est créé
  await page.getByRole("button", { name: "Ajouter un devoir" }).click();
  const add = sheet(page, "Nouveau devoir");
  await add.getByRole("radio", { name: /Français/ }).click();
  await add.getByRole("textbox", { name: "À faire" }).fill("Brouillon");
  await page.keyboard.press("Escape");
  await page.getByRole("alertdialog", { name: "Abandonner ce devoir ?" }).getByRole("button", { name: "Abandonner" }).click();
  await expect(add).toHaveCount(0);
  stored = await readStore<StoredHomework>(page, "homework");
  expect(stored.some((h) => h.text === "Brouillon")).toBe(false);
});

test("hors ligne : ajouter et modifier un devoir, gardés sur l'appareil", async ({ page, context }) => {
  await openWithHomework(page);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole("button", { name: "Ajouter un devoir" }).click();
  const add = sheet(page, "Nouveau devoir");
  await add.getByRole("radio", { name: /Français/ }).click();
  await add.getByRole("textbox", { name: "À faire" }).fill("Ajouté hors ligne");
  await add.getByRole("radio", { name: /^Demain/ }).click();
  await add.getByRole("button", { name: "Ajouter le devoir" }).click();
  await expect(page.getByText("Ajouté hors ligne", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /^Modifier : Essay/ }).click();
  await sheet(page, "Modifier le devoir").getByRole("radio", { name: "Haute" }).click();
  await sheet(page, "Modifier le devoir").getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByRole("status")).toContainText("modifié.");
  await page.reload();
  await expect(page.getByText("Ajouté hors ligne", { exact: true })).toBeVisible();
  const stored = await readStore<StoredHomework>(page, "homework");
  expect(stored.find((h) => h.text === "Ajouté hors ligne")).toMatchObject({ dueDate: "2026-12-04", priority: 2 });
  expect(stored.find((h) => h.text === "Essay « My hero »")?.priority).toBe(3);
  await context.setOffline(false);
});

/* ---------- Message temporaire : ne masque ni le bouton « ＋ » ni la barre d'onglets ---------- */

interface Box { x: number; y: number; width: number; height: number }
const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

for (const colorScheme of ["light", "dark"] as const) {
  test(`thème ${colorScheme === "light" ? "clair" : "sombre"} : le message passe au-dessus du bouton « ＋ » et de la barre d'onglets, tous deux utilisables`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await openWithHomework(page);
    const fab = page.getByRole("button", { name: "Ajouter un devoir" });
    const nav = page.getByRole("navigation");
    const toast = page.getByRole("status").locator("> div");

    await box(page, "Fiche de lecture ch. 3").click();
    await expect(toast).toContainText("fait.");
    // Mesure une fois l'animation d'apparition terminée
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
    const [t, f, n] = [must(await toast.boundingBox()), must(await fab.boundingBox()), must(await nav.boundingBox())];
    expect(overlaps(t, f), "message sur le bouton « ＋ »").toBe(false);
    expect(overlaps(t, n), "message sur la barre d'onglets").toBe(false);
    expect(t.y + t.height).toBeLessThanOrEqual(f.y);
    // Le point le plus haut du bouton et un onglet restent touchables pendant le message
    expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest("button")?.getAttribute("aria-label"), { x: f.x + f.width / 2, y: f.y + 2 })).toBe("Ajouter un devoir");
    await fab.click();
    await expect(page.getByRole("dialog", { name: "Nouveau devoir" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(toast).toBeVisible();
    await page.getByRole("link", { name: "Horaire" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Horaire");

    // Sans bouton flottant (autre onglet) : le message reste juste au-dessus de la barre, sans la couvrir
    await page.getByRole("link", { name: /^Devoirs/ }).click();
    await box(page, "Exercices p. 52").click();
    await expect(toast).toContainText("fait.");
    await page.getByRole("link", { name: "Horaire" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Horaire");
    const gap = async () => must(await nav.boundingBox()).y - must(await toast.boundingBox()).y - must(await toast.boundingBox()).height;
    // Le message descend (0,2 s) une fois l'onglet affiché : on attend sa place finale
    await expect.poll(gap).toBeLessThan(30);
    expect(await gap(), "message sur la barre d'onglets (sans bouton « ＋ »)").toBeGreaterThanOrEqual(0);
  });
}

function must<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error("élément absent");
  return value;
}
