/* =========================================================
   Note visée : « quelle note me faut-il pour atteindre mon objectif ? »

   On n'inverse pas la formule (source d'erreurs d'arrondi) : on essaie
   CHAQUE note possible de l'échelle, de la plus basse à la plus haute,
   avec le même moteur, et on garde la plus petite qui atteint l'objectif.
   L'objectif est comparé à la valeur ARRONDIE (celle du bulletin).
   ========================================================= */
import type { Centi } from "../../domain/schemas/common";
import type { GradingRules } from "../../domain/schemas/grading";
import type { AverageResult } from "./averages";
import { compare, fromInteger } from "./fraction";
import { simulate } from "./simulator";
import type { YearInput, YearResult } from "./year";

/** Niveau de moyenne visé. */
export type TargetLevel =
  | { kind: "period"; subjectKey: string; periodIndex: number }
  | { kind: "annual"; subjectKey: string }
  | { kind: "generalPeriod"; periodIndex: number }
  | { kind: "general" };

/** Toutes les notes possibles de l'échelle, de la plus basse à la plus haute. */
export function allowedGrades(rules: GradingRules): Centi[] {
  const { min, max, step } = rules.scale;
  const grades: Centi[] = [];
  for (let v = min as number; v <= max; v += step) grades.push(v as Centi);
  return grades;
}

/** Lit la moyenne d'un niveau dans le résultat d'une année. */
export function readLevel(result: YearResult, level: TargetLevel): AverageResult | null {
  switch (level.kind) {
    case "period":
      return result.subjects.find((s) => s.key === level.subjectKey)?.periods[level.periodIndex] ?? null;
    case "annual":
      return result.subjects.find((s) => s.key === level.subjectKey)?.annual ?? null;
    case "generalPeriod":
      return result.generalByPeriod[level.periodIndex] ?? null;
    case "general":
      return result.general;
  }
}

export type RequiredGradeResult =
  /** Même la note la plus basse suffit. */
  | { status: "already"; grade: Centi; resulting: AverageResult }
  /** Plus petite note qui atteint l'objectif. */
  | { status: "reachable"; grade: Centi; resulting: AverageResult }
  /** Même la note la plus haute ne suffit pas (`resulting` : moyenne obtenue avec elle). */
  | { status: "impossible"; resulting: AverageResult }
  /** La moyenne visée ne peut pas être établie (ex. périodes encore sans note avec la règle « noResult »). */
  | { status: "unknown" };

/**
 * Note minimale à obtenir sur une prochaine note (matière, période, coefficient)
 * pour que la moyenne du niveau visé atteigne `target`.
 */
export function requiredGrade(
  input: YearInput,
  slot: { subjectKey: string; periodIndex: number; weight: Centi },
  target: { level: TargetLevel; value: Centi },
  rules: GradingRules,
): RequiredGradeResult {
  const goal = fromInteger(target.value);
  const candidates = allowedGrades(rules);
  let last: AverageResult | null = null;
  for (const [i, value] of candidates.entries()) {
    const { after } = simulate(input, [{ subjectKey: slot.subjectKey, periodIndex: slot.periodIndex, grade: { value, weight: slot.weight } }], rules);
    const resulting = readLevel(after, target.level);
    if (resulting === null) return { status: "unknown" };
    if (compare(resulting.rounded, goal) >= 0) {
      return { status: i === 0 ? "already" : "reachable", grade: value, resulting };
    }
    last = resulting;
  }
  // L'échelle a toujours au moins deux notes (min < max) : `last` est défini ici
  return { status: "impossible", resulting: last as AverageResult };
}
