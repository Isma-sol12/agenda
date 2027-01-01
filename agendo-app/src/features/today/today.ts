/* =========================================================
   Logique de l'onglet Aujourd'hui (sans React, sans horloge)

   - Cours : celui en cours ou le prochain, puis le suivant ; un cours
     annulé ou parti un autre jour n'y est pas.
   - Devoirs à faire pour aujourd'hui et demain seulement ; les autres
     sont dans l'onglet Devoirs.
   - Épreuves à venir, la plus proche d'abord (aujourd'hui compris).
   ========================================================= */
import type { Dataset } from "../../domain/dataset";
import type { LocalDate } from "../../domain/schemas/common";
import type { Assessment } from "../../domain/schemas/assessment";
import type { Subject } from "../../domain/schemas/subject";
import { live, liveById } from "../../services/queries/common";
import type { HomeworkItem } from "../../services/queries/homework";
import { daySchedule, isAbsent, type ScheduledCourse } from "../../services/queries/schedule";
import { compareText } from "../../utils/compare";
import { t } from "../../i18n";
import { DEFAULT_FILTER, homeworkSections } from "../homework/homework";
import { coursesOf, timingOf, type Moment } from "../schedule/schedule";
import type { ScheduleData } from "../schedule/useSchedule";

export interface TodayCourses {
  /** Cours en cours ou à venir aujourd'hui, dans l'ordre. */
  left: ScheduledCourse[];
  /** Ce qui est dit quand il n'en reste aucun. */
  message: string;
  /** Aucun cours de toute l'année : l'horaire est à remplir. */
  empty: boolean;
}

export function todayCourses({ data, year }: Pick<ScheduleData, "data" | "year">, now: Moment): TodayCourses {
  const day = daySchedule(data, now.date);
  const courses = coursesOf(day).filter((c) => !isAbsent(c));
  const empty = !live(data, "courses").some((c) => c.yearId === year?.id);
  const message = empty
    ? t("today.emptySchedule")
    : day.kind === "outsideYear"
      ? t("schedule.outsideYear")
      : day.kind === "holiday"
        ? day.holidays.map((h) => h.label).join(", ")
        : courses.length > 0
          ? t("today.coursesOver")
          : t("today.noCourse");
  return { left: courses.filter((c) => timingOf(now.date, c, now) !== "past"), message, empty };
}

export type DueDay = "today" | "tomorrow";

/** Devoirs à faire pour aujourd'hui, puis pour demain (les importants d'abord). */
export function dueSoon(data: Dataset, today: LocalDate): Array<HomeworkItem & { due: DueDay }> {
  return homeworkSections(data, today, DEFAULT_FILTER).flatMap(({ kind, items }) => (kind === "today" || kind === "tomorrow" ? items.map((item) => ({ ...item, due: kind })) : []));
}

/** Épreuves à venir ; celles d'une matière archivée ne sont pas montrées. */
export function upcomingAssessments(data: Dataset, today: LocalDate): Array<{ assessment: Assessment; subject: Subject }> {
  const subjects = liveById(data, "subjects");
  return live(data, "assessments")
    .filter((a) => a.date >= today)
    .sort((a, b) => compareText(a.date, b.date) || compareText(a.createdAt, b.createdAt))
    .flatMap((assessment) => {
      const subject = subjects.get(assessment.subjectId);
      return subject === undefined || subject.archivedAt !== undefined ? [] : [{ assessment, subject }];
    });
}
