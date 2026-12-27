/* Tests de la note visée : exemples et vérification systématique par recalcul */
import { describe, expect, it } from "vitest";

/** Délai des tests de propriétés : la CI (avec couverture) est plus lente qu'un poste local. */
const PROPERTY_TIMEOUT = 60_000;
import fc from "fast-check";
import { allowedGrades, readLevel, requiredGrade, type TargetLevel } from "./target";
import { simulate } from "./simulator";
import { computeYear, type YearInput } from "./year";
import { compare, fromInteger, toInteger } from "./fraction";
import type { GradeInput } from "./averages";
import { rules } from "../../../tests/fixtures/grading-rules";
import { rulesAndYearArb } from "../../../tests/fixtures/grading-arbitraries";
import type { Centi } from "../../domain/schemas/common";

const g = (value: number, weight = 100): GradeInput => ({ value: value as Centi, weight: weight as Centi });
const c = (n: number) => n as Centi;
const R = rules();
const year: YearInput = {
  periodWeights: [c(100), c(100)],
  subjects: [
    { key: "maths", weight: c(100), gradesByPeriod: [[g(400), g(350)], []] },
    { key: "anglais", weight: c(100), gradesByPeriod: [[g(500)], [g(550)]] },
    { key: "dessin", weight: c(100), gradesByPeriod: [[], []] },
  ],
};
const slot = (subjectKey = "maths", periodIndex = 0, weight = 100) => ({ subjectKey, periodIndex, weight: c(weight) });
const target = (level: TargetLevel, value: number) => ({ level, value: c(value) });
const period0: TargetLevel = { kind: "period", subjectKey: "maths", periodIndex: 0 };

describe("allowedGrades", () => {
  it("toutes les notes de l'échelle, dans l'ordre", () => {
    expect(allowedGrades(R)).toEqual([100, 150, 200, 250, 300, 350, 400, 450, 500, 550, 600]);
    expect(allowedGrades(rules({ scale: { min: 0, max: 20 * 100, step: 100, passing: 1000 } }))).toHaveLength(21);
  });
});

describe("requiredGrade : exemples", () => {
  it("atteignable : maths 4 · 3,5, objectif 4,0 sur la période → il faut 4,5", () => {
    const res = requiredGrade(year, slot(), target(period0, 400), R);
    expect(res.status).toBe("reachable");
    expect(res.status === "reachable" && res.grade).toBe(450); // (4 + 3,5 + 4,5)/3 = 4,0
  });
  it("l'objectif est comparé à la valeur ARRONDIE (celle du bulletin)", () => {
    // Échelle au dixième, une note de 3,5 : (3,5 + x)/2 ≥ 3,95 suffit, car 3,95 s'arrondit à 4,0 → x = 4,4
    const tenths = rules({ scale: { step: 10 } });
    const one: YearInput = { periodWeights: [c(100)], subjects: [{ key: "maths", weight: c(100), gradesByPeriod: [[g(350)]] }] };
    const res = requiredGrade(one, slot(), target(period0, 400), tenths);
    expect(res.status === "reachable" && [res.grade, toInteger(res.resulting.rounded)]).toEqual([440, 400]);
    // Avec une troncature (« down »), 3,95 donne 3,9 : il faut alors 4,5 — la règle est bien lue, pas supposée
    const down = requiredGrade(one, slot(), target(period0, 400), rules({ scale: { step: 10 }, rounding: { period: { step: 10, mode: "down" } } }));
    expect(down.status === "reachable" && down.grade).toBe(450);
  });
  it("déjà atteint : même la note la plus basse suffit", () => {
    const res = requiredGrade(year, slot("anglais", 0), target({ kind: "annual", subjectKey: "anglais" }, 400), R);
    expect(res).toMatchObject({ status: "already", grade: 100 });
  });
  it("impossible : même un 6 ne suffit pas", () => {
    const res = requiredGrade(year, slot(), target(period0, 550), R);
    expect(res.status).toBe("impossible");
    expect(res.status === "impossible" && toInteger(res.resulting.rounded)).toBe(450); // (4 + 3,5 + 6)/3 = 4,5 : la plus haute possible
  });
  it("matière sans aucune note : la note visée est l'objectif lui-même (arrondi compris)", () => {
    const res = requiredGrade(year, slot("dessin", 1), target({ kind: "period", subjectKey: "dessin", periodIndex: 1 }, 450), R);
    expect(res).toMatchObject({ status: "reachable", grade: 450 });
  });
  it("objectif sur la moyenne générale de l'année et d'une période", () => {
    const general = requiredGrade(year, slot("maths", 1), target({ kind: "general" }, 450), R);
    expect(general.status).toBe("reachable");
    const gp = requiredGrade(year, slot("maths", 1), target({ kind: "generalPeriod", periodIndex: 1 }, 500), R);
    expect(gp.status).toBe("reachable");
  });
  it("inconnu : la moyenne visée ne peut pas être établie (règle « noResult » et période vide)", () => {
    const strict = rules({ aggregation: { emptyPeriod: "noResult" } });
    expect(requiredGrade(year, slot("maths", 0), target({ kind: "annual", subjectKey: "maths" }, 400), strict)).toEqual({ status: "unknown" });
  });
  it("inconnu : niveau visé qui n'existe pas", () => {
    expect(requiredGrade(year, slot(), target({ kind: "annual", subjectKey: "chimie" }, 400), R)).toEqual({ status: "unknown" });
    expect(requiredGrade(year, slot(), target({ kind: "period", subjectKey: "chimie", periodIndex: 0 }, 400), R)).toEqual({ status: "unknown" });
    expect(requiredGrade(year, slot(), target({ kind: "period", subjectKey: "maths", periodIndex: 9 }, 400), R)).toEqual({ status: "unknown" });
    expect(requiredGrade(year, slot(), target({ kind: "generalPeriod", periodIndex: 9 }, 400), R)).toEqual({ status: "unknown" });
  });
  it("readLevel lit chaque niveau", () => {
    const res = computeYear(year, R);
    expect(readLevel(res, { kind: "general" })).toBe(res.general);
    expect(readLevel(res, { kind: "generalPeriod", periodIndex: 0 })).toBe(res.generalByPeriod[0]);
  });
});

/** Niveau visé aléatoire qui contient la matière de la note ajoutée. */
const levelArb = (subjectKey: string, periodIndex: number) =>
  fc.constantFrom<TargetLevel>(
    { kind: "period", subjectKey, periodIndex },
    { kind: "annual", subjectKey },
    { kind: "generalPeriod", periodIndex },
    { kind: "general" },
  );

describe("requiredGrade : propriété (fast-check, 1 000 tirages)", () => {
  it("chaque réponse est vérifiée par recalcul : la note suffit, la note juste en dessous ne suffit pas", () => {
    const scenario = rulesAndYearArb(4)
      .filter(({ year }) => year.subjects.length > 0)
      .chain(({ rules: r, year }) =>
        fc.record({
          rules: fc.constant(r),
          year: fc.constant(year),
          subjectIndex: fc.nat({ max: year.subjects.length - 1 }),
          periodIndex: fc.nat({ max: year.periodWeights.length - 1 }),
          weight: fc.constantFrom(50, 100, 200, 300, 1_000_000),
          goal: fc.integer({ min: 100, max: 600 }),
        }),
      )
      .chain((s) => {
        const key = s.year.subjects[s.subjectIndex]?.key ?? "";
        return levelArb(key, s.periodIndex).map((level) => ({ ...s, key, level }));
      });
    fc.assert(
      fc.property(scenario, ({ rules: r, year: y, key, periodIndex, weight, goal, level }) => {
        const res = requiredGrade(y, { subjectKey: key, periodIndex, weight: c(weight) }, { level, value: c(goal) }, r);
        const reach = (value: number) => {
          const after = readLevel(simulate(y, [{ subjectKey: key, periodIndex, grade: { value: c(value), weight: c(weight) } }], r).after, level);
          return after === null ? null : compare(after.rounded, fromInteger(goal)) >= 0;
        };
        switch (res.status) {
          case "already":
            return res.grade === r.scale.min && reach(r.scale.min) === true;
          case "reachable":
            return res.grade > r.scale.min && reach(res.grade) === true && reach(res.grade - r.scale.step) === false;
          case "impossible":
            return reach(r.scale.max) === false;
          case "unknown":
            return reach(r.scale.min) === null;
        }
      }),
      { numRuns: 1000 },
    );
  }, PROPERTY_TIMEOUT);
});
