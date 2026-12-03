/* =========================================================
   Moyennes : matière sur une période, matière sur l'année, générale

   Fonctions pures. Elles reçoivent des données simples et les règles
   (GradingRules), jamais un canton. Une moyenne sans aucune note vaut
   `null`, jamais 0.
   ========================================================= */
import type { Centi } from "../../domain/schemas/common";
import type { GradingRules } from "../../domain/schemas/grading";
import { fromInteger, weightedMean, type Fraction } from "./fraction";
import { applyRounding } from "./rounding";

/** Erreur de données d'entrée (note hors échelle, coefficient nul…). */
export class EngineInputError extends Error {
  constructor(
    readonly code: "gradeOutOfScale" | "gradeOffStep" | "invalidWeight" | "periodCountMismatch" | "noPeriods" | "duplicateSubject" | "unknownSubject" | "unknownPeriod",
    message: string,
  ) {
    super(message);
    this.name = "EngineInputError";
  }
}

/** Une note : valeur et coefficient, en centièmes. */
export interface GradeInput {
  value: Centi;
  weight: Centi;
}

/** Résultat d'un niveau : valeur exacte, et valeur après l'arrondi officiel de ce niveau. */
export interface AverageResult {
  exact: Fraction;
  rounded: Fraction;
}

/** Résultat pondéré d'un niveau inférieur (période d'une matière, matière dans la générale). */
export interface WeightedAverage {
  weight: Centi;
  average: AverageResult | null;
}

function checkWeight(weight: number): bigint {
  if (!Number.isSafeInteger(weight) || weight <= 0) throw new EngineInputError("invalidWeight", "coefficient strictement positif attendu");
  return BigInt(weight);
}

/** Vérifie qu'une note respecte l'échelle des règles (bornes et pas). */
export function checkGrade(grade: GradeInput, rules: GradingRules): void {
  const { min, max, step } = rules.scale;
  if (!Number.isSafeInteger(grade.value) || grade.value < min || grade.value > max) {
    throw new EngineInputError("gradeOutOfScale", "note hors de l'échelle");
  }
  if ((grade.value - min) % step !== 0) throw new EngineInputError("gradeOffStep", "note hors du pas de l'échelle");
  checkWeight(grade.weight);
}

/** Moyenne pondérée de niveaux inférieurs, en prenant leur valeur arrondie ou exacte. */
function aggregate(
  parts: readonly WeightedAverage[],
  from: "rounded" | "exact",
  whenEmpty: "skip" | "noResult",
  equalWeights: boolean,
): Fraction | null {
  const items: Array<{ value: Fraction; weight: bigint }> = [];
  for (const part of parts) {
    const weight = checkWeight(part.weight);
    if (part.average === null) {
      if (whenEmpty === "noResult") return null;
      continue;
    }
    items.push({ value: from === "rounded" ? part.average.rounded : part.average.exact, weight: equalWeights ? 1n : weight });
  }
  return weightedMean(items);
}

/** Note d'une matière sur une période : moyenne pondérée des notes, puis arrondi « period ». */
export function periodAverage(grades: readonly GradeInput[], rules: GradingRules): AverageResult | null {
  for (const g of grades) checkGrade(g, rules);
  const exact = weightedMean(grades.map((g) => ({ value: fromInteger(g.value), weight: BigInt(g.weight) })));
  return exact === null ? null : { exact, rounded: applyRounding(exact, rules.rounding.period) };
}

/** Note annuelle d'une matière : moyenne pondérée des périodes (arrondies ou exactes), puis arrondi « annual ». */
export function annualAverage(periods: readonly WeightedAverage[], rules: GradingRules): AverageResult | null {
  const { annualFrom, emptyPeriod } = rules.aggregation;
  const exact = aggregate(periods, annualFrom, emptyPeriod, false);
  return exact === null ? null : { exact, rounded: applyRounding(exact, rules.rounding.annual) };
}

/** Moyenne générale (d'une période ou de l'année) : moyenne des matières (arrondies ou exactes), puis arrondi « general ». */
export function generalAverage(subjects: readonly WeightedAverage[], rules: GradingRules): AverageResult | null {
  const { generalFrom, emptySubject, subjectWeighting } = rules.aggregation;
  const exact = aggregate(subjects, generalFrom, emptySubject, subjectWeighting === "equal");
  return exact === null ? null : { exact, rounded: applyRounding(exact, rules.rounding.general) };
}
