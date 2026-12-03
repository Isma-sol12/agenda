/* Semaines A/B : portée d'un choix, corrections datées, reprise après des vacances */
import { describe, expect, it } from "vitest";
import { make } from "../../../tests/fixtures/domain";
import { emptyDataset, type Dataset } from "../../domain/dataset";
import { weekLetterOf } from "../../domain/dates";
import type { LocalDate } from "../../domain/schemas/common";
import {
  alternationOf,
  coversSchoolWeek,
  hasAlternation,
  isHolidayWeek,
  nextWeekLetters,
  otherLetter,
  resumptionNotice,
  resumptions,
  sortedCorrections,
  withoutCorrection,
} from "./week-letter";

const d = (s: string) => s as LocalDate;

describe("choix de l'élève", () => {
  const reference = { weekAReference: d("2026-11-30") };
  it("rien de connu : la référence est fixée, quelle que soit la portée", () => {
    expect(nextWeekLetters(undefined, d("2026-12-03"), "A", "fromThisWeek")).toEqual({ weekAReference: "2026-11-30" });
    expect(nextWeekLetters({}, d("2026-12-03"), "B", "fromThisWeek")).toEqual({ weekAReference: "2026-11-23" });
  });
  it("« à partir de cette semaine » : correction datée du lundi, triée, remplace celle du même lundi", () => {
    const one = nextWeekLetters(reference, d("2027-01-06"), "A", "fromThisWeek");
    expect(one).toEqual({ weekAReference: "2026-11-30", weekLetterCorrections: [{ from: "2027-01-04", letter: "A" }] });
    const two = nextWeekLetters(one, d("2026-10-28"), "B", "fromThisWeek");
    expect(two.weekLetterCorrections).toEqual([{ from: "2026-10-26", letter: "B" }, { from: "2027-01-04", letter: "A" }]);
    expect(nextWeekLetters(two, d("2027-01-10"), "B", "fromThisWeek").weekLetterCorrections).toEqual([{ from: "2026-10-26", letter: "B" }, { from: "2027-01-04", letter: "B" }]);
    // Sans référence, mais avec une correction : on garde la correction seule
    expect(nextWeekLetters({ weekLetterCorrections: [{ from: d("2027-01-04"), letter: "A" }] }, d("2027-02-22"), "B", "fromThisWeek")).toEqual({
      weekLetterCorrections: [{ from: "2027-01-04", letter: "A" }, { from: "2027-02-22", letter: "B" }],
    });
  });
  it("les semaines d'avant une correction ne changent jamais", () => {
    const corrected = nextWeekLetters(reference, d("2027-01-04"), "A", "fromThisWeek");
    for (const x of ["2026-09-07", "2026-11-30", "2026-12-21", "2026-12-28", "2027-01-03"]) {
      expect(weekLetterOf(d(x), alternationOf(corrected))).toBe(weekLetterOf(d(x), alternationOf(reference)));
    }
    expect(weekLetterOf(d("2027-01-04"), alternationOf(corrected))).toBe("A");
  });
  it("« pour toute l'année » : nouvelle référence, corrections retirées ; « je ne sais pas » : tout effacé", () => {
    const corrected = nextWeekLetters(reference, d("2027-01-04"), "A", "fromThisWeek");
    expect(nextWeekLetters(corrected, d("2027-03-03"), "B", "wholeYear")).toEqual({ weekAReference: "2027-02-22" });
    expect(nextWeekLetters(corrected, d("2027-03-03"), undefined, "fromThisWeek")).toEqual({});
  });
  it("retirer une correction ; outils", () => {
    const corrected = { weekAReference: d("2026-11-30"), weekLetterCorrections: [{ from: d("2027-01-04"), letter: "A" as const }] };
    expect(withoutCorrection(corrected, d("2027-01-04"))).toEqual({ weekAReference: "2026-11-30" });
    expect(withoutCorrection({ weekLetterCorrections: [{ from: d("2027-01-04"), letter: "A" }, { from: d("2027-02-22"), letter: "B" }] }, d("2027-01-04"))).toEqual({
      weekLetterCorrections: [{ from: "2027-02-22", letter: "B" }],
    });
    expect(withoutCorrection(undefined, d("2027-01-04"))).toEqual({});
    expect(hasAlternation(undefined)).toBe(false);
    expect(hasAlternation({ weekLetterCorrections: [] })).toBe(false);
    expect(hasAlternation(corrected)).toBe(true);
    expect(hasAlternation({ weekLetterCorrections: corrected.weekLetterCorrections })).toBe(true);
    expect(sortedCorrections(undefined)).toEqual([]);
    expect(otherLetter("A")).toBe("B");
    expect(otherLetter("B")).toBe("A");
    expect(alternationOf(undefined)).toEqual({ reference: undefined, corrections: undefined });
  });
});

describe("vacances d'au moins une semaine entière (lundi à vendredi)", () => {
  it.each([
    ["2026-12-21", "2027-01-01", true], // lundi → vendredi suivant
    ["2026-10-19", "2026-10-23", true], // une semaine exactement
    ["2026-10-17", "2026-10-25", true], // samedi → dimanche
    ["2027-02-17", "2027-02-26", true], // mercredi → vendredi suivant
    ["2026-11-12", "2026-11-13", false], // pont
    ["2026-10-20", "2026-10-26", false], // mardi → lundi : aucune semaine entière
  ] as const)("%s → %s : %s", (start, end, expected) => expect(coversSchoolWeek({ start: d(start), end: d(end) })).toBe(expected));
});

/** Année 2026-2027, référence : semaine du 30 novembre = A ; un cours de semaine A. */
function data(extra: Partial<Dataset> = {}): Dataset {
  const year = make.year();
  const subject = make.subject();
  return {
    ...emptyDataset(),
    years: [year],
    subjects: [subject],
    courses: [make.course({ yearId: year.id, subjectId: subject.id, weekday: 1, week: "A" })],
    holidays: [
      make.holiday({ label: "Vacances d'automne", start: "2026-10-19", end: "2026-10-23" }),
      make.holiday({ label: "Pont", start: "2026-11-12", end: "2026-11-13" }),
      make.holiday({ label: "Vacances de Noël", start: "2026-12-21", end: "2027-01-01" }),
      make.holiday({ label: "Pâques", start: "2027-03-29", end: "2027-04-11" }), // finit un dimanche
      make.holiday({ label: "Mai 1", start: "2027-05-03", end: "2027-05-07" }),
      make.holiday({ label: "Mai 2", start: "2027-05-10", end: "2027-05-14" }), // la reprise de « Mai 1 » est encore en vacances
      make.holiday({ label: "Fin", start: "2027-06-21", end: "2027-06-25" }), // reprise après la fin de l'année
    ],
    settings: make.settings({ weekAReference: "2026-11-30" }),
    ...extra,
  };
}

describe("semaines de reprise", () => {
  it("lundi qui suit des vacances d'une semaine entière, dans l'année, hors vacances ; lettre prévue", () => {
    expect(resumptions(data(), d("2026-12-01")).map((r) => [r.holiday.label, r.monday, r.noticeFrom, r.letter, r.confirmed])).toEqual([
      ["Vacances d'automne", "2026-10-26", "2026-10-12", "B", false],
      ["Vacances de Noël", "2027-01-04", "2026-12-14", "B", false],
      ["Pâques", "2027-04-12", "2027-03-22", "B", false],
      ["Mai 2", "2027-05-17", "2027-04-26", "A", false],
    ]);
  });
  it("rien à confirmer : hors de l'année, sans cours A ou B, ou sans lettre connue", () => {
    expect(resumptions(data(), d("2027-08-01"))).toEqual([]);
    const base = data();
    expect(resumptions({ ...base, courses: base.courses.map((c) => ({ ...c, week: "AB" as const })) }, d("2026-12-01"))).toEqual([]);
    expect(resumptions(data({ settings: make.settings() }), d("2026-12-01"))).toEqual([]);
    // Lettre connue seulement à partir d'une correction : les reprises d'avant sont ignorées
    expect(resumptions(data({ settings: make.settings({ weekLetterCorrections: [{ from: "2027-03-01", letter: "A" }] }) }), d("2026-12-01")).map((r) => r.monday)).toEqual(["2027-04-12", "2027-05-17"]);
  });
  it("confirmée (correction datée de la semaine de reprise) : la lettre suit la correction", () => {
    const confirmed = data({ settings: make.settings({ weekAReference: "2026-11-30", weekLetterCorrections: [{ from: "2027-01-04", letter: "A" }] }) });
    expect(resumptions(confirmed, d("2026-12-01")).find((r) => r.monday === "2027-01-04")).toMatchObject({ letter: "A", confirmed: true });
  });
});

describe("rappel de reprise", () => {
  const notice = (today: string, shown = today, source = data()) => resumptionNotice(source, d(today), d(shown))?.monday;
  it("de la dernière semaine d'école avant les vacances jusqu'à la fin de la semaine de reprise", () => {
    expect(notice("2026-12-13")).toBeUndefined(); // dimanche avant la dernière semaine
    expect(notice("2026-12-14")).toBe("2027-01-04");
    expect(notice("2026-12-25")).toBe("2027-01-04");
    expect(notice("2027-01-10")).toBe("2027-01-04");
    expect(notice("2027-01-11")).toBeUndefined();
  });
  it("aussi quand l'élève regarde la semaine de reprise, même de loin", () => {
    expect(notice("2026-11-30", "2027-01-06")).toBe("2027-01-04");
    expect(notice("2026-09-01", "2027-04-13")).toBe("2027-04-12");
    expect(notice("2026-11-30", "2027-01-13")).toBeUndefined();
  });
  it("plus de rappel une fois confirmée ou corrigée", () => {
    const confirmed = data({ settings: make.settings({ weekAReference: "2026-11-30", weekLetterCorrections: [{ from: "2027-01-04", letter: "B" }] }) });
    expect(notice("2026-12-20", "2026-12-20", confirmed)).toBeUndefined();
    expect(notice("2026-12-20", "2027-01-04", confirmed)).toBeUndefined();
  });
});

describe("semaine entièrement en vacances", () => {
  it("du lundi au vendredi en vacances (week-end sans importance)", () => {
    expect(isHolidayWeek(data(), d("2026-12-23"))).toBe(true);
    expect(isHolidayWeek(data(), d("2026-12-28"))).toBe(true);
    expect(isHolidayWeek(data(), d("2026-11-12"))).toBe(false);
    expect(isHolidayWeek(data(), d("2027-04-05"))).toBe(true);
  });
});
