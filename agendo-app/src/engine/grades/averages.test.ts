/* Tests des moyennes : table de cas limites, matières sans note, coefficients, arrondis intermédiaires */
import { describe, expect, it } from "vitest";
import edgeCases from "../../../tests/fixtures/grading-edge-cases.json";
import { rules, uniformRules } from "../../../tests/fixtures/grading-rules";
import { EngineInputError, annualAverage, checkGrade, generalAverage, periodAverage, type AverageResult, type GradeInput } from "./averages";
import { fraction, toInteger } from "./fraction";
import type { Centi } from "../../domain/schemas/common";
import type { RoundingMode } from "../../domain/schemas/grading";
import { MAX_CENTI } from "../../domain/schemas/common";

const g = (value: number, weight = 100): GradeInput => ({ value: value as Centi, weight: weight as Centi });
const R = rules();
const rounded = (a: AverageResult | null) => (a === null ? null : toInteger(a.rounded));
/** Erreur levée par une fonction (ou undefined). */
const errorOf = (fn: () => unknown): unknown => {
  try {
    fn();
  } catch (e) {
    return e;
  }
  return undefined;
};
const exactText = (a: AverageResult | null) => (a === null ? null : `${a.exact.num}/${a.exact.den}`);

describe("table versionnée des cas limites (tests/fixtures/grading-edge-cases.json)", () => {
  it("contient au moins les cinq cas du document d'architecture", () => {
    const ids = edgeCases.cases.map((c) => c.id);
    for (const id of ["cas-4,25", "cas-4,45", "cas-4,95", "cas-3,95", "cas-5,05"]) expect(ids).toContain(id);
  });
  it.each(edgeCases.cases.map((c) => [c.id, c] as const))("%s", (_, c) => {
    // Échelle au centième : on teste ici le calcul et l'arrondi, pas l'échelle
    const result = periodAverage(c.grades.map(([v, w]) => g(v as number, w as number)), uniformRules(c.rounding.step, c.rounding.mode as RoundingMode));
    expect(exactText(result)).toBe(c.exact);
    expect(rounded(result)).toBe(c.rounded);
  });
});

describe("periodAverage", () => {
  it("aucune note → null (jamais 0)", () => expect(periodAverage([], R)).toBeNull());
  it("une seule note : la note elle-même", () => expect(rounded(periodAverage([g(600)], R))).toBe(600));
  it("ordre des notes indifférent", () => {
    expect(periodAverage([g(400), g(550, 200), g(350, 50)], R)).toEqual(periodAverage([g(350, 50), g(400), g(550, 200)], R));
  });
  it("coefficient très élevé : exact, sans dépassement", () => {
    const big = MAX_CENTI;
    const grades = [...Array.from({ length: 1000 }, () => g(600, big)), g(100, 1)];
    const result = periodAverage(grades, R);
    // (600 × 10⁹ + 100) / (10⁹ + 1) : exact au centième près, arrondi à 6,0
    expect(result?.exact).toEqual(fraction(600n * 1_000_000_000n + 100n, 1_000_000_001n));
    expect(rounded(result)).toBe(600);
  });
  it.each([
    ["note sous l'échelle", g(50), "gradeOutOfScale"],
    ["note au-dessus de l'échelle", g(650), "gradeOutOfScale"],
    ["note hors du pas", g(425), "gradeOffStep"],
    ["note à virgule", g(4.5), "gradeOutOfScale"],
    ["coefficient nul", g(400, 0), "invalidWeight"],
    ["coefficient négatif", g(400, -100), "invalidWeight"],
    ["coefficient à virgule", g(400, 0.5), "invalidWeight"],
  ])("refuse : %s", (_, grade, code) => {
    expect(() => periodAverage([grade], R)).toThrow(EngineInputError);
    expect(errorOf(() => checkGrade(grade, R))).toMatchObject({ name: "EngineInputError", code });
  });
});

describe("annualAverage et arrondi intermédiaire", () => {
  // Période 1 : 4,5 et 5 → 4,75 (arrondie 4,8) ; période 2 : 4,5 · 4 · 4 · 4 → 4,125 (arrondie 4,1)
  const p1 = periodAverage([g(450), g(500)], R);
  const p2 = periodAverage([g(450), g(400), g(400), g(400)], R);
  const periods = [
    { weight: 100 as Centi, average: p1 },
    { weight: 100 as Centi, average: p2 },
  ];
  it("les notes de période sont bien 4,8 et 4,1", () => expect([rounded(p1), rounded(p2)]).toEqual([480, 410]));
  it("depuis les périodes ARRONDIES : (4,8 + 4,1)/2 = 4,45 → 4,5", () => {
    const a = annualAverage(periods, rules({ aggregation: { annualFrom: "rounded" } }));
    expect(exactText(a)).toBe("445/1");
    expect(rounded(a)).toBe(450);
  });
  it("depuis les périodes EXACTES : (4,75 + 4,125)/2 = 4,4375 → 4,4 : l'arrondi intermédiaire change le résultat", () => {
    const a = annualAverage(periods, rules({ aggregation: { annualFrom: "exact" } }));
    expect(exactText(a)).toBe("1775/4");
    expect(rounded(a)).toBe(440);
  });
  it("poids des périodes inégaux", () => {
    const a = annualAverage([{ weight: 100 as Centi, average: p1 }, { weight: 300 as Centi, average: p2 }], R);
    expect(exactText(a)).toBe("855/2"); // (4,8 + 3 × 4,1)/4 = 4,275
    expect(rounded(a)).toBe(430);
  });
  it("aucune période avec note → null", () => {
    expect(annualAverage([{ weight: 100 as Centi, average: null }], R)).toBeNull();
    expect(annualAverage([], R)).toBeNull();
  });
  it("période sans note : ignorée (skip) ou résultat impossible (noResult), selon la règle", () => {
    const withEmpty = [...periods, { weight: 100 as Centi, average: null }];
    expect(rounded(annualAverage(withEmpty, rules({ aggregation: { emptyPeriod: "skip" } })))).toBe(450);
    expect(annualAverage(withEmpty, rules({ aggregation: { emptyPeriod: "noResult" } }))).toBeNull();
  });
  it("refuse un poids de période nul", () => {
    expect(() => annualAverage([{ weight: 0 as Centi, average: p1 }], R)).toThrow(EngineInputError);
  });
  it("pas d'arrondi annuel (« none ») : la valeur exacte est gardée", () => {
    const a = annualAverage(periods, rules({ aggregation: { annualFrom: "exact" }, rounding: { annual: { step: "none", mode: "halfUp" } } }));
    expect(a?.rounded).toEqual(a?.exact);
  });
});

describe("generalAverage", () => {
  const subject = (value: number, weight = 100) => ({ weight: weight as Centi, average: periodAverage([g(value)], R) });
  it("matières à égalité (poids ignorés) ou pondérées, selon la règle", () => {
    const list = [subject(400, 100), subject(600, 300)];
    expect(rounded(generalAverage(list, rules({ aggregation: { subjectWeighting: "equal" } })))).toBe(500);
    expect(rounded(generalAverage(list, rules({ aggregation: { subjectWeighting: "weighted" } })))).toBe(550);
  });
  it("matière sans note : ignorée (skip) ou résultat impossible (noResult)", () => {
    const list = [subject(400), { weight: 100 as Centi, average: null }];
    expect(rounded(generalAverage(list, rules({ aggregation: { emptySubject: "skip" } })))).toBe(400);
    expect(generalAverage(list, rules({ aggregation: { emptySubject: "noResult" } }))).toBeNull();
  });
  it("aucune matière avec note → null", () => expect(generalAverage([{ weight: 100 as Centi, average: null }], R)).toBeNull());
  it("depuis les notes ARRONDIES ou EXACTES des matières : franchissement du seuil de suffisance", () => {
    // Matière A : 4 · 4 · 4,5 → 4,1666… (arrondie 4,2) ; matière B : 3,5 · 4 → 3,75 (arrondie 3,8)
    const a = { weight: 100 as Centi, average: periodAverage([g(400), g(400), g(450)], R) };
    const b = { weight: 100 as Centi, average: periodAverage([g(350), g(400)], R) };
    expect(rounded(generalAverage([a, b], rules({ aggregation: { generalFrom: "rounded" } })))).toBe(400); // (4,2 + 3,8)/2 = 4,0
    expect(rounded(generalAverage([a, b], rules({ aggregation: { generalFrom: "exact" } })))).toBe(400); // 3,9583… → 4,0
    expect(rounded(generalAverage([a, b], rules({ aggregation: { generalFrom: "exact" }, rounding: { general: { step: 10, mode: "down" } } })))).toBe(390);
  });
});
