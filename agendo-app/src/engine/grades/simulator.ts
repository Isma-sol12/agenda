/* =========================================================
   Simulateur : « et si j'avais telle note ? »

   Ajoute des notes hypothétiques puis recalcule TOUT avec le même
   moteur (computeYear). Aucune formule inversée : le résultat est
   cohérent par construction avec les moyennes affichées.
   ========================================================= */
import type { GradingRules } from "../../domain/schemas/grading";
import { EngineInputError, type GradeInput } from "./averages";
import { computeYear, type YearInput, type YearResult } from "./year";

export interface HypotheticalGrade {
  subjectKey: string;
  /** Rang de la période (0 = première période de l'année). */
  periodIndex: number;
  grade: GradeInput;
}

/** Copie des données de l'année avec les notes hypothétiques ajoutées (l'entrée n'est pas modifiée). */
export function withGrades(input: YearInput, additions: readonly HypotheticalGrade[]): YearInput {
  for (const a of additions) {
    if (!input.subjects.some((s) => s.key === a.subjectKey)) throw new EngineInputError("unknownSubject", "matière inconnue");
    if (!Number.isInteger(a.periodIndex) || a.periodIndex < 0 || a.periodIndex >= input.periodWeights.length) {
      throw new EngineInputError("unknownPeriod", "période inconnue");
    }
  }
  return {
    periodWeights: input.periodWeights,
    subjects: input.subjects.map((s) => ({
      ...s,
      gradesByPeriod: s.gradesByPeriod.map((grades, i) => [
        ...grades,
        ...additions.filter((a) => a.subjectKey === s.key && a.periodIndex === i).map((a) => a.grade),
      ]),
    })),
  };
}

export interface SimulationResult {
  before: YearResult;
  after: YearResult;
}

/** Moyennes avant et après l'ajout des notes hypothétiques. */
export function simulate(input: YearInput, additions: readonly HypotheticalGrade[], rules: GradingRules): SimulationResult {
  return { before: computeYear(input, rules), after: computeYear(withGrades(input, additions), rules) };
}
