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

function renderWeek(entries: readonly Entry[], now = { date: d("2026-12-02"), time: tm("09:30") }) {
  const year = make.year();
  const subjects = {
    maths: make.subject({ catalogKey: "maths" }),
    francais: make.subject({ catalogKey: "francais" }),
    histoire: make.subject({ catalogKey: "histoire" }),
    anglais: make.subject({ catalogKey: "anglais" }),
  };
  const courses = entries.map((e) => make.course({ yearId: year.id, subjectId: subjects[e.subject ?? "maths"].id, weekday: e.weekday, start: e.start, end: e.end, ...(e.room === undefined ? {} : { room: e.room }) }));
  const data: Dataset = { ...emptyDataset(), years: [year], subjects: Object.values(subjects), courses, settings: make.settings({ currentYearId: year.id, weekAReference: "2026-11-30" }) };
  const week = weekView(data, d("2026-12-02"));
  const view = render(<WeekGrid week={week} now={now} teachers={[]} onOpen={() => undefined} />);
  const scroller = view.container.querySelector("[data-hscroll]") as HTMLElement;
  const [head, body] = (scroller.firstElementChild as HTMLElement).children as unknown as [HTMLElement, HTMLElement];
  return { ...view, week, scroller, head, body };
}

describe("cours courts : nom et salle toujours présents, dessinés sur 30 minutes au moins", () => {
  it("10, 15 et 20 minutes : même hauteur dessinée que 30 minutes ; l'horaire réel reste lu", () => {
    const { container, body } = renderWeek([
      { weekday: 1, start: "08:00", end: "09:00", room: "B204" },
      { weekday: 1, start: "09:30", end: "09:50", room: "BE05", subject: "anglais" },
      { weekday: 1, start: "10:00", end: "10:10", room: "A1", subject: "francais" },
      { weekday: 1, start: "11:00", end: "11:15", room: "L2", subject: "histoire" },
    ]);
    // grille de 8h00 à 12h00 (le dernier cours dessiné finit à 11h30) : 240 minutes
    const items = [...container.querySelectorAll("li")].filter((li) => li.querySelector("button")) as HTMLElement[];
    expect(items.map((li) => li.style.height)).toEqual([60, 30, 30, 30].map((m) => `${(m / 240) * 100}%`));
    // chaque bloc dit son nom ET sa salle, dans cet ordre (le nom accessible commence par ce texte)
    const texts = items.map((li) => [li.querySelector("b")?.textContent, li.querySelector("small")?.textContent]);
    expect(texts).toEqual([["Mathématiques", "B204"], ["Anglais", "BE05"], ["Français", "A1"], ["Histoire", "L2"]]);
    expect(within(body).getByRole("button", { name: /^Français A1, 10h00–10h10/ })).toBeInTheDocument();
  });

  it("un cours très court en fin de journée reste dans la grille", () => {
    const { container } = renderWeek([
      { weekday: 1, start: "08:00", end: "09:00" },
      { weekday: 1, start: "15:50", end: "16:00", subject: "francais" },
    ]);
    const last = [...container.querySelectorAll("li")].filter((li) => li.querySelector("button")).at(-1) as HTMLElement;
    const top = Number.parseFloat(last.style.top);
    const height = Number.parseFloat(last.style.height);
    expect(top + height).toBeLessThanOrEqual(100); // 8h00 à 17h00 : 30 minutes dessinées ne sortent pas du cadre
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
