/* =========================================================
   Écritures de l'horaire (étape 3.3)

   Tout passe par les dépôts (Zod + intégrité + transaction). Quand une
   action écrit plusieurs enregistrements (enseignant créé + cours), elle
   le fait dans UNE transaction : tout ou rien. Les suppressions sont
   douces et peuvent être annulées (« Annuler » du message).
   ========================================================= */
import type { ReadyDatabase } from "../../db/open";
import type { Holiday } from "../../domain/schemas/academic";
import type { Course, CourseException } from "../../domain/schemas/course";
import type { Id, LocalDate, WeekLetter } from "../../domain/schemas/common";
import type { LessonSlot, LessonSlotSet } from "../../domain/schemas/student";
import { addDays, mondayOf } from "../../domain/dates";
import { settingsInputOf } from "../setup/save";
import type { CourseInput, MoveChange } from "./course-form";

type ScheduleDb = Pick<ReadyDatabase, "repositories" | "transaction">;

const sameName = (a: string, b: string) => a.localeCompare(b, "fr", { sensitivity: "base" }) === 0;

/** Enseignant de ce nom (non archivé), créé s'il n'existe pas. À appeler DANS une transaction. */
export async function resolveTeacher(db: Pick<ReadyDatabase, "repositories">, name: string | undefined): Promise<Id | undefined> {
  if (name === undefined) return undefined;
  const teachers = await db.repositories.teachers.listUnarchived();
  const found = teachers.find((x) => sameName(x.displayName, name));
  if (found !== undefined) return found.id;
  return (await db.repositories.teachers.create({ displayName: name })).id;
}

/** Ajoute un cours (yearId : année affichée) ou modifie un cours existant. */
export function saveCourse(db: ScheduleDb, input: CourseInput, target: { yearId: Id } | { course: Course }): Promise<Course> {
  return db.transaction(async () => {
    const teacherId = await resolveTeacher(db, input.teacherName);
    const fields = {
      subjectId: input.subjectId,
      weekday: input.weekday,
      start: input.start,
      end: input.end,
      slotNames: input.slotNames,
      week: input.week,
      room: input.room,
      teacherId,
    };
    if ("course" in target) return db.repositories.courses.update(target.course.id, fields, { expectedRev: target.course.rev });
    const draft = Object.fromEntries(Object.entries({ ...fields, yearId: target.yearId, source: "manual" }).filter(([, v]) => v !== undefined));
    return db.repositories.courses.create(draft as Parameters<typeof db.repositories.courses.create>[0]);
  });
}

/** Supprime un cours (et ses exceptions ; les devoirs liés sont gardés, détachés du cours). */
export async function deleteCourse(db: ScheduleDb, course: Course): Promise<void> {
  await db.repositories.courses.remove(course.id);
}

/** Annule la suppression d'un cours (ses exceptions reviennent avec lui). */
export async function restoreCourse(db: ScheduleDb, id: Id): Promise<void> {
  await db.repositories.courses.restore(id);
}

/**
 * Cours annulé ou déplacé un jour précis. Une exception déjà présente ce
 * jour-là est remplacée (un cours n'a qu'une exception par date).
 */
export function setException(db: ScheduleDb, course: Course, date: LocalDate, change: { kind: "cancelled" } | ({ kind: "moved" } & MoveChange), existing?: CourseException): Promise<CourseException> {
  const fields = { newStart: undefined, newEnd: undefined, newRoom: undefined, ...change };
  if (existing !== undefined) return db.repositories.courseExceptions.update(existing.id, fields, { expectedRev: existing.rev });
  const draft = Object.fromEntries(Object.entries({ ...fields, courseId: course.id, date }).filter(([, v]) => v !== undefined));
  return db.repositories.courseExceptions.create(draft as Parameters<typeof db.repositories.courseExceptions.create>[0]);
}

/** Le cours a lieu normalement ce jour-là (l'exception est retirée). */
export async function clearException(db: ScheduleDb, exception: CourseException): Promise<void> {
  await db.repositories.courseExceptions.remove(exception.id);
}

/**
 * Semaine A/B : la semaine qui contient `date` est une semaine `letter`.
 * `undefined` : « je ne sais pas » (les cours A et B sont alors signalés, jamais devinés).
 */
export async function setWeekLetter(db: ScheduleDb, date: LocalDate, letter: WeekLetter | undefined): Promise<void> {
  const current = settingsInputOf(await db.repositories.settings.get());
  const reference = letter === undefined ? undefined : letter === "A" ? mondayOf(date) : addDays(mondayOf(date), -7);
  const next = { ...current };
  if (reference === undefined) delete next.weekAReference;
  else next.weekAReference = reference;
  await db.repositories.settings.save(next);
}

/** Enregistre les plages de l'élève pour son établissement (ou « custom »), confirmées par lui. */
export function saveSlots(db: ScheduleDb, schoolKey: string, slots: LessonSlot[], existing?: LessonSlotSet): Promise<LessonSlotSet> {
  if (existing !== undefined) return db.repositories.lessonSlotSets.update(existing.id, { slots, confirmedByUser: true }, { expectedRev: existing.rev });
  return db.repositories.lessonSlotSets.create({ schoolKey: schoolKey as LessonSlotSet["schoolKey"], slots, confirmedByUser: true });
}

/** Retire les plages enregistrées : celles du profil (s'il y en a) sont de nouveau proposées. */
export async function resetSlots(db: ScheduleDb, set: LessonSlotSet): Promise<void> {
  await db.repositories.lessonSlotSets.remove(set.id);
}

/** Vacances saisies par l'élève (jamais inventées par Agendo). */
export function addHoliday(db: ScheduleDb, holiday: Pick<Holiday, "label" | "start" | "end">): Promise<Holiday> {
  return db.repositories.holidays.create({ ...holiday, source: "manual" });
}

export async function removeHoliday(db: ScheduleDb, id: Id): Promise<void> {
  await db.repositories.holidays.remove(id);
}

export async function restoreHoliday(db: ScheduleDb, id: Id): Promise<void> {
  await db.repositories.holidays.restore(id);
}
