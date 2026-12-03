/* Tests des heures locales et des chevauchements de créneaux */
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  compareLocalTimes,
  durationMinutes,
  findOverlaps,
  fromMinutes,
  isTimeInRange,
  isValidTimeRange,
  localTimeOf,
  parseLocalTime,
  timeRangesOverlap,
  toMinutes,
  type TimeRange,
} from "./times";

const t = parseLocalTime;
const r = (start: string, end: string): TimeRange => ({ start: t(start), end: t(end) });
const minute = fc.integer({ min: 0, max: 1439 });

describe("conversion en minutes", () => {
  it("convertit dans les deux sens", () => {
    expect(toMinutes(t("10:10"))).toBe(610);
    expect(toMinutes(t("00:00"))).toBe(0);
    expect(fromMinutes(1439)).toBe("23:59");
    expect(fromMinutes(485)).toBe("08:05");
  });
  it.each([-1, 1440, 1.5, Number.NaN])("fromMinutes refuse %s", (n) => expect(() => fromMinutes(n)).toThrow(RangeError));
  it("parseLocalTime refuse une heure invalide", () => expect(() => parseLocalTime("24:00")).toThrow());
  it("propriété : aller-retour exact", () => {
    fc.assert(fc.property(minute, (m) => toMinutes(fromMinutes(m)) === m));
  });
  it("propriété : l'ordre du texte est l'ordre des heures", () => {
    fc.assert(
      fc.property(minute, minute, (a, b) => Math.sign(compareLocalTimes(fromMinutes(a), fromMinutes(b))) === Math.sign(a - b)),
    );
  });
  it("localTimeOf lit l'heure locale de l'appareil", () => {
    expect(localTimeOf(new Date(2026, 11, 4, 8, 5, 59))).toBe("08:05");
  });
});

describe("créneaux", () => {
  it("valide un créneau (début strictement avant la fin)", () => {
    expect(isValidTimeRange(r("08:00", "08:45"))).toBe(true);
    expect(isValidTimeRange(r("08:45", "08:45"))).toBe(false);
    expect(isValidTimeRange(r("09:00", "08:00"))).toBe(false);
  });
  it("calcule la durée", () => expect(durationMinutes(r("08:00", "09:35"))).toBe(95));
  it("fin exclue", () => {
    const c = r("08:00", "08:45");
    expect(isTimeInRange(t("08:00"), c)).toBe(true);
    expect(isTimeInRange(t("08:44"), c)).toBe(true);
    expect(isTimeInRange(t("08:45"), c)).toBe(false);
    expect(isTimeInRange(t("07:59"), c)).toBe(false);
  });
});

describe("timeRangesOverlap", () => {
  it.each([
    [["08:00", "08:45"], ["08:45", "09:30"], false], // se touchent seulement
    [["08:00", "08:45"], ["08:44", "09:30"], true],
    [["08:00", "10:00"], ["08:30", "09:00"], true], // inclus
    [["08:00", "08:45"], ["08:00", "08:45"], true], // identiques
    [["10:00", "11:00"], ["08:00", "09:00"], false],
  ] as const)("%j et %j → %s", (a, b, expected) => {
    expect(timeRangesOverlap(r(a[0], a[1]), r(b[0], b[1]))).toBe(expected);
    expect(timeRangesOverlap(r(b[0], b[1]), r(a[0], a[1]))).toBe(expected);
  });
});

/** Créneau valide aléatoire. */
const range = fc
  .tuple(minute, minute)
  .filter(([a, b]) => a !== b)
  .map(([a, b]): TimeRange => ({ start: fromMinutes(Math.min(a, b)), end: fromMinutes(Math.max(a, b)) }));

describe("findOverlaps", () => {
  it("trouve les paires qui se chevauchent, triées", () => {
    const list = [r("10:00", "11:00"), r("08:00", "08:45"), r("08:30", "09:15"), r("08:45", "09:30"), r("10:30", "10:40")];
    expect(findOverlaps(list)).toEqual([
      [0, 4],
      [1, 2],
      [2, 3],
    ]);
  });
  it("créneaux qui commencent à la même heure : ordre des indices conservé (test déterministe)", () => {
    expect(findOverlaps([r("09:00", "10:00"), r("08:00", "08:30"), r("09:00", "09:30")])).toEqual([[0, 2]]);
  });
  it("liste vide ou sans chevauchement", () => {
    expect(findOverlaps([])).toEqual([]);
    expect(findOverlaps([r("08:00", "08:45"), r("08:45", "09:30")])).toEqual([]);
  });
  it("propriété : même résultat que la comparaison de toutes les paires", () => {
    fc.assert(
      fc.property(fc.array(range, { maxLength: 12 }), (list) => {
        const expected: Array<[number, number]> = [];
        list.forEach((a, i) =>
          list.forEach((b, j) => {
            if (i < j && timeRangesOverlap(a, b)) expected.push([i, j]);
          }),
        );
        expect(findOverlaps(list)).toEqual(expected);
      }),
    );
  });
  it("propriété : le chevauchement est symétrique", () => {
    fc.assert(fc.property(range, range, (a, b) => timeRangesOverlap(a, b) === timeRangesOverlap(b, a)));
  });
});
