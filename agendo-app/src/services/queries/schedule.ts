/* =========================================================
   Horaire d'un jour et « prochain cours » d'une matière

   Pour une date donnée :
   - hors de toute année scolaire → « outsideYear » ;
   - pendant des vacances → « holiday » (aucun cours) ;
   - sinon, les cours de l'année ce jour de la semaine, dans leur
     période de validité, selon la semaine A/B, avec les exceptions
     du jour (cours annulé : gardé et marqué ; cours déplacé : nouvel
     horaire ou nouvelle salle).
   Cours déplacé vers un AUTRE jour (exception avec `newDate`, ce jour-là
   seulement) : au jour d'origine il reste visible, marqué « movedAway » ;
   au nouveau jour il apparaît, marqué « movedHere », même un samedi, un
   dimanche ou pendant des vacances (l'élève l'a confirmé). Il n'apparaît
   au nouveau jour que si la séance d'origine a vraiment lieu (bon jour,
   période de validité, semaine A/B, pas de vacances) : un déplacement ne
   crée jamais un cours qui n'existait pas.
   Semaine A/B inconnue (référence non réglée) : un cours A ou B est
   gardé et marqué « weekUncertain » ; l'interface le signale au lieu
   de deviner.
   ========================================================= */
import type { Dataset } from "../../domain/dataset";
import { addDays, isDateInRange, isoWeekday, weekLetterOf, weekPatternMatches, type WeekAlternation } from "../../domain/dates";
import type { AcademicYear, Holiday } from "../../domain/schemas/academic";
import type { Id, LocalDate, LocalTime, WeekLetter } from "../../domain/schemas/common";
import type { Course, CourseException } from "../../domain/schemas/course";
import type { Subject } from "../../domain/schemas/subject";
import { compareText, live, liveById, yearContaining } from "./common";

/**
 * - scheduled : a lieu normalement ;
 * - moved : même jour, autre horaire ou autre salle ;
 * - cancelled : annulé ce jour-là ;
 * - movedAway : déplacé de ce jour vers un autre (exception.newDate) ;
 * - movedHere : arrive ce jour-là, déplacé depuis exception.date.
 */
export type ScheduledStatus = "scheduled" | "moved" | "cancelled" | "movedAway" | "movedHere";

/** Le cours n'a pas lieu à cet endroit de l'horaire (annulé, ou parti un autre jour). */
export function isAbsent(item: Pick<ScheduledCourse, "status">): boolean {
  return item.status === "cancelled" || item.status === "movedAway";
}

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
  /** Vacances : aucun cours habituel ; seulement les cours déplacés à ce jour-là (courses), s'il y en a. */
  | { kind: "holiday"; date: LocalDate; year: AcademicYear; holidays: Holiday[]; weekLetter: WeekLetter | null; courses: ScheduledCourse[] }
  | { kind: "school"; date: LocalDate; year: AcademicYear; weekLetter: WeekLetter | null; courses: ScheduledCourse[] };

/** Alternance A/B de l'élève (référence et corrections datées). */
function alternationOf(data: Dataset): WeekAlternation {
  return { reference: data.settings?.weekAReference, corrections: data.settings?.weekLetterCorrections };
}

/**
 * La séance habituelle d'un cours a-t-elle lieu à cette date ?
 * undefined : non (autre jour, hors validité ou de l'année, vacances, autre semaine A/B) ;
 * sinon « yes », ou « unknown » si la semaine A/B n'est pas connue.
 */
export function sessionOn(data: Dataset, course: Course, date: LocalDate): "yes" | "unknown" | undefined {
  if (course.weekday !== isoWeekday(date)) return undefined;
  if ((course.validFrom !== undefined && date < course.validFrom) || (course.validTo !== undefined && date > course.validTo)) return undefined;
  if (yearContaining(data, date)?.id !== course.yearId) return undefined;
  if (live(data, "holidays").some((h) => isDateInRange(date, h))) return undefined;
  const match = weekPatternMatches(course.week, date, alternationOf(data));
  return match === "no" ? undefined : match;
}

/** Cours du jour, avec exceptions, vacances et semaines A/B. */
export function daySchedule(data: Dataset, date: LocalDate): DaySchedule {
  const year = yearContaining(data, date);
  if (year === undefined) return { kind: "outsideYear", date };
  const alternation = alternationOf(data);
  const weekLetter = weekLetterOf(date, alternation);
  // Les matières archivées gardent leurs cours passés : on les retrouve aussi
  const subjects = liveById(data, "subjects");
  const allExceptions = live(data, "courseExceptions");
  const incoming = movedHere(data, date, allExceptions, subjects);
  const holidays = live(data, "holidays").filter((h) => isDateInRange(date, h));
  if (holidays.length > 0) return { kind: "holiday", date, year, holidays, weekLetter, courses: sortCourses(incoming) };

  const exceptions = new Map(allExceptions.filter((e) => e.date === date).map((e) => [e.courseId, e]));
  const weekday = isoWeekday(date);
  const courses: ScheduledCourse[] = [];
  for (const course of live(data, "courses")) {
    if (course.yearId !== year.id || course.weekday !== weekday) continue;
    if ((course.validFrom !== undefined && date < course.validFrom) || (course.validTo !== undefined && date > course.validTo)) continue;
    const match = weekPatternMatches(course.week, date, alternation);
    const subject = subjects.get(course.subjectId);
    // Matière supprimée : incohérence déjà signalée à l'ouverture, le cours n'est pas affiché
    if (match === "no" || subject === undefined) continue;
    courses.push(schedule(course, subject, exceptions.get(course.id), match === "unknown"));
  }
  return { kind: "school", date, year, weekLetter, courses: sortCourses([...courses, ...incoming]) };
}

/** Cours déplacés depuis un autre jour vers cette date (seulement si leur séance d'origine a lieu). */
function movedHere(data: Dataset, date: LocalDate, exceptions: readonly CourseException[], subjects: Map<Id, Subject>): ScheduledCourse[] {
  const courses = liveById(data, "courses");
  const found: ScheduledCourse[] = [];
  for (const exception of exceptions) {
    if (exception.newDate !== date || exception.kind !== "moved") continue;
    const course = courses.get(exception.courseId);
    const subject = course === undefined ? undefined : subjects.get(course.subjectId);
    if (course === undefined || subject === undefined) continue;
    const origin = sessionOn(data, course, exception.date);
    if (origin === undefined) continue;
    const room = exception.newRoom ?? course.room;
    found.push({
      course,
      subject,
      start: exception.newStart ?? course.start,
      end: exception.newEnd ?? course.end,
      ...(room === undefined ? {} : { room }),
      status: "movedHere",
      exception,
      weekUncertain: origin === "unknown",
    });
  }
  return found;
}

function sortCourses(courses: ScheduledCourse[]): ScheduledCourse[] {
  return courses.sort((a, b) => compareText(a.start, b.start) || compareText(a.end, b.end) || compareText(a.course.id, b.course.id) || compareText(a.status, b.status));
}

function schedule(course: Course, subject: Subject, exception: CourseException | undefined, weekUncertain: boolean): ScheduledCourse {
  // Parti un autre jour : à sa place habituelle, avec son horaire et sa salle habituels
  const away = exception?.newDate !== undefined;
  const room = away ? course.room : (exception?.newRoom ?? course.room);
  return {
    course,
    subject,
    start: away ? course.start : (exception?.newStart ?? course.start),
    end: away ? course.end : (exception?.newEnd ?? course.end),
    ...(room === undefined ? {} : { room }),
    status: exception === undefined ? "scheduled" : exception.kind === "cancelled" ? "cancelled" : away ? "movedAway" : "moved",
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
 * Prochain cours (ni annulé, ni parti un autre jour ; déplacé ICI compris) d'une matière qui COMMENCE après l'instant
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
    if (day.kind === "outsideYear") continue;
    const found = day.courses.find((c) => c.course.subjectId === subjectId && !isAbsent(c) && (offset > 0 || c.start > now.time));
    if (found !== undefined) return { date, scheduled: found };
  }
  return undefined;
}
