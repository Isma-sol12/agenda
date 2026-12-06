/* =========================================================
   Vue semaine : lisibilité des cours courts et simultanés, largeur des
   colonnes, défilement horizontal commun (en-tête et grille), colonne
   des heures figée.
   Les mesures réelles (pixels, toucher, clavier) sont dans le test de
   bout en bout « grille de la vue semaine » (tests/e2e/week-grid.spec.ts).
   ========================================================= */
import { describe, expect, it } from "vitest";
import { render, within } from "@testing-library/react";
import { make } from "../../../tests/fixtures/domain";
import { emptyDataset, type Dataset } from "../../domain/dataset";
import type { LocalDate, LocalTime } from "../../domain/schemas/common";
import { COLUMN_GAP, HOURS_COLUMN, LANE_MIN_WIDTH, weekColumns, weekView } from "./schedule";
import { WeekGrid } from "./WeekGrid";

const d = (s: string) => s as LocalDate;
const tm = (s: string) => s as LocalTime;

interface Entry { weekday: number; start: string; end: string; room?: string; subject?: "maths" | "francais" | "histoire" | "anglais" }

function renderWeek(entries: readonly Entry[], now = { date: d("2026-12-02"), time: tm("09:30") }, cancelFirst = false) {
  const year = make.year();
  const subjects = {
    maths: make.subject({ catalogKey: "maths" }),
    francais: make.subject({ catalogKey: "francais" }),
    histoire: make.subject({ catalogKey: "histoire" }),
    anglais: make.subject({ catalogKey: "anglais" }),
  };
  const courses = entries.map((e) => make.course({ yearId: year.id, subjectId: subjects[e.subject ?? "maths"].id, weekday: e.weekday, start: e.start, end: e.end, ...(e.room === undefined ? {} : { room: e.room }) }));
  const courseExceptions = cancelFirst ? [make.courseException({ courseId: (courses[0] as { id: string }).id, date: "2026-11-30", kind: "cancelled" })] : [];
  const data: Dataset = { ...emptyDataset(), years: [year], subjects: Object.values(subjects), courses, courseExceptions, settings: make.settings({ currentYearId: year.id, weekAReference: "2026-11-30" }) };
  const week = weekView(data, d("2026-12-02"));
  const view = render(<WeekGrid week={week} now={now} teachers={[]} onOpen={() => undefined} />);
  const scroller = view.container.querySelector("[data-hscroll]") as HTMLElement;
  const [head, body] = (scroller.firstElementChild as HTMLElement).children as unknown as [HTMLElement, HTMLElement];
  return { ...view, week, scroller, head, body };
}

/** Cours de la grille : zone à toucher (li) et dessin (premier span du bouton), en pixels. */
function blocksOf(container: HTMLElement) {
  const px = (v: string) => Number.parseFloat(v);
  return [...container.querySelectorAll("li")]
    .filter((li) => li.querySelector("button"))
    .map((li) => {
      const drawing = li.querySelector("button")?.firstElementChild as HTMLElement;
      return { li: li as HTMLElement, drawing, zoneTop: px((li as HTMLElement).style.top), zoneHeight: px((li as HTMLElement).style.height), offset: px(drawing.style.top), height: px(drawing.style.height) };
    });
}

describe("cours courts : durée réelle dessinée, zone à toucher agrandie à part, texte toujours présent", () => {
  const short: Entry[] = [
    { weekday: 1, start: "08:00", end: "09:00", room: "B204" },
    { weekday: 1, start: "09:30", end: "09:50", room: "BE05", subject: "anglais" },
    { weekday: 1, start: "10:00", end: "10:10", room: "A1", subject: "francais" },
    { weekday: 1, start: "11:00", end: "11:15", room: "L2", subject: "histoire" },
  ];

  it("10, 15, 20 et 60 minutes : le dessin garde exactement la durée réelle (64 px par heure)", () => {
    const { container } = renderWeek(short);
    expect(blocksOf(container).map((b) => b.height)).toEqual([64, 21.33, 10.67, 16]);
    // le dessin commence où commence le cours, quelle que soit l'extension de la zone
    blocksOf(container).forEach((b, i) => expect(b.zoneTop + b.offset).toBeCloseTo([0, 96, 128, 192][i] as number, 1));
  });

  it("la zone à toucher contient le dessin, atteint 44 px quand il y a de la place et ne recouvre jamais un autre cours", () => {
    const { container } = renderWeek(short);
    const blocks = blocksOf(container);
    for (const b of blocks) {
      expect(b.offset).toBeGreaterThanOrEqual(0);
      expect(b.offset + b.height).toBeLessThanOrEqual(b.zoneHeight + 0.01);
    }
    expect(blocks[3]?.zoneHeight).toBeGreaterThanOrEqual(44); // Histoire, 15 minutes, place libre autour
    blocks.slice(1).forEach((b, i) => expect((blocks[i] as { zoneTop: number; zoneHeight: number }).zoneTop + (blocks[i] as { zoneHeight: number }).zoneHeight).toBeLessThanOrEqual(b.zoneTop + 0.01));
    blocks.slice(0, 4).forEach((b) => expect(b.zoneHeight).toBeGreaterThanOrEqual(Math.min(44, b.height)));
    expect(blocks[1]?.zoneHeight).toBeGreaterThanOrEqual(44); // Anglais (20 minutes) : 44 px au moins (plus si son texte a pris la place au-dessus)
  });

  it("nom puis salle : dans le dessin quand il est assez haut (60 minutes), sinon hors du dessin dans la zone, jamais perdus", () => {
    const { container } = renderWeek(short);
    const blocks = blocksOf(container);
    const textOf = (el: Element) => [el.querySelector("b")?.textContent, el.querySelector("small")?.textContent];
    expect(textOf(blocks[0]?.drawing as HTMLElement)).toEqual(["Mathématiques", "B204"]);
    for (const [i, name, room] of [[1, "Anglais", "BE05"], [2, "Français", "A1"], [3, "Histoire", "L2"]] as const) {
      const b = blocks[i] as ReturnType<typeof blocksOf>[number];
      expect(b.drawing.textContent).toBe(""); // 20, 10 et 15 minutes : dessin vide, durée réelle
      const outside = b.li.querySelector('[class*="blockOutside"]') as HTMLElement;
      expect(textOf(outside)).toEqual([name, room]);
      // juste au-dessous du dessin quand il y a la place, sinon juste au-dessus
      if (outside.style.top !== "") expect(Number.parseFloat(outside.style.top)).toBeCloseTo(b.offset + b.height + 1, 1);
      else expect(Number.parseFloat(outside.style.bottom)).toBeCloseTo(b.zoneHeight - b.offset + 1, 1);
    }
  });

  it("peu de place au-dessous (cours suivant à 20 px) : nom et salle sur UNE ligne ; cours à venir et passé traités pareil", () => {
    const { container } = renderWeek([
      { weekday: 4, start: "08:00", end: "08:10", room: "L2" }, // jeudi : à venir
      { weekday: 4, start: "08:30", end: "09:30", subject: "francais" },
      { weekday: 1, start: "08:00", end: "08:10", room: "L2", subject: "histoire" }, // lundi : passé
      { weekday: 1, start: "08:30", end: "09:30", subject: "francais" },
    ]);
    const outsides = [...container.querySelectorAll('[class*="blockOutside"]')] as HTMLElement[];
    expect(outsides).toHaveLength(2);
    for (const o of outsides) expect(o.className).not.toMatch(/outsideTwo/);
    expect(outsides.map((o) => /past/.test(o.className))).toEqual([true, false]); // lundi (passé), puis jeudi (à venir)
  });

  it("le nom accessible reste complet avec l'horaire réel", () => {
    const { body } = renderWeek(short);
    expect(within(body).getByRole("button", { name: /^Français A1, 10h00–10h10/ })).toBeInTheDocument();
    expect(within(body).getByRole("button", { name: /^Histoire L2, 11h00–11h15/ })).toBeInTheDocument();
  });

  it("un cours très court en fin de journée : la zone ne sort pas de la grille, le texte passe au-dessus", () => {
    const { container } = renderWeek([
      { weekday: 1, start: "08:00", end: "09:00" },
      { weekday: 1, start: "15:50", end: "16:00", subject: "francais" },
    ]);
    const last = blocksOf(container).at(-1) as ReturnType<typeof blocksOf>[number];
    const gridHeight = 8 * 64; // de 8h00 à 16h00
    expect(last.zoneTop + last.zoneHeight).toBeLessThanOrEqual(gridHeight + 0.01);
    const outside = last.li.querySelector('[class*="blockOutside"]') as HTMLElement;
    expect(outside.style.bottom).not.toBe("");
    expect(outside.style.top).toBe("");
  });

  it("collé à ses voisins : pas de place pour le texte, le dessin et le nom accessible suffisent", () => {
    const { container } = renderWeek([
      { weekday: 1, start: "08:00", end: "08:10" },
      { weekday: 1, start: "08:10", end: "08:20", subject: "francais" },
      { weekday: 1, start: "08:20", end: "08:30", subject: "histoire" },
    ]);
    const middle = blocksOf(container)[1] as ReturnType<typeof blocksOf>[number];
    expect(middle.zoneHeight).toBeCloseTo(middle.height, 1);
    expect(middle.li.querySelector('[class*="blockOutside"]')).toBeNull();
  });

  it("pastille d'état d'un cours annulé de 10 minutes : dans la zone à toucher, donc sur de l'espace libre", () => {
    const { container } = renderWeek([{ weekday: 1, start: "08:00", end: "08:10" }, { weekday: 1, start: "11:00", end: "12:00", subject: "francais" }], undefined, true);
    const first = blocksOf(container)[0] as ReturnType<typeof blocksOf>[number];
    const chip = first.li.querySelector('[class*="blockStatus"]') as HTMLElement;
    expect(chip).not.toBeNull();
    const top = Number.parseFloat(chip.style.top);
    expect(top).toBeGreaterThanOrEqual(0);
    expect(top + 16).toBeLessThanOrEqual(first.zoneHeight + 0.01);
    expect(first.drawing.className).toMatch(/cancelled/);
    expect(first.li.querySelector('[class*="blockOutside"]')?.className).toMatch(/cancelled/);
    expect(first.li.querySelector('[class*="blockOutside"]')?.className).toMatch(/outsideTwo/); // la place existe : nom puis salle sur deux lignes
  });
});

describe("cours simultanés : une colonne plus large, même gabarit en-tête et grille", () => {
  const wednesday: Entry[] = [
    { weekday: 3, start: "08:15", end: "09:15", room: "C12" },
    { weekday: 3, start: "08:30", end: "09:00", room: "L2", subject: "histoire" },
    { weekday: 3, start: "08:45", end: "09:45", room: "P3", subject: "anglais" },
  ];

  it("trois cours côte à côte : le jour prend trois largeurs de cours, chacun un tiers", () => {
    const { container, head, body, scroller } = renderWeek(wednesday);
    const lanes = weekColumns([1, 1, 3, 1, 1]);
    expect(head.style.gridTemplateColumns).toBe(lanes.template);
    expect(body.style.gridTemplateColumns).toBe(lanes.template);
    expect(lanes.template).toContain(`minmax(${3 * LANE_MIN_WIDTH}px, 3fr)`);
    expect((scroller.firstElementChild as HTMLElement).style.minWidth).toBe(`${lanes.minWidth}px`);
    const widths = [...container.querySelectorAll("li")].filter((li) => li.querySelector("button")).map((li) => (li as HTMLElement).style.width);
    expect(widths).toEqual(["33.333%", "33.333%", "33.333%"]);
  });

  it("l'en-tête et la grille ont toujours le même gabarit, avec ou sans cours simultanés", () => {
    const plain = renderWeek([{ weekday: 1, start: "08:00", end: "09:00" }]);
    expect(plain.head.style.gridTemplateColumns).toBe(plain.body.style.gridTemplateColumns);
    expect(plain.head.style.columnGap).toBe(`${COLUMN_GAP}px`);
    expect(plain.body.style.columnGap).toBe(`${COLUMN_GAP}px`);
  });
});

describe("semaine de sept jours : défilement horizontal commun", () => {
  const weekend: Entry[] = [
    { weekday: 1, start: "08:00", end: "09:00" },
    { weekday: 6, start: "09:00", end: "10:00", room: "B1" },
    { weekday: 7, start: "10:00", end: "10:30", subject: "francais" },
  ];

  it("un seul conteneur défile : en-tête et grille y sont ensemble, sept colonnes de largeur minimale lisible", () => {
    const { week, scroller, head, body } = renderWeek(weekend);
    expect(week.days).toHaveLength(7);
    const columns = weekColumns(Array(7).fill(1) as number[]);
    expect(scroller.children).toHaveLength(1);
    const inner = scroller.firstElementChild as HTMLElement;
    expect(inner.style.minWidth).toBe(`${columns.minWidth}px`);
    expect([...inner.children]).toEqual([head, body]); // même parent : ils défilent ensemble
    expect(head.style.gridTemplateColumns).toBe(columns.template);
    expect(body.style.gridTemplateColumns).toBe(columns.template);
    expect(head).toHaveAttribute("aria-hidden", "true");
    expect(body.querySelectorAll("section")).toHaveLength(7);
  });

  it("colonne des heures et pastille « maintenant » dans la partie figée, ligne qui commence après elle", () => {
    const { body } = renderWeek(weekend);
    const hours = body.firstElementChild as HTMLElement;
    expect(hours).toHaveAttribute("aria-hidden", "true");
    expect(within(hours).getByText("9h30")).toBeInTheDocument(); // pastille : heure actuelle
    const line = [...body.children].find((e) => (e as HTMLElement).style.left !== "") as HTMLElement;
    expect(line.style.left).toBe(`${HOURS_COLUMN + COLUMN_GAP}px`);
    expect(line).toHaveAttribute("aria-hidden", "true");
  });

  it("hors de la journée affichée : ni ligne ni pastille", () => {
    const { body } = renderWeek(weekend, { date: d("2026-12-02"), time: tm("20:00") });
    expect([...body.children].some((e) => (e as HTMLElement).style.left !== "")).toBe(false);
    expect(within(body.firstElementChild as HTMLElement).queryByText("20h00")).toBeNull();
  });
});

describe("autre établissement (fictif) : matières, salles et enseignant·es viennent des données de l'élève", () => {
  it("matières personnalisées, salles et professeurs sans rapport avec André-Chavanne : tout s'affiche tel quel", () => {
    const year = make.year();
    const robotics = make.subject({ catalogKey: undefined, customName: "Robotique", icon: "🤖", color: "#12ab34" });
    const theatre = make.subject({ catalogKey: undefined, customName: "Théâtre d'improvisation", icon: "🎭", color: "#d1495b" });
    const okafor = make.teacher({ displayName: "M. Okafor" });
    const lindqvist = make.teacher({ displayName: "Mme Lindqvist" });
    const courses = [
      make.course({ yearId: year.id, subjectId: robotics.id, teacherId: okafor.id, weekday: 2, start: "08:05", end: "09:20", room: "Atelier 3" }),
      make.course({ yearId: year.id, subjectId: theatre.id, teacherId: lindqvist.id, weekday: 4, start: "13:40", end: "14:25", room: "Aula Nord" }),
    ];
    const data: Dataset = { ...emptyDataset(), years: [year], subjects: [robotics, theatre], teachers: [okafor, lindqvist], courses, settings: make.settings({ currentYearId: year.id, weekAReference: "2026-11-30" }) };
    const week = weekView(data, d("2026-12-02"));
    const { container, getByRole } = render(<WeekGrid week={week} now={{ date: d("2026-12-02"), time: tm("09:30") }} teachers={data.teachers} onOpen={() => undefined} />);
    // nom accessible : matière, salle, heure, enseignant·e (rien d'André-Chavanne)
    expect(getByRole("button", { name: /^Robotique Atelier 3, 8h05–9h20, M\. Okafor/ })).toBeInTheDocument();
    expect(getByRole("button", { name: /^Théâtre d'improvisation Aula Nord, 13h40–14h25, Mme Lindqvist/ })).toBeInTheDocument();
    // couleur et pictogramme de la matière de l'élève
    const li = [...container.querySelectorAll("li")].find((x) => x.textContent?.includes("Robotique")) as HTMLElement;
    expect(li.style.getPropertyValue("--c")).toBe("#12ab34");
    // aucune donnée d'un autre établissement n'apparaît dans la grille
    for (const foreign of ["B204", "Keller", "H1", "Chavanne", "Mathématiques"]) expect(container.textContent).not.toContain(foreign);
    // les heures repères sont celles des cours saisis (8h05, 13h40), pas des plages d'un profil
    expect(container.querySelector('[class*="hours"]')?.textContent).toContain("8h05");
    expect(container.querySelector('[class*="hours"]')?.textContent).toContain("13h40");
  });
});
