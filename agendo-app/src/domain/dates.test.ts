/* Tests des dates locales, des semaines A/B et des périodes de dates */
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  addDays,
  compareLocalDates,
  dateRangesOverlap,
  diffDays,
  fromDayNumber,
  isDateInRange,
  isValidDateRange,
  isoWeekday,
  localDateOf,
  mondayOf,
  parseLocalDate,
  timestampOf,
  toDayNumber,
  tryLocalDate,
  correctionFor,
  weekLetterOf,
  weekPatternMatches,
  type DateRange,
} from "./dates";
import type { LocalDate } from "./schemas/common";

const d = parseLocalDate;
/** Jours entre 1900-01-01 et 2199-12-31. */
const MIN_DAY = toDayNumber(d("1900-01-01"));
const MAX_DAY = toDayNumber(d("2199-12-31"));
/** Dates aléatoires laissant une marge de 4 ans pour les additions. */
const date = fc.integer({ min: MIN_DAY + 1500, max: MAX_DAY - 1500 }).map(fromDayNumber);
const shift = fc.integer({ min: -1400, max: 1400 });

describe("création", () => {
  it("parseLocalDate valide ou lève une erreur", () => {
    expect(d("2026-12-04")).toBe("2026-12-04");
    expect(() => d("2026-02-30")).toThrow();
  });
  it("tryLocalDate ne lève jamais d'erreur", () => {
    expect(tryLocalDate("2026-12-04")).toBe("2026-12-04");
    expect(tryLocalDate("2026-02-30")).toBeUndefined();
  });
  it("numéro de jour : origine et aller-retour", () => {
    expect(toDayNumber(d("1970-01-01"))).toBe(0);
    expect(fromDayNumber(0)).toBe("1970-01-01");
    expect(fromDayNumber(toDayNumber(d("2024-02-29")))).toBe("2024-02-29");
  });
  it("fromDayNumber refuse un nombre non entier ou hors bornes", () => {
    expect(() => fromDayNumber(1.5)).toThrow(RangeError);
    expect(() => fromDayNumber(MAX_DAY + 1)).toThrow();
    expect(() => fromDayNumber(MIN_DAY - 1)).toThrow();
  });
  it("localDateOf lit le jour affiché par l'appareil, pas le jour UTC", () => {
    expect(localDateOf(new Date(2026, 11, 4, 0, 5))).toBe("2026-12-04");
    expect(localDateOf(new Date(2026, 11, 4, 23, 55))).toBe("2026-12-04");
  });
  it("timestampOf produit un horodatage UTC valide", () => {
    expect(timestampOf(new Date(Date.UTC(2026, 11, 2, 14, 5)))).toBe("2026-12-02T14:05:00.000Z");
    expect(() => timestampOf(new Date(Number.NaN))).toThrow();
  });
});

describe("calculs", () => {
  it.each([
    ["2026-12-31", 1, "2027-01-01"],
    ["2024-02-28", 1, "2024-02-29"],
    ["2025-02-28", 1, "2025-03-01"],
    ["2026-03-01", -1, "2026-02-28"],
    ["2026-03-29", 1, "2026-03-30"], // changement d'heure en Suisse : aucun effet
    ["2026-10-25", 1, "2026-10-26"],
  ] as const)("%s + %d jour → %s", (from, n, to) => expect(addDays(d(from), n)).toBe(to));
  it("addDays refuse un nombre non entier", () => expect(() => addDays(d("2026-01-01"), 0.5)).toThrow(RangeError));
  it("diffDays", () => {
    expect(diffDays(d("2026-08-24"), d("2027-06-25"))).toBe(305);
    expect(diffDays(d("2026-12-04"), d("2026-12-01"))).toBe(-3);
  });
  it("compareLocalDates trie dans l'ordre du calendrier", () => {
    const list: LocalDate[] = [d("2027-01-05"), d("2026-12-31"), d("2026-12-04"), d("2026-12-04")];
    expect([...list].sort(compareLocalDates)).toEqual(["2026-12-04", "2026-12-04", "2026-12-31", "2027-01-05"]);
  });
  it.each([
    ["2026-11-30", 1],
    ["2026-12-04", 5],
    ["2026-12-06", 7],
    ["1970-01-01", 4],
    ["1969-12-29", 1], // avant l'origine : reste correct
    ["1900-01-01", 1],
  ] as const)("%s est le jour ISO %d", (v, wd) => expect(isoWeekday(d(v))).toBe(wd));
  it("mondayOf", () => {
    expect(mondayOf(d("2026-12-06"))).toBe("2026-11-30");
    expect(mondayOf(d("2026-11-30"))).toBe("2026-11-30");
    expect(mondayOf(d("2027-01-01"))).toBe("2026-12-28"); // à cheval sur deux années
  });
  it("propriété : addDays et diffDays sont inverses", () => {
    fc.assert(fc.property(date, shift, (x, n) => diffDays(x, addDays(x, n)) === n));
  });
  it("propriété : l'ordre du texte est l'ordre du calendrier", () => {
    fc.assert(fc.property(date, date, (a, b) => Math.sign(compareLocalDates(a, b)) === Math.sign(diffDays(b, a))));
  });
  it("propriété : mondayOf donne un lundi au plus 6 jours avant", () => {
    fc.assert(
      fc.property(date, (x) => {
        const m = mondayOf(x);
        return isoWeekday(m) === 1 && diffDays(m, x) >= 0 && diffDays(m, x) <= 6;
      }),
    );
  });
});

describe("semaines A/B", () => {
  const ref = d("2026-08-24"); // lundi de rentrée, semaine A
  it("sans référence, la lettre est inconnue", () => expect(weekLetterOf(d("2026-12-04"), undefined)).toBeNull());
  it.each([
    ["2026-08-24", "A"],
    ["2026-08-30", "A"], // dimanche de la même semaine
    ["2026-08-31", "B"],
    ["2026-09-07", "A"],
    ["2026-08-23", "B"], // la semaine d'avant
    ["2026-08-17", "B"],
    ["2026-08-10", "A"], // deux semaines avant
    ["2026-12-27", "B"],
    ["2026-12-31", "A"], // semaine à cheval sur deux années (18 semaines après la référence)
    ["2027-01-01", "A"],
    ["2027-01-04", "B"],
  ] as const)("%s → semaine %s", (v, letter) => expect(weekLetterOf(d(v), ref)).toBe(letter));
  it("la référence peut être n'importe quel jour de sa semaine", () => {
    expect(weekLetterOf(d("2026-08-31"), d("2026-08-27"))).toBe("B");
    expect(weekLetterOf(d("2026-08-31"), d("2026-08-30"))).toBe("B");
  });
  it("propriété : la lettre ne change pas dans une semaine et alterne chaque semaine", () => {
    fc.assert(
      fc.property(date, date, (x, r) => {
        const letter = weekLetterOf(x, r);
        const monday = mondayOf(x);
        for (let i = 0; i < 7; i += 1) if (weekLetterOf(addDays(monday, i), r) !== letter) return false;
        return weekLetterOf(addDays(x, 7), r) !== letter && weekLetterOf(addDays(x, 14), r) === letter;
      }),
    );
  });
  it("weekPatternMatches", () => {
    const a = d("2026-08-26");
    const b = d("2026-09-02");
    expect(weekPatternMatches("AB", a, undefined)).toBe("yes");
    expect(weekPatternMatches("A", a, undefined)).toBe("unknown");
    expect(weekPatternMatches("B", a, undefined)).toBe("unknown");
    expect(weekPatternMatches("A", a, ref)).toBe("yes");
    expect(weekPatternMatches("B", a, ref)).toBe("no");
    expect(weekPatternMatches("A", b, ref)).toBe("no");
    expect(weekPatternMatches("B", b, ref)).toBe("yes");
  });
});

describe("semaines A/B : corrections datées (reprise après des vacances)", () => {
  const reference = d("2026-08-24"); // semaine A
  // Sans correction, le 4 janvier 2027 serait une semaine B ; l'élève corrige : c'est une A.
  const corrections = [{ from: d("2027-01-04"), letter: "A" as const }];
  const source = { reference, corrections };
  it("les semaines AVANT la correction ne changent jamais", () => {
    for (const v of ["2026-08-24", "2026-12-14", "2026-12-21", "2026-12-28", "2027-01-03"]) {
      expect(weekLetterOf(d(v), source)).toBe(weekLetterOf(d(v), reference));
    }
  });
  it("à partir de la correction, l'alternance repart de la lettre choisie", () => {
    expect(weekLetterOf(d("2027-01-03"), reference)).toBe("A");
    expect(weekLetterOf(d("2027-01-04"), reference)).toBe("B");
    expect(weekLetterOf(d("2027-01-04"), source)).toBe("A");
    expect(weekLetterOf(d("2027-01-10"), source)).toBe("A"); // dimanche de la même semaine
    expect(weekLetterOf(d("2027-01-11"), source)).toBe("B");
    expect(weekLetterOf(d("2027-01-18"), source)).toBe("A");
  });
  it("la correction la plus récente qui précède la date s'applique ; l'ordre de la liste est sans effet", () => {
    const two = [{ from: d("2027-02-22"), letter: "B" as const }, ...corrections];
    expect(correctionFor(d("2027-02-21"), two)).toEqual(corrections[0]);
    expect(correctionFor(d("2027-02-24"), two)).toEqual(two[0]);
    expect(correctionFor(d("2027-01-03"), two)).toBeUndefined();
    expect(correctionFor(d("2027-01-03"), undefined)).toBeUndefined();
    expect(weekLetterOf(d("2027-02-15"), { reference, corrections: two })).toBe("A");
    expect(weekLetterOf(d("2027-02-22"), { reference, corrections: two })).toBe("B");
    expect(weekLetterOf(d("2027-03-01"), { reference, corrections: two })).toBe("A");
  });
  it("sans référence : inconnu avant la correction, connu à partir d'elle", () => {
    expect(weekLetterOf(d("2026-12-30"), { corrections })).toBeNull();
    expect(weekLetterOf(d("2027-01-12"), { corrections })).toBe("B");
    expect(weekLetterOf(d("2026-12-30"), {})).toBeNull();
    expect(weekPatternMatches("A", d("2026-12-30"), { corrections })).toBe("unknown");
    expect(weekPatternMatches("A", d("2027-01-05"), { corrections })).toBe("yes");
  });
  it("propriété : une correction ne modifie aucune semaine qui la précède", () => {
    fc.assert(
      fc.property(date, date, date, fc.constantFrom("A" as const, "B" as const), (x, r, from, letter) => {
        const corrected = weekLetterOf(x, { reference: r, corrections: [{ from: mondayOf(from), letter }] });
        if (mondayOf(x) < mondayOf(from)) return corrected === weekLetterOf(x, r);
        return corrected === (diffDays(mondayOf(from), mondayOf(x)) % 14 === 0 ? letter : letter === "A" ? "B" : "A");
      }),
    );
  });
});

describe("périodes de dates (bornes incluses)", () => {
  const range = (start: string, end: string): DateRange => ({ start: d(start), end: d(end) });
  const noel = range("2026-12-21", "2027-01-01");
  it("validité", () => {
    expect(isValidDateRange(noel)).toBe(true);
    expect(isValidDateRange(range("2026-12-04", "2026-12-04"))).toBe(true);
    expect(isValidDateRange(range("2026-12-05", "2026-12-04"))).toBe(false);
  });
  it("appartenance, bornes incluses", () => {
    expect(isDateInRange(d("2026-12-21"), noel)).toBe(true);
    expect(isDateInRange(d("2027-01-01"), noel)).toBe(true);
    expect(isDateInRange(d("2026-12-20"), noel)).toBe(false);
    expect(isDateInRange(d("2027-01-02"), noel)).toBe(false);
  });
  it.each([
    [["2026-12-21", "2027-01-01"], ["2027-01-01", "2027-01-10"], true], // un jour commun
    [["2026-12-21", "2027-01-01"], ["2027-01-02", "2027-01-10"], false], // consécutives
    [["2026-12-01", "2026-12-31"], ["2026-12-10", "2026-12-12"], true], // incluse
  ] as const)("%j et %j → %s", (a, b, expected) => {
    expect(dateRangesOverlap(range(a[0], a[1]), range(b[0], b[1]))).toBe(expected);
    expect(dateRangesOverlap(range(b[0], b[1]), range(a[0], a[1]))).toBe(expected);
  });
  it("propriété : chevauchement ⇔ un jour commun existe", () => {
    const smallRange = fc
      .tuple(fc.integer({ min: 0, max: 40 }), fc.integer({ min: 0, max: 10 }))
      .map(([s, len]) => ({ start: fromDayNumber(20000 + s), end: fromDayNumber(20000 + s + len) }));
    fc.assert(
      fc.property(smallRange, smallRange, (a, b) => {
        let common = false;
        for (let x = toDayNumber(a.start); x <= toDayNumber(a.end); x += 1) {
          if (isDateInRange(fromDayNumber(x), b)) common = true;
        }
        return dateRangesOverlap(a, b) === common;
      }),
    );
  });
});
