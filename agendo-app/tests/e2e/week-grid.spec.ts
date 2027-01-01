/* =========================================================
   Horaire dans le vrai navigateur : mesures et gestes.
   - Rien ne dépasse ni ne se coupe à 320, 375 et 393 px, avec le texte
     normal ou agrandi (125 et 150 %), en clair comme en sombre, avec cinq
     ou sept jours, des noms longs et des cours simultanés ;
   - cases d'au moins 44 px de haut, sans chevauchement ;
   - vue semaine : balayer change de semaine ; vue jour : glisser change
     de jour, et la barre d'onglets ne bouge pas en descendant.
   Les règles de placement sont dans schedule.test.ts et WeekGrid.test.tsx.
   ========================================================= */
import { expect, test, type Page } from "@playwright/test";
import { addCourse, APP, completeCollegeSetup, showWeek } from "./setup";

test.use({ timezoneId: "Europe/Zurich", hasTouch: true, isMobile: true });

const SCHOOL_WEEK = [
  { subject: "📐 Mathématiques", day: "lundi", from: "8h15", to: "9h15", room: "B204" },
  { subject: "📖 Français", day: "lundi", from: "10h00", to: "10h45", room: "A1" },
  { subject: "🧬 Biologie", day: "mercredi", from: "8h15", to: "9h15", room: "C12" },
  // même heure que la biologie : ils partagent une case
  { subject: "🧪 Chimie", day: "mercredi", from: "8h15", to: "9h00", room: "L2" },
  { subject: "⚛️ Physique", day: "mercredi", from: "13h30", to: "14h15", room: "P3" },
  { subject: "🏃 Éducation physique", day: "jeudi", from: "10h10", to: "10h55", room: "Salle polyvalente 12" },
];
const WEEKEND = [
  { subject: "🏛️ Histoire", day: "samedi", from: "9h00", to: "10h00", room: "B1" },
  { subject: "🎵 Musique", day: "dimanche", from: "10h00", to: "10h20", room: "M1" },
];

async function open(page: Page, courses: readonly (typeof SCHOOL_WEEK)[number][]) {
  await page.clock.setFixedTime(new Date("2026-12-02T08:30:00+01:00"));
  await completeCollegeSetup(page);
  await page.goto(`${APP}#/schedule`);
  for (const c of courses) await addCourse(page, c);
}

/** Agrandit le texte comme le réglage de l'iPhone (les boîtes ne changent pas). */
async function setTextSize(page: Page, percent: number) {
  // Par le DOM : une balise <style> serait refusée par la politique de sécurité de l'app
  await page.evaluate((p) => {
    document.documentElement.style.setProperty("-webkit-text-size-adjust", `${String(p)}%`);
  }, percent);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

/** Tout ce qui dépasse, se coupe ou se chevauche dans l'écran affiché. */
const PROBLEMS = () => {
  const found: string[] = [];
  const width = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > width) found.push("la page défile de côté");
  const shown = (el: Element) => el.closest("[inert]") === null && el.getClientRects().length > 0;
  const text = (el: Element) => el.getAttribute("aria-label") ?? (el.textContent ?? "").slice(0, 60);
  const page = document.querySelector('[data-look="horaire"]') as HTMLElement;
  for (const el of Array.from(page.querySelectorAll("button, h2, h3, b, s, small, a"))) {
    if (!shown(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.left < -0.5 || r.right > width + 0.5) found.push(`hors de l'écran : ${text(el)}`);
    const parent = el.closest("button");
    if (parent !== null && parent !== el) {
      const p = parent.getBoundingClientRect();
      if (r.left < p.left - 0.5 || r.right > p.right + 0.5 || r.top < p.top - 0.5 || r.bottom > p.bottom + 0.5) found.push(`dépasse de son bouton : ${text(el)}`);
    }
  }
  // Boutons et liens de l'en-tête : aucun ne recouvre un autre
  const controls = Array.from(page.querySelectorAll('[class*="_head_"] button, [class*="_head_"] a')).filter(shown).map((el) => ({ name: text(el), r: el.getBoundingClientRect() }));
  const cells = Array.from(page.querySelectorAll("li button")).filter(shown).map((el) => ({ name: text(el), r: el.getBoundingClientRect() }));
  for (const { name, r } of cells) if (r.height < 43.5) found.push(`trop petit : ${name}`);
  // Un mot coupé : plus de lignes que de mots (« Mathématiq-ues »)
  for (const el of Array.from(page.querySelectorAll('[class*="_bigName_"] span')).filter(shown)) {
    const range = document.createRange();
    range.selectNodeContents(el.firstChild as Text);
    const lines = new Set(Array.from(range.getClientRects()).map((r) => Math.round(r.top))).size;
    if (lines > text(el).split(" ").length || (el.parentElement as HTMLElement).scrollWidth > (el.parentElement as HTMLElement).clientWidth) found.push(`mot coupé : ${text(el)}`);
  }
  [...controls, ...cells].forEach((a, i, all) => {
    for (const b of all.slice(i + 1)) {
      if (Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left) > 0.5 && Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top) > 0.5) found.push(`se chevauchent : ${a.name} × ${b.name}`);
    }
  });
  const nav = document.querySelector("nav") as HTMLElement;
  const links = Array.from(nav.querySelectorAll("a")).map((a) => a.getBoundingClientRect());
  links.forEach((r, i) => {
    if (r.left < nav.getBoundingClientRect().left - 0.5 || r.right > nav.getBoundingClientRect().right + 0.5) found.push(`onglet ${String(i)} hors de la barre`);
    const next = links[i + 1];
    if (next !== undefined && next.left < r.right - 0.5) found.push(`onglets ${String(i)} et ${String(i + 1)} se chevauchent`);
  });
  return found;
};

for (const [name, courses, columns] of [["cinq jours", SCHOOL_WEEK, 5], ["sept jours", [...SCHOOL_WEEK, ...WEEKEND], 7]] as const) {
  test(`${name} : rien ne dépasse, à trois largeurs, trois tailles de texte et deux thèmes`, async ({ page }) => {
    test.setTimeout(90_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page, courses);
    for (const view of ["Jour", "Semaine"]) {
      await page.getByRole("button", { name: view, exact: true }).click();
      if (view === "Semaine") await expect(page.getByRole("region", { name: / déc\.$| nov\.$/ })).toHaveCount(columns);
      for (const width of [320, 375, 393]) {
        await page.setViewportSize({ width, height: width === 393 ? 740 : 690 });
        for (const size of [100, 125, 150]) {
          for (const colorScheme of ["light", "dark"] as const) {
            await page.emulateMedia({ colorScheme });
            await setTextSize(page, size);
            await expect.poll(() => page.evaluate(PROBLEMS), { message: `${view}, ${String(width)} px, texte ${String(size)} %, ${colorScheme}`, timeout: 3000 }).toEqual([]);
          }
        }
      }
      // Le réglage agit vraiment (sinon tout ce qui précède ne prouverait rien)
      const widthAt = async (size: number) => { await setTextSize(page, size); return page.getByRole("button", { name: "Semaine", exact: true }).evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().width; }); };
      expect(await widthAt(150)).toBeGreaterThan(1.3 * (await widthAt(100)));
    }
    expect(errors).toEqual([]);
  });
}

test("cours simultanés : chacun s'ouvre au toucher ; les noms rapetissent avant d'être abrégés", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 690 });
  await open(page, SCHOOL_WEEK);
  await showWeek(page);
  for (const [label, title] of [[/^Bio(?:logie)? C12/, "Biologie"], [/^Chimie L2/, "Chimie"]] as const) {
    await page.getByRole("button", { name: label }).tap();
    await expect(page.getByRole("dialog", { name: title })).toBeVisible();
    await page.getByRole("button", { name: "Fermer", exact: true }).tap();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  const french = page.getByRole("button", { name: /^Français/ });
  await expect(french.getByText("Français", { exact: true })).toBeVisible();
  await setTextSize(page, 150);
  await expect(french.getByText("Franç.")).toBeVisible();
  await expect(french.getByText("Français", { exact: true })).toBeHidden();
});

/** Un doigt qui glisse (vrai toucher, Chromium). */
async function drag(page: Page, from: { x: number; y: number }, by: { x?: number; y?: number }) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", k: number) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: from.x + (by.x ?? 0) * k, y: from.y + (by.y ?? 0) * k }] });
  await send("touchStart", 0);
  for (let i = 1; i <= 10; i++) {
    await send("touchMove", i / 10);
    await page.waitForTimeout(16);
  }
  await send("touchEnd", 1);
  await cdp.detach();
}

test("vue semaine : balayer change de semaine, un geste vertical non", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 });
  await open(page, SCHOOL_WEEK.slice(0, 2));
  await showWeek(page);
  const title = page.getByRole("heading", { level: 2 });
  await expect(title).toHaveText("30 nov. au 4 déc.");
  await drag(page, { x: 300, y: 450 }, { x: -200 });
  await expect(title).toHaveText("7 au 11 déc.");
  await drag(page, { x: 300, y: 450 }, { y: -150, x: -80 });
  await expect(title).toHaveText("7 au 11 déc.");
  await drag(page, { x: 100, y: 450 }, { x: 200 });
  await expect(title).toHaveText("30 nov. au 4 déc.");
});

test("vue jour : glisser change de jour, toucher un jour y va ; un seul jour est accessible à la fois", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 });
  await open(page, SCHOOL_WEEK);
  const title = page.getByRole("heading", { level: 2 });
  await expect(title).toHaveText("Mercredi 2 décembre");
  await drag(page, { x: 300, y: 380 }, { x: -220 });
  await expect(title).toHaveText("Jeudi 3 décembre");
  await expect(page.getByRole("button", { name: /^(?:Gym|Éducation physique)/ })).toBeInViewport();
  await expect(page.getByRole("button", { name: /^Bio(?:logie)?/ })).toHaveCount(0);
  await page.getByRole("button", { name: "lun. 30 (lundi 30 nov.)" }).tap();
  await expect(title).toHaveText("Lundi 30 novembre");
  await expect(page.getByRole("button", { name: /^Math(?:s|ématiques)/ })).toBeInViewport();
  await expect(page.getByRole("button", { name: "lun. 30 (lundi 30 nov.)" })).toHaveAttribute("aria-pressed", "true");
  // Téléphone tourné : le même jour reste affiché
  await page.setViewportSize({ width: 740, height: 390 });
  await expect(title).toHaveText("Lundi 30 novembre");
  await expect(page.getByRole("button", { name: /^Math(?:s|ématiques)/ })).toBeInViewport();
});

test("vue jour, téléphone lent : toucher un jour éloigné y va, sans s'arrêter ni revenir en route", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 });
  await open(page, SCHOOL_WEEK);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 20 });
  const title = page.getByRole("heading", { level: 2 });
  for (const [day, shown] of [["lun. 30", "Lundi 30 novembre"], ["ven. 4", "Vendredi 4 décembre"], ["lun. 30", "Lundi 30 novembre"], ["ven. 4", "Vendredi 4 décembre"]] as const) {
    await page.getByRole("button", { name: day }).tap();
    await expect(title).toHaveText(shown);
    await expect.poll(() => page.evaluate(() => {
      const el = document.querySelector("section[aria-label]")?.parentElement as HTMLElement;
      return el.scrollLeft / el.clientWidth;
    })).toBe(day === "lun. 30" ? 0 : 4);
  }
});

test("barre d'onglets : ne change pas en descendant, et le premier toucher change d'onglet", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 560 });
  const hours = [["8h15", "9h00"], ["9h05", "9h50"], ["10h10", "10h55"], ["11h00", "11h45"], ["13h30", "14h15"], ["14h20", "15h05"]] as const;
  await open(page, hours.map(([from, to]) => ({ subject: "📐 Mathématiques", day: "mercredi", from, to, room: "B204" })));
  const nav = page.getByRole("navigation");
  // Place et forme de la barre et de tous ses onglets
  const shape = () => nav.evaluate((el) => JSON.stringify([el, ...Array.from(el.querySelectorAll("a, span"))].map((e) => [e.getBoundingClientRect(), getComputedStyle(e).clipPath])));
  const list = page.getByRole("region", { name: /mercredi/ });
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  const before = await shape();
  await drag(page, { x: 180, y: 370 }, { y: -160 });
  await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBeGreaterThan(50);
  expect(await shape()).toBe(before);
  await page.waitForTimeout(600); // fin de l'élan : pendant l'élan, un toucher ne fait qu'arrêter la liste
  expect(await shape()).toBe(before);
  await page.getByRole("link", { name: "Matières" }).tap();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Matières");
});
