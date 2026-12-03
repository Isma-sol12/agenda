/* =========================================================
   Moyennes d'une année : par matière (périodes, annuelle) et générale

   Relie les données de la base au moteur (engine/grades), sans y
   ajouter aucune règle :
   - les règles viennent de resolveEffectiveRules (officielles d'abord,
     règles personnelles seulement sans profil officiel) ;
   - les périodes de l'année, dans l'ordre, et leurs poids ;
   - une note hors de l'échelle des règles (par exemple après un
     changement de profil) n'est pas comptée : elle est rendue dans
     « rejectedGrades » au lieu de faire échouer tout le calcul ;
   - matières comptées dans la moyenne générale : si l'exclusion de
     disciplines est une règle VÉRIFIÉE du profil, elle seule décide ;
     sinon, le choix de l'élève (countsInGeneralAverage) s'applique,
     en plus des exclusions éventuelles du profil.
   ========================================================= */
import type { Dataset } from "../../domain/dataset";
import type { AcademicPeriod, AcademicYear } from "../../domain/schemas/academic";
import type { Centi, Id } from "../../domain/schemas/common";
import type { Grade } from "../../domain/schemas/grade";
import type { Subject } from "../../domain/schemas/subject";
import { EngineInputError, checkGrade, type AverageResult, type GradeInput } from "../../engine/grades/averages";
import { computeYear } from "../../engine/grades/year";
import type { EffectiveGradingRules, OfficialGradingRules, RuleKey } from "../../profiles/grading";
import type { GradingRules } from "../../domain/schemas/grading";
import { compareText, live, liveById } from "./common";

/** Coefficient d'une matière sans coefficient saisi : 1. */
export const DEFAULT_SUBJECT_WEIGHT = 100 as Centi;

export interface SubjectAverages {
  subject: Subject;
  /** Comptée dans la moyenne générale. */
  counted: boolean;
  /** Note de chaque période (dans l'ordre des périodes), null sans note. */
  periods: Array<AverageResult | null>;
  annual: AverageResult | null;
}

export interface RejectedGrade {
  grade: Grade;
  reason: EngineInputError["code"];
}

export type YearAverages =
  | { status: "noRules" }
  | { status: "unknownYear" }
  | { status: "noPeriods"; year: AcademicYear }
  | {
      status: "ok";
      year: AcademicYear;
      rulesSource: "official" | "custom";
      /** Règles officielles encore « à confirmer » : à signaler à côté des moyennes. */
      unconfirmedRules: readonly RuleKey[];
      periods: AcademicPeriod[];
      subjects: SubjectAverages[];
      generalByPeriod: Array<AverageResult | null>;
      general: AverageResult | null;
      rejectedGrades: RejectedGrade[];
    };

/** La matière compte-t-elle dans la moyenne générale ? */
export function isCounted(subject: Subject, official: OfficialGradingRules | undefined): boolean {
  if (official === undefined) return subject.countsInGeneralAverage;
  const excluded = subject.catalogKey !== undefined && official.generalAverage.excludedCatalogKeys.includes(subject.catalogKey);
  if (official.status["generalAverage.excludedCatalogKeys"].status === "verified") return !excluded;
  return subject.countsInGeneralAverage && !excluded;
}

/** Toutes les moyennes d'une année scolaire. */
export function yearAverages(data: Dataset, yearId: Id, effective: EffectiveGradingRules): YearAverages {
  if (effective.source === "none") return { status: "noRules" };
  const year = liveById(data, "years").get(yearId);
  if (year === undefined) return { status: "unknownYear" };
  const periods = live(data, "periods")
    .filter((p) => p.yearId === yearId)
    .sort((a, b) => a.order - b.order);
  if (periods.length === 0) return { status: "noPeriods", year };

  const rules: GradingRules = effective.rules;
  const official = effective.source === "official" ? effective.official : undefined;
  const periodIndex = new Map(periods.map((p, i) => [p.id, i]));
  const subjects = liveById(data, "subjects");
  const gradesBySubject = new Map<Id, GradeInput[][]>();
  const rejectedGrades: RejectedGrade[] = [];
  for (const grade of live(data, "grades")) {
    const index = periodIndex.get(grade.periodId);
    if (index === undefined) continue; // note d'une autre année
    if (!subjects.has(grade.subjectId)) {
      rejectedGrades.push({ grade, reason: "unknownSubject" });
      continue;
    }
    try {
      checkGrade(grade, rules);
    } catch (error) {
      rejectedGrades.push({ grade, reason: (error as EngineInputError).code });
      continue;
    }
    const byPeriod = gradesBySubject.get(grade.subjectId) ?? periods.map(() => []);
    (byPeriod[index] as GradeInput[]).push({ value: grade.value, weight: grade.weight });
    gradesBySubject.set(grade.subjectId, byPeriod);
  }

  // Matières affichées : celles qui ont des notes cette année, et les matières non archivées
  const shown = [...subjects.values()]
    .filter((s) => gradesBySubject.has(s.id) || s.archivedAt === undefined)
    .sort((a, b) => compareText(a.createdAt, b.createdAt) || compareText(a.id, b.id));
  const input = (list: Subject[]) => ({
    periodWeights: periods.map((p) => p.weight),
    subjects: list.map((s) => ({
      key: s.id,
      weight: s.generalAverageWeight ?? DEFAULT_SUBJECT_WEIGHT,
      gradesByPeriod: gradesBySubject.get(s.id) ?? periods.map(() => []),
    })),
  });
  const all = computeYear(input(shown), rules);
  // La moyenne générale ne prend que les matières comptées
  const general = computeYear(input(shown.filter((s) => isCounted(s, official))), rules);

  return {
    status: "ok",
    year,
    rulesSource: effective.source,
    unconfirmedRules: official?.toConfirm ?? [],
    periods,
    subjects: shown.map((subject, i) => {
      const result = all.subjects[i] as (typeof all.subjects)[number];
      return { subject, counted: isCounted(subject, official), periods: result.periods, annual: result.annual };
    }),
    generalByPeriod: general.generalByPeriod,
    general: general.general,
    rejectedGrades: rejectedGrades.sort((a, b) => compareText(a.grade.date, b.grade.date) || compareText(a.grade.id, b.grade.id)),
  };
}

/** Moyennes d'une seule matière (undefined si la matière n'est pas affichée cette année). */
export function subjectAverages(data: Dataset, yearId: Id, subjectId: Id, effective: EffectiveGradingRules): SubjectAverages | undefined {
  const result = yearAverages(data, yearId, effective);
  return result.status === "ok" ? result.subjects.find((s) => s.subject.id === subjectId) : undefined;
}
