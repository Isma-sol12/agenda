/* Tests du simulateur */
import { describe, expect, it } from "vitest";
import { simulate, withGrades } from "./simulator";
import { EngineInputError, type GradeInput } from "./averages";
import { toInteger } from "./fraction";
import { rules } from "../../../tests/fixtures/grading-rules";
import type { YearInput } from "./year";
import type { Centi } from "../../domain/schemas/common";

const g = (value: number, weight = 100): GradeInput => ({ value: value as Centi, weight: weight as Centi });
const c = (n: number) => n as Centi;
const R = rules();
const year: YearInput = {
  periodWeights: [c(100), c(100), c(100)],
  subjects: [
    { key: "maths", weight: c(100), gradesByPeriod: [[g(400), g(450)], [], []] },
    { key: "histoire", weight: c(100), gradesByPeriod: [[g(500)], [], []] },
  ],
};

describe("simulate", () => {
  it("avant / après une note hypothétique, à tous les niveaux", () => {
    const { before, after } = simulate(year, [{ subjectKey: "maths", periodIndex: 0, grade: g(600, 200) }], R);
    expect(toInteger(before.subjects[0]?.periods[0]?.rounded ?? { num: 0n, den: 1n })).toBe(430); // 4,25
    expect(toInteger(after.subjects[0]?.periods[0]?.rounded ?? { num: 0n, den: 1n })).toBe(510); // (4 + 4,5 + 12)/4 = 5,125
    expect(after.general?.rounded).toEqual({ num: 510n, den: 1n }); // (5,1 + 5,0)/2 = 5,05 → 5,1
  });
  it("plusieurs notes, dans une période encore vide", () => {
    const { after } = simulate(
      year,
      [
        { subjectKey: "histoire", periodIndex: 2, grade: g(350) },
        { subjectKey: "histoire", periodIndex: 2, grade: g(400) },
      ],
      R,
    );
    expect(after.subjects[1]?.periods[2]?.rounded).toEqual({ num: 380n, den: 1n }); // 3,75 → 3,8
  });
  it("aucune note hypothétique : avant = après", () => {
    const { before, after } = simulate(year, [], R);
    expect(after).toEqual(before);
  });
  it("ne modifie pas les données d'entrée", () => {
    const copy = structuredClone(year);
    withGrades(year, [{ subjectKey: "maths", periodIndex: 1, grade: g(600) }]);
    expect(year).toEqual(copy);
  });
  it.each([
    ["matière inconnue", { subjectKey: "chimie", periodIndex: 0 }, "unknownSubject"],
    ["période négative", { subjectKey: "maths", periodIndex: -1 }, "unknownPeriod"],
    ["période au-delà de l'année", { subjectKey: "maths", periodIndex: 3 }, "unknownPeriod"],
    ["période non entière", { subjectKey: "maths", periodIndex: 0.5 }, "unknownPeriod"],
  ])("refuse : %s", (_, slot, code) => {
    expect(() => simulate(year, [{ ...slot, grade: g(400) }], R)).toThrow(EngineInputError);
    expect(() => simulate(year, [{ ...slot, grade: g(400) }], R)).toThrow(expect.objectContaining({ code }));
  });
  it("refuse une note hypothétique hors échelle", () => {
    expect(() => simulate(year, [{ subjectKey: "maths", periodIndex: 0, grade: g(425) }], R)).toThrow(expect.objectContaining({ code: "gradeOffStep" }));
  });
});
