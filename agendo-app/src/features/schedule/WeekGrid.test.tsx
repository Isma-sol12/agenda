/* =========================================================
   Vue semaine : cases dans l'ordre, matin et après-midi, aujourd'hui,
   cours simultanés, états écrits, vacances, taille des noms.
   Les mesures réelles (pixels, toucher, clavier) sont dans le test de
   bout en bout « grille de la vue semaine » (tests/e2e/week-grid.spec.ts).
   ========================================================= */
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { make } from "../../../tests/fixtures/domain";
import { emptyDataset, type Dataset } from "../../domain/dataset";
import type { LocalDate, LocalTime } from "../../domain/schemas/common";
import { cellName } from "./course-name";
import { weekView } from "./schedule";
import { softColor } from "./subject-color";
import { SubjectIcon } from "./SubjectIcon";
import { fitNames, WeekGrid } from "./WeekGrid";

const d = (s: string) => s as LocalDate;
const tm = (s: string) => s as LocalTime;
const WEDNESDAY = { date: d("2026-12-02"), time: tm("09:30") };

const year = make.year();
const subjects = {
  maths: make.subject({ catalogKey: "maths" }),
  francais: make.subject({ catalogKey: "francais" }),
  histoire: make.subject({ catalogKey: "histoire" }),
};
const course = (weekday: number, start: string, end: string, subject: keyof typeof subjects = "maths", extra: Partial<Parameters<typeof make.course>[0]> = {}) =>
  make.course({ yearId: year.id, subjectId: subjects[subject].id, weekday, start, end, ...extra });

function renderWeek(extra: Partial<Dataset>, now = WEDNESDAY, date = now.date) {
  const data: Dataset = { ...emptyDataset(), years: [year], subjects: Object.values(subjects), settings: make.settings({ currentYearId: year.id, weekAReference: "2026-11-30" }), ...extra };
  const onOpen = vi.fn();
  const view = render(<WeekGrid week={weekView(data, date)} now={now} teachers={data.teachers} onOpen={onOpen} />);
  const day = (name: RegExp) => screen.getByRole("region", { name });
  const slots = (name: RegExp) => within(day(name)).getAllByRole("listitem").map((li) => [li.style.gridRow, [...li.querySelectorAll("[aria-hidden]")].map((el) => el.textContent).join("")]);
  return { ...view, onOpen, day, slots, grid: view.container.firstElementChild as HTMLElement };
}

describe("placement", () => {
  it("cases dans l'ordre des cours ; l'après-midi commence à la même ligne pour tous les jours", () => {
    const { slots, grid } = renderWeek({
      courses: [course(1, "08:15", "09:00"), course(1, "10:10", "10:55", "francais"), course(1, "13:30", "14:15", "histoire"), course(2, "13:00", "13:45"), course(2, "09:05", "09:50", "histoire")],
    });
    // Le nom entier et sa forme courte sont tous deux dans la case (le style n'en montre qu'un)
    expect(slots(/^lundi/)).toEqual([["1", "MathsMaths8h15"], ["2", "FrançaisFranç.10h10"], ["4", "HistoireHist.13h30"]]);
    expect(slots(/^mardi/)).toEqual([["1", "HistoireHist.9h05"], ["4", "MathsMaths13h00"]]);
    expect(grid.style.gridTemplateRows).toBe("repeat(2, minmax(auto, 1fr)) 8px repeat(1, minmax(auto, 1fr))");
    expect(grid.style.gridTemplateColumns).toBe("repeat(5, minmax(0, 1fr))");
  });

  it("samedi et dimanche ajoutent leurs colonnes", () => {
    const { grid, slots } = renderWeek({ courses: [course(6, "09:00", "10:00"), course(7, "10:00", "10:30", "francais")] });
    expect(grid.style.gridTemplateColumns).toBe("repeat(7, minmax(0, 1fr))");
    expect(slots(/^dimanche/)).toEqual([["1", "FrançaisFranç.10h00"]]);
  });

  it("cours simultanés : une seule case, un bouton chacun, chacun ouvre SON cours", async () => {
    const { day, onOpen } = renderWeek({ courses: [course(3, "08:15", "09:00"), course(3, "08:15", "09:50", "francais", { room: "L2" }), course(3, "10:10", "10:55", "histoire")] });
    const [shared, alone] = within(day(/^mercredi/)).getAllByRole("listitem") as [HTMLElement, HTMLElement];
    expect(within(shared).getAllByRole("button")).toHaveLength(2);
    expect(within(alone).getAllByRole("button")).toHaveLength(1);
    await userEvent.click(within(shared).getByRole("button", { name: "Français L2, 8h15–9h50, En cours, mercredi 2 déc." }));
    expect(onOpen).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ subject: subjects.francais }), "2026-12-02");
  });

  it("semaine sans aucun cours : la grille garde ses colonnes", () => {
    const { grid } = renderWeek({ courses: [] });
    expect(screen.getAllByRole("region")).toHaveLength(5);
    expect(screen.queryByRole("button")).toBeNull();
    expect(grid.style.maxHeight).toBe("184px");
  });
});

describe("aujourd'hui et traits entre les jours", () => {
  const courses = [course(3, "08:15", "09:00"), course(4, "08:15", "09:00")];
  const classes = () => screen.getAllByRole("region").map((r) => [/ring/.test(r.className), /line/.test(r.className)]);

  it("aujourd'hui entouré et en couleur pleine ; pas de trait contre lui", () => {
    const { day } = renderWeek({ courses });
    expect(classes()).toEqual([[false, false], [false, true], [true, false], [false, false], [false, true]]);
    expect(within(day(/^mercredi/)).getByRole("button").className).toMatch(/full/);
    expect(within(day(/^jeudi/)).getByRole("button").className).not.toMatch(/full/);
  });

  it("autre semaine : aucun jour entouré, un trait entre chaque jour", () => {
    renderWeek({ courses }, WEDNESDAY, d("2026-12-09"));
    expect(classes()).toEqual([[false, false], ...Array<boolean[]>(4).fill([false, true])]);
  });
});

describe("états écrits en toutes lettres", () => {
  it("annulé et déplacé un autre jour : barrés ; déplacé ici ou le même jour : le mot, avec l'heure", () => {
    const cancelled = course(1, "08:15", "09:00");
    const away = course(2, "08:15", "09:00", "francais");
    const moved = course(5, "08:15", "09:00", "histoire");
    const { day } = renderWeek({
      courses: [cancelled, away, moved],
      courseExceptions: [
        make.courseException({ courseId: cancelled.id, date: "2026-11-30", kind: "cancelled" }),
        make.courseException({ courseId: away.id, date: "2026-12-01", kind: "moved", newDate: "2026-12-03" }),
        make.courseException({ courseId: moved.id, date: "2026-12-04", kind: "moved", newStart: "14:00", newEnd: "14:45" }),
      ],
    });
    const button = (name: RegExp) => within(day(name)).getByRole("button");
    expect(button(/^lundi/).querySelector("s")).not.toBeNull();
    // Pas d'heure dans la case d'un cours annulé (elle reste dans le nom lu)
    expect([...button(/^lundi/).querySelectorAll("small")].map((x) => x.textContent)).toEqual(["annulé"]);
    expect(button(/^mardi/).querySelector("s")).not.toBeNull();
    expect(button(/^mardi/)).toHaveTextContent(/déplacé$/);
    expect(button(/^jeudi/).querySelector("s")).toBeNull();
    expect(button(/^jeudi/)).toHaveTextContent(/8h15déplacé$/);
    expect(button(/^vendredi/)).toHaveTextContent(/14h00déplacé$/);
  });

  it("semaine A/B inconnue : « A? » à côté de l'heure", () => {
    const { day } = renderWeek({ courses: [course(1, "08:15", "09:00", "maths", { week: "A" })], settings: make.settings({ currentYearId: year.id }) });
    expect(within(day(/^lundi/)).getByRole("button")).toHaveTextContent("8h15 A?");
  });

  it("vacances : le mot dans chaque colonne ; un cours déplacé là passe sous le mot", () => {
    const moved = course(2, "08:15", "09:00");
    const { day, slots } = renderWeek({
      courses: [moved],
      holidays: [make.holiday({ start: "2026-12-21", end: "2027-01-01" })],
      courseExceptions: [make.courseException({ courseId: moved.id, date: "2026-12-15", kind: "moved", newDate: "2026-12-22" })],
    }, WEDNESDAY, d("2026-12-22"));
    expect(screen.getAllByText("Vacances").map((p) => p.style.gridRow)).toEqual(["1 / -1", "1", "1 / -1", "1 / -1", "1 / -1"]);
    expect(within(day(/^lundi/)).queryByRole("button")).toBeNull();
    expect(slots(/^mardi/)).toEqual([["2", "MathsMaths8h15déplacé"]]);
  });
});

describe("autre établissement (fictif) : matières, salles et enseignant·es viennent des données de l'élève", () => {
  it("tout s'affiche tel quel, sans rien d'un autre établissement", () => {
    const robotics = make.subject({ catalogKey: undefined, customName: "Robotique", icon: "🤖", color: "#12ab34" });
    const theatre = make.subject({ catalogKey: undefined, customName: "Théâtre d'improvisation", icon: "🎭", color: "#d1495b" });
    const okafor = make.teacher({ displayName: "M. Okafor" });
    const { container } = renderWeek({
      subjects: [robotics, theatre],
      teachers: [okafor],
      courses: [
        make.course({ yearId: year.id, subjectId: robotics.id, teacherId: okafor.id, weekday: 2, start: "08:05", end: "09:20", room: "Atelier 3" }),
        make.course({ yearId: year.id, subjectId: theatre.id, weekday: 4, start: "13:40", end: "14:25", room: "Aula Nord" }),
      ],
    });
    const button = screen.getByRole("button", { name: /^Robotique Atelier 3, 8h05–9h20, M\. Okafor/ });
    expect(button.style.getPropertyValue("--c")).toContain("#12ab34");
    // Nom long : passe à la ligne, sans rapetisser les autres
    const long = screen.getByRole("button", { name: /^Théâtre d'improvisation Aula Nord, 13h40–14h25/ });
    expect(long.querySelector("b")?.className).toMatch(/wrap/);
    expect(long.querySelector("[data-fit]")).toBeNull();
    for (const foreign of ["B204", "Keller", "H1", "Chavanne", "Maths"]) expect(container.textContent).not.toContain(foreign);
  });
});

describe("taille des noms (fitNames)", () => {
  afterEach(() => vi.restoreAllMocks());
  /** Grille dont les noms ont la largeur donnée ; abrégés, ils font la moitié. */
  function fit(cell: number, name: number) {
    const grid = document.createElement("div");
    grid.innerHTML = "<button><b data-fit></b></button>";
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(cell);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(() => ("abbr" in grid.dataset ? name / 2 : name));
    grid.dataset.abbr = ""; // reste d'une mesure précédente
    fitNames(grid);
    return [grid.style.getPropertyValue("--name"), "abbr" in grid.dataset];
  }
  it("tous tiennent : taille normale ; un peu trop larges : réduits ; trop : abrégés ; vraiment trop : abrégés et réduits", () => {
    expect(fit(68, 50)).toEqual(["15.00px", false]);
    expect(fit(68, 66)).toEqual(["13.36px", false]);
    expect(fit(68, 100)).toEqual(["15.00px", true]);
    expect(fit(48, 100)).toEqual(["11.76px", true]);
  });
  it("texte agrandi ou écran tourné après coup : mesuré de nouveau", () => {
    let resized: () => void = () => undefined;
    vi.stubGlobal("ResizeObserver", class {
      constructor(callback: () => void) { resized = callback; }
      observe() { /* appelé par le test */ }
      disconnect() { /* rien à arrêter */ }
    });
    const { grid } = renderWeek({ courses: [course(1, "08:15", "09:00")] });
    expect(grid.style.getPropertyValue("--name")).toBe("15.00px");
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(350);
    resized();
    expect(grid.style.getPropertyValue("--name")).toBe("12.26px");
    vi.unstubAllGlobals();
  });
});

describe("nom court, couleur et dessin d'une matière", () => {
  it("nom court du catalogue ; un nom choisi par l'élève n'est jamais abrégé", () => {
    expect(cellName(make.subject({ catalogKey: "sport" }))).toEqual({ text: "Gym", abbr: "Gym", wrap: false });
    expect(cellName(make.subject({ catalogKey: "francais" }))).toEqual({ text: "Français", abbr: "Franç.", wrap: false });
    expect(cellName(make.subject({ catalogKey: "maths", customName: "Maths avancées" }))).toEqual({ text: "Maths avancées", abbr: "Maths avancées", wrap: true });
  });
  it("couleur du catalogue adoucie (majuscules ou non), autre couleur éclaircie", () => {
    expect(softColor("#60A5FA")).toBe("#a9cdf8");
    expect(softColor("#60a5fa")).toBe("#a9cdf8");
    expect(softColor("#12ab34")).toBe("color-mix(in srgb, #12ab34 55%, #ffffff)");
  });
  it("dessin au trait si l'emoji est connu, sinon l'emoji lui-même", () => {
    const { container, rerender } = render(<SubjectIcon icon="📐" />);
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    rerender(<SubjectIcon icon="🤖" />);
    expect(container.querySelector("svg")).toBeNull();
    expect(container).toHaveTextContent("🤖");
  });
});
