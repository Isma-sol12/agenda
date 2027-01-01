/* =========================================================
   Formulaire d'une épreuve (sans React)

   Matière et date obligatoires, sujet facultatif. Une épreuve tombe
   pendant un cours : on propose les trois prochains jours de cours de la
   matière, lus dans l'horaire. Une date passée est refusée.
   La validation qui fait foi reste celle du dépôt.
   ========================================================= */
import { RepositoryError } from "../../db/errors";
import type { Dataset } from "../../domain/dataset";
import { tryLocalDate } from "../../domain/dates";
import type { Assessment } from "../../domain/schemas/assessment";
import type { Id, LocalDate, LocalTime } from "../../domain/schemas/common";
import { t } from "../../i18n";
import { nextCourse } from "../../services/queries/schedule";
import { cleanHomeworkText, homeworkErrorMessage } from "../homework/homework-form";

/** Longueur maximale du sujet (schéma Assessment.title). */
export const MAX_TITLE = 100;
const PROPOSED_LESSONS = 3;
const END_OF_DAY = "23:59" as LocalTime;

export interface AssessmentValues {
  subjectId: string;
  title: string;
  /** AAAA-MM-JJ, ou texte en cours de saisie. */
  date: string;
}

export type AssessmentInput = Pick<Assessment, "subjectId" | "date"> & { title: string | undefined };
export type AssessmentCheck = { ok: true; input: AssessmentInput } | { ok: false; errors: { subjectId?: string; date?: string } };

/** Jours des prochains cours de la matière, à partir de demain (annulés et vacances ignorés). */
export function lessonDays(data: Dataset, subjectId: string, today: LocalDate): LocalDate[] {
  const days: LocalDate[] = [];
  let from = today;
  while (subjectId !== "" && days.length < PROPOSED_LESSONS) {
    const next = nextCourse(data, subjectId as Id, { date: from, time: END_OF_DAY });
    if (next === undefined) break;
    from = next.date;
    days.push(from);
  }
  return days;
}

export function checkAssessment(values: AssessmentValues, today: LocalDate): AssessmentCheck {
  const date = tryLocalDate(values.date);
  if (values.subjectId === "" || date === undefined || date < today) {
    return {
      ok: false,
      errors: {
        ...(values.subjectId === "" ? { subjectId: t("exam.error.subject") } : {}),
        ...(date === undefined ? { date: t("exam.error.date") } : date < today ? { date: t("exam.error.past") } : {}),
      },
    };
  }
  return { ok: true, input: { subjectId: values.subjectId as Id, date, title: cleanHomeworkText(values.title) || undefined } };
}

/** Message clair pour une écriture refusée ; dans tous les cas, rien n'a été enregistré. */
export function assessmentErrorMessage(error: unknown): string {
  if (error instanceof RepositoryError && ["conflict", "notFound", "deleted"].includes(error.code)) return t("exam.error.changed");
  return homeworkErrorMessage(error);
}
