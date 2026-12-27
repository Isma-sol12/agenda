/* =========================================================
   Générateurs aléatoires (fast-check) pour le moteur de moyennes
   ========================================================= */
import fc from "fast-check";
import { GradingRulesSchema, type GradingRules, type RoundingMode } from "../../src/domain/schemas/grading";
import { MAX_CENTI, type Centi } from "../../src/domain/schemas/common";
import type { YearInput } from "../../src/engine/grades/year";
import type { OracleRules } from "../oracle/grades-oracle";

export const MODES: RoundingMode[] = ["halfUp", "halfDown", "halfEven", "down", "up"];

const roundingRule = fc.record({
  step: fc.constantFrom<"none" | number>("none", 1, 5, 10, 25, 50, 100),
  mode: fc.constantFrom(...MODES),
});

/** Règles aléatoires (échelle 1–6 avec un pas variable, tous arrondis et agrégations possibles). */
export const rulesArb = fc
  .record({
    scaleStep: fc.constantFrom(1, 10, 25, 50, 100),
    period: roundingRule,
    annual: roundingRule,
    general: roundingRule,
    annualFrom: fc.constantFrom("rounded", "exact"),
    generalFrom: fc.constantFrom("rounded", "exact"),
    subjectWeighting: fc.constantFrom("equal", "weighted"),
    emptyPeriod: fc.constantFrom("skip", "noResult"),
    emptySubject: fc.constantFrom("skip", "noResult"),
  })
  .map((r) =>
    GradingRulesSchema.parse({
      scale: { min: 100, max: 600, step: r.scaleStep, passing: 400 },
      rounding: { period: r.period, annual: r.annual, general: r.general },
      aggregation: {
        annualFrom: r.annualFrom,
        generalFrom: r.generalFrom,
        subjectWeighting: r.subjectWeighting,
        emptyPeriod: r.emptyPeriod,
        emptySubject: r.emptySubject,
      },
    }),
  );

/** Coefficient : souvent ordinaire, parfois énorme (jusqu'à la borne MAX_CENTI). */
export const weightArb = fc.oneof(
  { weight: 4, arbitrary: fc.constantFrom(50, 100, 200, 300) },
  { weight: 1, arbitrary: fc.integer({ min: 1, max: MAX_CENTI }) },
);

/** Note sur l'échelle des règles. */
export function gradeArb(rules: GradingRules) {
  const { min, max, step } = rules.scale;
  return fc.record({
    value: fc.integer({ min: 0, max: (max - min) / step }).map((k) => (min + k * step) as Centi),
    weight: weightArb.map((w) => w as Centi),
  });
}

/** Année aléatoire : 1 à 12 périodes, 0 à 5 matières, 0 à 5 notes par période. */
export function yearArb(rules: GradingRules, maxPeriods = 12) {
  return fc.integer({ min: 1, max: maxPeriods }).chain((periods) =>
    fc.record({
      periodWeights: fc.array(weightArb.map((w) => w as Centi), { minLength: periods, maxLength: periods }),
      subjects: fc
        .uniqueArray(fc.string({ minLength: 1, maxLength: 4 }), { maxLength: 5 })
        .chain((keys) =>
          fc.tuple(
            ...keys.map((key) =>
              fc.record({
                key: fc.constant(key),
                weight: weightArb.map((w) => w as Centi),
                gradesByPeriod: fc.array(fc.array(gradeArb(rules), { maxLength: 5 }), { minLength: periods, maxLength: periods }),
              }),
            ),
          ),
        ),
    }),
  ) as fc.Arbitrary<YearInput>;
}

/** Règles + année cohérente avec l'échelle des règles. */
export const rulesAndYearArb = (maxPeriods = 12) => rulesArb.chain((rules) => yearArb(rules, maxPeriods).map((year) => ({ rules, year })));

/** Conversion des règles pour l'oracle (qui n'utilise aucun type du moteur). */
export function toOracleRules(r: GradingRules): OracleRules {
  return { period: r.rounding.period, annual: r.rounding.annual, general: r.rounding.general, ...r.aggregation };
}
