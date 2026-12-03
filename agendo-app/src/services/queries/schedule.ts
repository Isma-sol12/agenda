/* =========================================================
   Horaire d'un jour et « prochain cours » d'une matière

   Pour une date donnée :
   - hors de toute année scolaire → « outsideYear » ;
   - pendant des vacances → « holiday » (aucun cours) ;
   - sinon, les cours de l'année ce jour de la semaine, dans leur
     période de validité, selon la semaine A/B, avec les exceptions
     du jour (cours annulé : gardé et marqué ; cours déplacé : nouvel
     horaire ou nouvelle salle).
   Semaine A/B inconnue (référence non réglée) : un cours A ou B est
   gardé et marqué « weekUncertain » ; l'interface le signale au lieu
   de deviner.
   ========================================================= */
import type { Dataset } from "../../domain/dataset";
import { addDays, isDateInRange, isoWeekday, weekLetterOf, weekPatternMatches } from "../../domain/dates";
import type { AcademicYear, Holiday } from "../../domain/schemas/academic";
import type { Id, LocalDate, LocalTime, WeekLetter } from "../../domain/schemas/common";
import type { Course, CourseException } from "../../domain/schemas/course";
import type { Subject } from "../../domain/schemas/subject";
import { compareText, live, liveById, yearContaining } from "./common";

export type ScheduledStatus = "scheduled" | "moved" | "cancelled";

export interface ScheduledCourse {
  course: Course;
  subject: Subject;
  /** Horaire effectif du jour (celui de l'exception si le cours est déplacé). */
  start: LocalTime;
  end: LocalTime;
  room?: string;
  status: ScheduledStatus;
  exception?: CourseException;
  /** Cours A ou B alors que la semaine A/B n'est pas connue. */
  weekUncertain: boolean;
}

export type DaySchedule =
  | { kind: "outsideYear"; date: LocalDate }
  | { kind: "holiday"; date: LocalDate; year: AcademicYear; holidays: Holiday[]; weekLetter: WeekLetter | null }
  | { kind: "school"; date: LocalDate; year: AcademicYear; weekLetter: WeekLetter | null; courses: ScheduledCourse[] };

/** Cours du jour, avec exceptions, vacances et semaines A/B. */
export function daySchedule(data: Dataset, date: LocalDate): DaySchedule {
  const year = yearContaining(data, date);
  if (year === undefined) return { kind: "outsideYear", date };
  const reference = data.settings?.weekAReference;
  const weekLetter = weekLetterOf(date, reference);
  const holidays = live(data, "holidays").filter((h) => isDateInRange(date, h));
  if (holidays.length > 0) return { kind: "holiday", date, year, holidays, weekLetter };

  // Les matières archivées gardent leurs cours passés : on les retrouve aussi
  const subjects = liveById(data, "subjects");
  const exceptions = new Map(live(data, "courseExceptions").filter((e) => e.date === date).map((e) => [e.courseId, e]));
  const weekday = isoWeekday(date);
  const courses: ScheduledCourse[] = [];
  for (const course of live(data, "courses")) {
    if (course.yearId !== year.id || course.weekday !== weekday) continue;
    if ((course.validFrom !== undefined && date < course.validFrom) || (course.validTo !== undefined && date > course.validTo)) continue;
    const match = weekPatternMatches(course.week, date, reference);
    const subject = subjects.get(course.subjectId);
    // Matière supprimée : incohérence déjà signalée à l'ouverture, le cours n'est pas affiché
    if (match === "no" || subject === undefined) continue;
    courses.push(schedule(course, subject, exceptions.get(course.id), match === "unknown"));
  }
  courses.sort((a, b) => compareText(a.start, b.start) || compareText(a.end, b.end) || compareText(a.course.id, b.course.id));
  return { kind: "school", date, year, weekLetter, courses };
}

function schedule(course: Course, subject: Subject, exception: CourseException | undefined, weekUncertain: boolean): ScheduledCourse {
  const room = exception?.newRoom ?? course.room;
  return {
    course,
    subject,
    start: exception?.newStart ?? course.start,
    end: exception?.newEnd ?? course.end,
    ...(room === undefined ? {} : { room }),
    status: exception === undefined ? "scheduled" : exception.kind === "cancelled" ? "cancelled" : "moved",
    ...(exception === undefined ? {} : { exception }),
    weekUncertain,
  };
}

/** Nombre de jours examinés au maximum pour trouver le prochain cours. */
export const NEXT_COURSE_HORIZON_DAYS = 120;

export interface NextCourse {
  date: LocalDate;
  scheduled: ScheduledCourse;
}

/**
 * Prochain cours (non annulé) d'une matière qui COMMENCE après l'instant
 * donné. Undefined si aucun cours dans l'horizon (vacances longues, fin
 * d'année, matière sans cours).
 */
export function nextCourse(
  data: Dataset,
  subjectId: Id,
  now: { date: LocalDate; time: LocalTime },
  horizonDays: number = NEXT_COURSE_HORIZON_DAYS,
): NextCourse | undefined {
  for (let offset = 0; offset <= horizonDays; offset++) {
    const date = addDays(now.date, offset);
    const day = daySchedule(data, date);
    if (day.kind !== "school") continue;
    const found = day.courses.find((c) => c.course.subjectId === subjectId && c.status !== "cancelled" && (offset > 0 || c.start > now.time));
    if (found !== undefined) return { date, scheduled: found };
  }
  return undefined;
}
