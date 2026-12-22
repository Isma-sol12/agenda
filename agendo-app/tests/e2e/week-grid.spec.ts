/* =========================================================
   Captures de référence : UPDATE_SCREENSHOTS=1 npm run test:e2e
   génère docs/screenshots/ (non versionnées automatiquement ; à commiter manuellement).
   =========================================================
   Grille de la vue semaine (refonte, étape 3, passes de correction) :
   mesures dans le vrai navigateur, à 320 et 390 px, semaine de 7 jours.
   - durée réelle : un cours de 10 minutes est dessiné sur 10 minutes ;
   - zone à toucher agrandie à part (44 px visés) sans chevauchement ; quand
     44 px sont impossibles, aucun côté ne pouvait grandir (cours collés,
     bord de la grille) ;
   - nom et salle identifiables, y compris pour les cours courts et simultanés ;
   - défilement horizontal commun de l'en-tête et de la grille, colonnes
     alignées avant et après, colonne des heures figée ;
   - geste horizontal : dans une grille qui défile, il la fait défiler et ne
     change JAMAIS de semaine (milieu, bord gauche, bord droit) ; ailleurs il
     change de semaine ;
   - aucun chevauchement, aucune page qui déborde, ouverture de la fiche au toucher.
   Les règles de calcul sont dans touch-zones.test.ts, schedule.test.ts et WeekGrid.test.tsx.
   ========================================================= */
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { addCourse, APP, completeCollegeSetup, completeQuickSetup } from "./setup";

const SHOTS_DIR = join(dirname(fileURLToPath(import.meta.url)), "../../docs/screenshots");
/** Enregistre une capture dans docs/screenshots/ uniquement si UPDATE_SCREENSHOTS=1. */
async function shot(page: Page, name: string) {
  if (!process.env.UPDATE_SCREENSHOTS) return;
  mkdirSync(SHOTS_DIR, { recursive: true });
  await page.screenshot({ path: join(SHOTS_DIR, `${name}.png`), fullPage: false });
}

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
  // vendredi : trois cours de 10 minutes séparés de 5 minutes (cas extrême : aucune place pour 44 px)
  { subject: "🧪 Chimie", day: "vendredi", from: "13h00", to: "13h10", room: "L2" },
  { subject: "🧬 Biologie", day: "vendredi", from: "13h15", to: "13h25", room: "C12" },
  { subject: "🏛️ Histoire", day: "vendredi", from: "13h30", to: "13h40", room: "H4" },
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

/** Mesures prises dans la page : cours (zone, dessin, texte), colonnes, défilement. */
const MEASURE = () => {
  const rect = (e: Element) => e.getBoundingClientRect();
  const week = document.querySelector('[class*="_week_"]') as HTMLElement;
  const scroller = week.querySelector('[class*="_weekScroll_"]') as HTMLElement;
  const head = week.querySelector('[class*="_weekHead_"]') as HTMLElement;
  const body = week.querySelector('[class*="_weekBody_"]') as HTMLElement;
  const bodyRect = rect(body);
  const heads = Array.from(head.children).slice(1).map(rect);
  const cols = Array.from(body.querySelectorAll('[class*="_column_"]')).map(rect);
  const items = Array.from(body.querySelectorAll<HTMLElement>('[class*="_blockItem_"]'));
  const xOverlap = (a: DOMRect, b: DOMRect) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1;
  const yOverlap = (a: DOMRect, b: DOMRect) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
  const blocks = items.map((li) => {
    const button = li.querySelector("button") as HTMLElement;
    const drawing = button.firstElementChild as HTMLElement;
    const label = button.getAttribute("aria-label") ?? "";
    const m = /(\d+)h(\d+)–(\d+)h(\d+)/.exec(label) as RegExpExecArray;
    const minutes = (Number(m[3]) * 60 + Number(m[4])) - (Number(m[1]) * 60 + Number(m[2]));
    const z = rect(li);
    const d = rect(drawing);
    const name = button.querySelector('[class*="_blockName_"]') as HTMLElement | null;
    const room = button.querySelector('[class*="_blockRoom_"]') as HTMLElement | null;
    const nr = name === null ? null : rect(name);
    const rr = room === null ? null : rect(room);
    const inside = (r: DOMRect | null) => r !== null && r.width > 0 && r.height > 0 && r.top >= z.top - 0.5 && r.bottom <= z.bottom + 0.5 && r.left >= z.left - 0.5 && r.right <= z.right + 0.5;
    const outside = button.querySelector<HTMLElement>('[class*="_blockOutside_"]');
    const or = outside === null ? null : rect(outside);
    return {
      label, minutes,
      // texte déporté sur une seule ligne (peu de place) : la salle peut passer à la ligne et être coupée par le cadre, jamais le nom
      oneLine: outside !== null && !/_outsideTwo_/.test(outside.className),
      roomClippedByLabel: or !== null && rr !== null && rr.bottom > or.bottom + 0.5,
      zone: { top: z.top, bottom: z.bottom, left: z.left, right: z.right, w: z.width, h: z.height },
      drawing: { top: d.top, bottom: d.bottom, h: d.height },
      hasName: name !== null, hasRoom: room !== null,
      nameInZone: inside(nr), roomInZone: inside(rr),
      nameClippedV: name !== null && name.scrollHeight > name.clientHeight + 1,
      roomAfterName: nr === null || rr === null ? null : rr.top >= nr.bottom - 0.5 || rr.left >= nr.right - 0.5,
      // le texte ne recouvre ni le dessin ni la zone d'un autre cours
      textHitsOther: [nr, rr].some((r) => r !== null && items.some((o) => o !== li && xOverlap(r, rect(o)) && yOverlap(r, rect(o)))),
      textOutsideDrawing: nr !== null && (nr.bottom <= d.top + 0.5 || nr.top >= d.bottom - 0.5),
    };
  });
  const zoneOverlaps: string[] = [];
  const rects = items.map(rect);
  rects.forEach((a, i) => rects.slice(i + 1).forEach((b, k) => { if (xOverlap(a, b) && yOverlap(a, b)) zoneOverlaps.push(`${blocks[i]?.label} × ${blocks[i + 1 + k]?.label}`); }));
  // 44 px impossibles ? Alors aucun côté ne pouvait grandir d'un pixel
  const blockedSides = blocks.map((b, i) => {
    const z = rects[i] as DOMRect;
    const up = z.top - bodyRect.top < 1.5 || rects.some((o, j) => j !== i && xOverlap(z, o) && o.bottom > z.top - 1.5 && o.bottom <= z.top + 0.5);
    const down = bodyRect.bottom - z.bottom < 1.5 || rects.some((o, j) => j !== i && xOverlap(z, o) && o.top < z.bottom + 1.5 && o.top >= z.bottom - 0.5);
    return { label: b.label, up, down };
  });
  return {
    scrollable: scroller.scrollWidth > scroller.clientWidth + 1,
    scrollLeft: scroller.scrollLeft,
    maxScroll: scroller.scrollWidth - scroller.clientWidth,
    docOverflow: document.documentElement.scrollWidth - window.innerWidth,
    hoursLeft: rect(body.querySelector('[class*="_hours_"]') as Element).left,
    scrollerLeft: rect(scroller).left,
    columns: cols.length,
    maxDx: Math.max(...heads.map((h, i) => Math.abs(h.left - (cols[i] as DOMRect).left))),
    maxDw: Math.max(...heads.map((h, i) => Math.abs(h.width - (cols[i] as DOMRect).width))),
    zoneOverlaps,
    blockedSides,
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
  test(`semaine de 7 jours à ${width} px : durée réelle, zones à toucher, texte lisible, défilement commun`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openWeek(page);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    const start = await page.evaluate(MEASURE);
    await shot(page, `grid-start-${width}w-light`);
    expect(start.columns).toBe(7);
    expect(start.scrollable).toBe(true);
    expect(start.docOverflow).toBeLessThanOrEqual(0);
    expect(start.maxDx).toBeLessThan(0.5);
    expect(start.maxDw).toBeLessThan(0.5);
    expect(start.blocks).toHaveLength(COURSES.length);
    expect(start.styles).toEqual({ roomWhiteSpace: "nowrap", scrollOverflowX: "auto", hoursPosition: "sticky", hoursLeft: "0px" });

    // Durée réelle : le dessin fait 64 px par heure, rien de plus pour un cours court (10 minutes = 10,67 px)
    for (const b of start.blocks) expect(b.drawing.h, `durée réelle : ${b.label}`).toBeCloseTo((b.minutes * 64) / 60, 0);
    expect(start.blocks.some((b) => b.minutes === 10)).toBe(true);

    // Zones à toucher : jamais de chevauchement, au moins 44 px de large, 44 px de haut ou plus aucune place
    expect(start.zoneOverlaps).toEqual([]);
    for (const b of start.blocks) {
      expect(b.zone.w, `largeur : ${b.label}`).toBeGreaterThanOrEqual(44);
      expect(b.zone.top, `contient le dessin : ${b.label}`).toBeLessThanOrEqual(b.drawing.top + 0.5);
      expect(b.zone.bottom, `contient le dessin : ${b.label}`).toBeGreaterThanOrEqual(b.drawing.bottom - 0.5);
    }
    const short = start.blocks.filter((b) => b.zone.h < 43.5);
    for (const b of short) {
      const sides = start.blockedSides.find((x) => x.label === b.label);
      expect(sides, `44 px impossibles pour « ${b.label} » : ni en haut ni en bas il n'y a de place`).toEqual({ label: b.label, up: true, down: true });
    }
    // seuls restent sous 44 px : le cours coincé entre deux cours à 5 minutes, et le dernier de la grille, collé à son bord inférieur
    expect(short.map((b) => b.label.split(",")[0])).toEqual(["Biologie C12", "Histoire H4"]);

    // Texte : nom puis salle pour chaque cours, sans jamais recouvrir un autre cours ; au pire, le nom accessible le dit
    const withoutText = start.blocks.filter((b) => !b.hasName);
    expect(withoutText.map((b) => b.label.split(",")[0])).toEqual(["Biologie C12"]); // coincé entre deux cours à 5 minutes
    for (const b of start.blocks.filter((x) => x.hasName)) {
      expect(b.nameInZone, `nom visible : ${b.label}`).toBe(true);
      expect(b.nameClippedV, `nom entier ou coupé proprement : ${b.label}`).toBe(b.nameClippedV);
      expect(b.hasRoom && !b.oneLine ? b.roomInZone : true, `salle visible : ${b.label}`).toBe(true);
      if (!b.oneLine) expect(b.roomClippedByLabel, `salle entière (nom puis salle sur deux lignes) : ${b.label}`).toBe(false);
      expect(b.roomAfterName ?? true, `salle après le nom : ${b.label}`).toBe(true);
      expect(b.textHitsOther, `texte sur un autre cours : ${b.label}`).toBe(false);
    }
    // les cours de moins de 29 minutes (dessin < 31 px) sortent leur texte du dessin (juste en dessous ou au-dessus)
    for (const b of start.blocks.filter((x) => x.hasName && x.minutes < 29)) expect(b.textOutsideDrawing, b.label).toBe(true);
    // trois cours simultanés : chacun au moins 52 px de large
    for (const b of start.blocks.filter((x) => /mercredi/.test(x.label))) expect(b.zone.w, b.label).toBeGreaterThanOrEqual(52);

    // défilement jusqu'au bout : en-tête et grille alignés, colonne des heures figée
    const scroller = page.locator('[class*="_weekScroll_"]');
    await scroller.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
    await expect.poll(() => page.evaluate(MEASURE).then((m) => m.scrollLeft)).toBeGreaterThan(0);
    const end = await page.evaluate(MEASURE);
    await shot(page, `grid-end-${width}w-light`);
    expect(end.scrollLeft).toBeCloseTo(end.maxScroll, 0);
    expect(end.maxDx).toBeLessThan(0.5);
    expect(end.maxDw).toBeLessThan(0.5);
    expect(Math.abs(end.hoursLeft - end.scrollerLeft)).toBeLessThan(0.5);
    expect(end.docOverflow).toBeLessThanOrEqual(0);
    expect(end.zoneOverlaps).toEqual([]);

    // Toucher : dimanche (10 minutes de large visible au bout du défilement) puis le cours de 10 minutes de lundi,
    // en touchant la zone agrandie (à côté du dessin, pas dessus)
    await page.getByRole("button", { name: /^Musique M1, 10h00–10h20/ }).tap();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByRole("button", { name: "Fermer", exact: true }).tap();
    await scroller.evaluate((el) => { el.scrollLeft = 0; });
    const tenMinutes = page.getByRole("button", { name: /^Français A1, 10h00–10h10/ });
    const box = (await tenMinutes.boundingBox()) as { x: number; y: number; width: number; height: number };
    const drawing = start.blocks.find((b) => /^Français A1/.test(b.label)) as (typeof start.blocks)[number];
    expect(box.height).toBeGreaterThanOrEqual(43.5);
    // un point de la zone situé hors du dessin (au-dessous) ouvre bien la fiche
    await tenMinutes.tap({ position: { x: box.width / 2, y: drawing.drawing.bottom - drawing.zone.top + 6 } });
    await expect(page.getByRole("dialog", { name: "Français" })).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test("thème sombre : les mêmes garanties tiennent", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await openWeek(page);
  await page.emulateMedia({ colorScheme: "dark" });
  const m = await page.evaluate(MEASURE);
  await shot(page, "grid-start-320w-dark");
  expect(m.zoneOverlaps).toEqual([]);
  expect(m.blocks.filter((b) => b.hasName).every((b) => b.nameInZone && !b.textHitsOther)).toBe(true);
  expect(m.maxDx).toBeLessThan(0.5);
});

test("trois voies simultanées (mercredi) : largeur, lisibilité, zones", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await openWeek(page);
  // Faire défiler jusqu'à la colonne mercredi (3e colonne, semaine du 2 déc. : lun 1, mar 2, mer 3)
  const scroller = page.locator('[class*="_weekScroll_"]');
  await scroller.evaluate((el) => { el.scrollLeft = 0; });
  const m = await page.evaluate(MEASURE);
  const three = m.blocks.filter((b) => /mercredi/.test(b.label));
  for (const b of three) {
    expect(b.zone.w, `3 voies — largeur : ${b.label}`).toBeGreaterThanOrEqual(52);
    expect(b.zone.h, `3 voies — hauteur ≥ 44 px : ${b.label}`).toBeGreaterThanOrEqual(44);
  }
  await shot(page, "grid-3lanes-390w-light");
  await page.emulateMedia({ colorScheme: "dark" });
  await shot(page, "grid-3lanes-390w-dark");
});

/** Geste de toucher réel (Chromium) : un doigt qui glisse horizontalement de `dx` pixels à partir de (x, y) ; dx > 0 = vers la droite. */
async function swipe(page: Page, x: number, y: number, dx: number) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  const steps = 10;
  for (let i = 1; i <= steps; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + (dx * i) / steps, y }] });
    await page.waitForTimeout(16);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForTimeout(300); // fin de l'inertie
  await cdp.detach();
}

const RANGE = (page: Page) => page.locator('[class*="_weekRange_"] span').first();

test("geste horizontal dans une grille qui défile : il la fait défiler, il ne change jamais de semaine (milieu, bord gauche, bord droit)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await openWeek(page);
  const scroller = page.locator('[class*="_weekScroll_"]');
  const week = await RANGE(page).textContent();
  const point = (await scroller.boundingBox()) as { x: number; y: number; width: number; height: number };
  const x = point.x + point.width / 2;
  const y = point.y + 200;
  const left = () => scroller.evaluate((el) => el.scrollLeft);
  const max = await scroller.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(max).toBeGreaterThan(40);

  // bord gauche : un geste qui tente de revenir en arrière ne bouge rien et ne change pas de semaine
  expect(await left()).toBe(0);
  await swipe(page, x, y, 200);
  expect(await left()).toBe(0);
  await expect(RANGE(page)).toHaveText(week as string);
  // milieu : le geste fait défiler la grille
  await swipe(page, x, y, -120);
  await expect.poll(left).toBeGreaterThan(40);
  await expect(RANGE(page)).toHaveText(week as string);
  // bord droit : un geste vers l'avant au bout de la grille ne passe pas à la semaine suivante
  await scroller.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
  await expect.poll(left).toBeGreaterThanOrEqual(max - 1);
  await swipe(page, x, y, -300);
  expect(await left()).toBeGreaterThanOrEqual(max - 1);
  await expect(RANGE(page)).toHaveText(week as string);
  // et un geste en sens inverse au bord droit fait revenir la grille, toujours sans changer de semaine
  await swipe(page, x, y, 120);
  await expect.poll(left).toBeLessThan(max - 40);
  await expect(RANGE(page)).toHaveText(week as string);

  // la navigation entre semaines reste claire : balayer la ligne des dates, ou les flèches
  const dates = (await RANGE(page).boundingBox()) as { x: number; y: number; width: number; height: number };
  await swipe(page, 300, dates.y + dates.height / 2, -200);
  await expect(RANGE(page)).not.toHaveText(week as string);
  await page.getByRole("button", { name: "Semaine précédente" }).click();
  await expect(RANGE(page)).toHaveText(week as string);
});

test("grille qui tient dans l'écran : le balayage dans la grille change de semaine, comme avant", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.clock.setFixedTime(new Date("2026-12-02T09:30:00+01:00"));
  await completeQuickSetup(page);
  await page.goto(`${APP}#/subjects`);
  await page.getByRole("button", { name: "Ajouter une matière" }).click();
  await page.getByRole("textbox", { name: "Nom" }).fill("Maths");
  await page.getByRole("radio", { name: "🧪" }).check();
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await page.goto(`${APP}#/schedule`);
  await addCourse(page, { subject: "🧪 Maths", day: "lundi", from: "8h15", to: "9h15" });
  await addCourse(page, { subject: "🧪 Maths", day: "jeudi", from: "10h00", to: "11h00" });
  const scroller = page.locator('[class*="_weekScroll_"]');
  expect(await scroller.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  const week = await RANGE(page).textContent();
  const box = (await scroller.boundingBox()) as { x: number; y: number; width: number; height: number };
  await swipe(page, box.x + box.width - 40, box.y + 200, -200); // vers la gauche = semaine suivante
  await expect(RANGE(page)).not.toHaveText(week as string);
});
