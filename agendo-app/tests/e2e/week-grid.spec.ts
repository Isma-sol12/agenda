/* =========================================================
   Grille de la vue semaine (refonte, étape 3, passe de correction) :
   mesures dans le vrai navigateur, à 320 et 390 px, semaine de 7 jours.
   - cours courts (10, 20, 30 minutes) : nom et salle identifiables ;
   - trois cours simultanés : chacun (≥ 52 px) reste assez large pour être lu ;
   - défilement horizontal commun de l'en-tête et de la grille, colonnes
     alignées avant et après, colonne des heures figée ;
   - aucun chevauchement, aucune page qui déborde, cibles ≥ 24 px (WCAG 2.5.8),
     ouverture de la fiche au toucher.
   Les règles de calcul sont dans schedule.test.ts et WeekGrid.test.tsx.
   ========================================================= */
import { expect, test, type Page } from "@playwright/test";
import { addCourse, APP, completeCollegeSetup } from "./setup";

test.use({ timezoneId: "Europe/Zurich", hasTouch: true, isMobile: true });

const COURSES = [
  // lundi : 60, 20 et 10 minutes, un seul cours à la fois
  { subject: "📐 Mathématiques", day: "lundi", from: "8h15", to: "9h15", room: "B204" },
  { subject: "🇬🇧 Anglais", day: "lundi", from: "9h30", to: "9h50", room: "BE05" },
  { subject: "📖 Français", day: "lundi", from: "10h00", to: "10h10", room: "A1" },
  // mercredi : trois cours simultanés
  { subject: "🧬 Biologie", day: "mercredi", from: "8h15", to: "9h15", room: "C12" },
  { subject: "🧪 Chimie", day: "mercredi", from: "8h30", to: "9h00", room: "L2" },
  { subject: "⚛️ Physique", day: "mercredi", from: "8h45", to: "9h45", room: "P3" },
  // jeudi : 30 minutes, salle longue
  { subject: "🏃 Éducation physique", day: "jeudi", from: "10h10", to: "10h40", room: "Salle polyvalente 12" },
  // week-end : la semaine passe à sept jours
  { subject: "📐 Mathématiques", day: "samedi", from: "9h00", to: "10h00", room: "B1" },
  { subject: "🎵 Musique", day: "dimanche", from: "10h00", to: "10h20", room: "M1" },
];

async function openWeek(page: Page) {
  await page.clock.setFixedTime(new Date("2026-12-02T09:30:00+01:00"));
  await completeCollegeSetup(page);
  await page.goto(`${APP}#/schedule`);
  for (const c of COURSES) await addCourse(page, c);
  await expect(page.locator('[class*="_column_"]')).toHaveCount(7);
}

const MEASURE = () => {
  const rect = (e: Element) => e.getBoundingClientRect();
  const week = document.querySelector('[class*="_week_"]') as HTMLElement;
  const scroller = week.querySelector('[class*="_weekScroll_"]') as HTMLElement;
  const head = week.querySelector('[class*="_weekHead_"]') as HTMLElement;
  const body = week.querySelector('[class*="_weekBody_"]') as HTMLElement;
  const heads = Array.from(head.children).slice(1).map(rect);
  const cols = Array.from(body.querySelectorAll('[class*="_column_"]')).map(rect);
  const items = Array.from(body.querySelectorAll<HTMLElement>('[class*="_blockItem_"]'));
  const buttons = items.map((li) => li.querySelector("button") as HTMLElement);
  const overlap = (a: DOMRect, b: DOMRect) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
  const overlaps: string[] = [];
  buttons.forEach((a, i) => buttons.slice(i + 1).forEach((b) => { if (overlap(rect(a), rect(b))) overlaps.push(`${a.getAttribute("aria-label")} × ${b.getAttribute("aria-label")}`); }));
  const blocks = buttons.map((b) => {
    const r = rect(b);
    const name = b.querySelector('[class*="_blockName_"]') as HTMLElement;
    const room = b.querySelector('[class*="_blockRoom_"]') as HTMLElement | null;
    const nr = rect(name);
    const rr = room === null ? null : rect(room);
    return {
      label: b.getAttribute("aria-label") ?? "",
      w: r.width, h: r.height,
      nameShown: nr.height > 0 && nr.width > 0 && nr.bottom <= r.bottom + 0.5 && nr.top >= r.top - 0.5,
      nameClipped: name.scrollHeight > name.clientHeight + 1,
      roomShown: rr === null ? null : rr.height > 0 && rr.width > 0 && rr.bottom <= r.bottom + 0.5 && rr.top >= r.top - 0.5 && rr.right <= r.right + 0.5,
      roomAfterName: rr === null ? null : rr.top >= nr.bottom - 0.5 || rr.left >= nr.right - 0.5,
    };
  });
  return {
    scrollable: scroller.scrollWidth > scroller.clientWidth + 1,
    scrollLeft: scroller.scrollLeft,
    maxScroll: scroller.scrollWidth - scroller.clientWidth,
    viewport: window.innerWidth,
    docOverflow: document.documentElement.scrollWidth - window.innerWidth,
    hoursLeft: rect(body.querySelector('[class*="_hours_"]') as Element).left,
    scrollerLeft: rect(scroller).left,
    columns: cols.length,
    maxDx: Math.max(...heads.map((h, i) => Math.abs(h.left - (cols[i] as DOMRect).left))),
    maxDw: Math.max(...heads.map((h, i) => Math.abs(h.width - (cols[i] as DOMRect).width))),
    overlaps,
    blocks,
    styles: {
      roomWhiteSpace: getComputedStyle(body.querySelector('[class*="_blockRoom_"]') as Element).whiteSpace,
      scrollOverflowX: getComputedStyle(scroller).overflowX,
      hoursPosition: getComputedStyle(body.querySelector('[class*="_hours_"]') as Element).position,
      hoursLeft: getComputedStyle(body.querySelector('[class*="_hours_"]') as Element).left,
    },
  };
};

for (const width of [320, 390]) {
  test(`semaine de 7 jours à ${width} px : cours courts et simultanés lisibles, défilement commun`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openWeek(page);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    const start = await page.evaluate(MEASURE);
    // G4 : la grille défile (sept colonnes lisibles), la page, elle, ne déborde pas
    expect(start.columns).toBe(7);
    expect(start.scrollable).toBe(true);
    expect(start.docOverflow).toBeLessThanOrEqual(0);
    expect(start.maxDx).toBeLessThan(0.5);
    expect(start.maxDw).toBeLessThan(0.5);
    // G1 + G2 : chaque bloc montre son nom, puis sa salle, sans que l'un prenne la place de l'autre
    expect(start.blocks).toHaveLength(COURSES.length);
    for (const b of start.blocks) {
      expect(b.nameShown, `nom visible : ${b.label}`).toBe(true);
      if (b.roomShown !== null) {
        expect(b.roomShown, `salle visible : ${b.label}`).toBe(true);
        expect(b.roomAfterName, `salle après le nom : ${b.label}`).toBe(true);
      }
      // G5 : jamais sous la cible minimale de WCAG 2.5.8
      expect(b.h, `hauteur : ${b.label}`).toBeGreaterThanOrEqual(24);
      expect(b.w, `largeur : ${b.label}`).toBeGreaterThanOrEqual(24);
    }
    // G3 : les trois cours simultanés ont chacun au moins 52 px de large (voie de 56 px moins l'interstice)
    for (const b of start.blocks.filter((x) => /mercredi/.test(x.label))) expect(b.w, b.label).toBeGreaterThanOrEqual(52);
    // aucun chevauchement
    expect(start.overlaps).toEqual([]);
    // règles de mise en page qui portent ces garanties, lues sur les styles calculés
    expect(start.styles).toEqual({ roomWhiteSpace: "nowrap", scrollOverflowX: "auto", hoursPosition: "sticky", hoursLeft: "0px" });

    // défilement jusqu'au bout : en-tête et grille restent alignés, colonne des heures figée
    const scroller = page.locator('[class*="_weekScroll_"]');
    await scroller.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
    await expect.poll(() => page.evaluate(MEASURE).then((m) => m.scrollLeft)).toBeGreaterThan(0);
    const end = await page.evaluate(MEASURE);
    expect(end.scrollLeft).toBeCloseTo(end.maxScroll, 0);
    expect(end.maxDx).toBeLessThan(0.5);
    expect(end.maxDw).toBeLessThan(0.5);
    expect(Math.abs(end.hoursLeft - end.scrollerLeft)).toBeLessThan(0.5);
    expect(end.docOverflow).toBeLessThanOrEqual(0);
    expect(end.overlaps).toEqual([]);

    // le toucher ouvre la fiche du cours le plus court (10 minutes), dimanche étant visible au bout du défilement
    await page.getByRole("button", { name: /^Musique M1, 10h00–10h20/ }).tap();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("button", { name: "Fermer", exact: true }).tap();
    await scroller.evaluate((el) => { el.scrollLeft = 0; });
    await page.getByRole("button", { name: /^Français A1, 10h00–10h10/ }).tap();
    await expect(page.getByRole("dialog")).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test("thème sombre : les mêmes mesures tiennent", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await openWeek(page);
  await page.emulateMedia({ colorScheme: "dark" });
  const m = await page.evaluate(MEASURE);
  expect(m.overlaps).toEqual([]);
  expect(m.blocks.every((b) => b.nameShown)).toBe(true);
  expect(m.maxDx).toBeLessThan(0.5);
});
