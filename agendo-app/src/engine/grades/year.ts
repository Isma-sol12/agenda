/* =========================================================
   Calcul complet d'une année scolaire

   Entrée : les poids des périodes de l'année (nombre libre) et, pour
   chaque matière comptée, ses notes rangées par période. Sortie :
   toutes les moyennes, à tous les niveaux, exactes et arrondies.
   Le choix des matières comptées dans la moyenne générale est fait
   AVANT (par l'appelant, selon les règles officielles du profil).
   ========================================================= */
import type { Centi } from "../../domain/schemas/common";
import type { GradingRules } from "../../domain/schemas/grading";
import { EngineInputError, annualAverage, generalAverage, periodAverage, type AverageResult, type GradeInput } from "./averages";

export interface SubjectYearInput {
  /** Identifiant libre de la matière (le moteur ne le lit pas, il sert à retrouver le résultat). */
  key: string;
  /** Poids de la matière dans la moyenne générale (utilisé si subjectWeighting = "weighted"). */
  weight: Centi;
  /** Notes de chaque période, dans l'ordre des périodes de l'année. */
  gradesByPeriod: ReadonlyArray<readonly GradeInput[]>;
}

export interface YearInput {
  /** Poids de chaque période dans la note annuelle (au moins une période). */
  periodWeights: readonly Centi[];
  subjects: readonly SubjectYearInput[];
}

export interface SubjectYearResult {
  key: string;
  periods: Array<AverageResult | null>;
  annual: AverageResult | null;
}

export interface YearResult {
  subjects: SubjectYearResult[];
  /** Moyenne générale de chaque période. */
  generalByPeriod: Array<AverageResult | null>;
  /** Moyenne générale de l'année. */
  general: AverageResult | null;
}

/** Calcule toutes les moyennes d'une année. */
export function computeYear(input: YearInput, rules: GradingRules): YearResult {
  const count = input.periodWeights.length;
  if (count === 0) throw new EngineInputError("noPeriods", "au moins une période attendue");
  const keys = new Set<string>();
  for (const s of input.subjects) {
    if (keys.has(s.key)) throw new EngineInputError("duplicateSubject", "matière en double");
    keys.add(s.key);
    if (s.gradesByPeriod.length !== count) throw new EngineInputError("periodCountMismatch", "une liste de notes par période attendue");
  }

  const subjects = input.subjects.map((s): SubjectYearResult => {
    const periods = s.gradesByPeriod.map((grades) => periodAverage(grades, rules));
    const annual = annualAverage(
      periods.map((average, i) => ({ weight: input.periodWeights[i] as Centi, average })),
      rules,
    );
    return { key: s.key, periods, annual };
  });

  const generalByPeriod = input.periodWeights.map((_, i) =>
    generalAverage(
      subjects.map((s, j) => ({ weight: (input.subjects[j] as SubjectYearInput).weight, average: s.periods[i] ?? null })),
      rules,
    ),
  );
  const general = generalAverage(
    subjects.map((s, j) => ({ weight: (input.subjects[j] as SubjectYearInput).weight, average: s.annual })),
    rules,
  );
  return { subjects, generalByPeriod, general };
}
