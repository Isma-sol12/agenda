/* =========================================================
   Règles de test du moteur de moyennes

   Ce ne sont PAS les règles d'un canton : ce sont des hypothèses de
   test, validées par le schéma GradingRules. Les règles officielles
   viendront des profils (étape 2.4).
   ========================================================= */
import { GradingRulesSchema, type GradingRules, type RoundingMode } from "../../src/domain/schemas/grading";

type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };

/** Hypothèse de test : échelle 1–6 au demi-point, tout arrondi au dixième « vers le haut à la moitié ». */
export const TENTHS_RULES_INPUT = {
  scale: { min: 100, max: 600, step: 50, passing: 400 },
  rounding: {
    period: { step: 10, mode: "halfUp" },
    annual: { step: 10, mode: "halfUp" },
    general: { step: 10, mode: "halfUp" },
  },
  aggregation: { annualFrom: "rounded", generalFrom: "rounded", subjectWeighting: "equal", emptyPeriod: "skip", emptySubject: "skip" },
} as const;

/** Construit des règles validées en modifiant l'hypothèse de base. */
export function rules(overrides: DeepPartial<typeof TENTHS_RULES_INPUT> | Record<string, unknown> = {}): GradingRules {
  const o = overrides as Record<string, Record<string, unknown> | undefined>;
  const base = TENTHS_RULES_INPUT;
  return GradingRulesSchema.parse({
    scale: { ...base.scale, ...o.scale },
    rounding: { ...base.rounding, ...o.rounding },
    aggregation: { ...base.aggregation, ...o.aggregation },
  });
}

/** Règles avec le même arrondi (pas, sens) aux trois niveaux, sur une échelle au centième (pour tester l'arrondi seul). */
export function uniformRules(step: number | "none", mode: RoundingMode, scaleStep = 1): GradingRules {
  const r = { step, mode };
  return rules({ scale: { step: scaleStep }, rounding: { period: r, annual: r, general: r } });
}
