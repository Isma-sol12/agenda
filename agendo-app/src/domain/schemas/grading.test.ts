/* Tests du schéma des règles de calcul : tout est explicite, rien n'est supposé */
import { describe, expect, it } from "vitest";
import { GradingRulesSchema, MAX_ALLOWED_GRADES } from "./grading";
import { TENTHS_RULES_INPUT } from "../../../tests/fixtures/grading-rules";

const parse = (o: unknown) => GradingRulesSchema.safeParse(o).success;
const base = TENTHS_RULES_INPUT;
const withScale = (scale: Record<string, number>) => ({ ...base, scale: { ...base.scale, ...scale } });

describe("GradingRulesSchema", () => {
  it("accepte des règles complètes, avec chaque mode et « none »", () => {
    expect(parse(base)).toBe(true);
    for (const mode of ["halfUp", "halfDown", "halfEven", "down", "up"]) {
      expect(parse({ ...base, rounding: { ...base.rounding, annual: { step: "none", mode } } })).toBe(true);
    }
  });
  it("aucune règle n'a de valeur par défaut : chaque champ manquant est refusé", () => {
    for (const key of ["scale", "rounding", "aggregation"] as const) {
      const copy: Record<string, unknown> = { ...base };
      Reflect.deleteProperty(copy, key);
      expect(parse(copy)).toBe(false);
    }
    for (const key of Object.keys(base.aggregation)) {
      const aggregation: Record<string, unknown> = { ...base.aggregation };
      Reflect.deleteProperty(aggregation, key);
      expect(parse({ ...base, aggregation })).toBe(false);
    }
    expect(parse({ ...base, rounding: { period: base.rounding.period, annual: base.rounding.annual } })).toBe(false);
    expect(parse({ ...base, rounding: { ...base.rounding, period: { step: 10 } } })).toBe(false);
  });
  it.each([
    ["min = max", { min: 600, max: 600 }],
    ["min > max", { min: 600, max: 100 }],
    ["pas nul", { step: 0 }],
    ["pas qui ne divise pas l'écart", { step: 30 }],
    ["seuil sous l'échelle", { passing: 50 }],
    ["seuil au-dessus de l'échelle", { passing: 650 }],
    ["trop de notes possibles", { min: 0, max: MAX_ALLOWED_GRADES, step: 1 }],
  ])("refuse l'échelle : %s", (_, scale) => expect(parse(withScale(scale))).toBe(false));
  it("accepte l'échelle au plus grand nombre de notes permis", () => {
    expect(parse(withScale({ min: 0, max: MAX_ALLOWED_GRADES - 1, step: 1, passing: 0 }))).toBe(true);
  });
  it.each([
    ["pas d'arrondi nul", { period: { step: 0, mode: "halfUp" } }],
    ["sens inconnu", { period: { step: 10, mode: "nearest" } }],
    ["pas à virgule", { period: { step: 0.1, mode: "halfUp" } }],
  ])("refuse l'arrondi : %s", (_, r) => expect(parse({ ...base, rounding: { ...base.rounding, ...r } })).toBe(false));
  it("refuse un champ inconnu (aucune règle cachée)", () => {
    expect(parse({ ...base, canton: "geneve" })).toBe(false);
    expect(parse({ ...base, aggregation: { ...base.aggregation, annualFrom: "best" } })).toBe(false);
  });
});
