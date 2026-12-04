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
import { isoWeekday } from "../../domain/dates";
import { compareText } from "../../utils/compare";
import { RepositoryError } from "../../db/errors";
import { SYNC_KEYS } from "../../db/repositories/base";
import { settingsInputOf } from "../setup/save";
import type { CourseInput, MoveChange } from "./course-form";
import { nextWeekLetters, withoutCorrection, type WeekLetterScope, type WeekLetterSettings } from "./week-letter";

type ScheduleDb = Pick<ReadyDatabase, "repositories" | "transaction">;

const sameName = (a: string, b: string) => a.localeCompare(b, "fr", { sensitivity: "base" }) === 0;

/** Enseignant de ce nom (non archivé), créé s'il n'existe pas ; `created` : il vient d'être créé. À appeler DANS une transaction. */
async function findOrCreateTeacher(db: Pick<ReadyDatabase, "repositories">, name: string | undefined): Promise<{ id: Id | undefined; created: boolean }> {
  if (name === undefined) return { id: undefined, created: false };
  const teachers = await db.repositories.teachers.listUnarchived();
  const found = teachers.find((x) => sameName(x.displayName, name));
  if (found !== undefined) return { id: found.id, created: false };
  return { id: (await db.repositories.teachers.create({ displayName: name })).id, created: true };
}

/** Enseignant de ce nom (non archivé), créé s'il n'existe pas. À appeler DANS une transaction. */
export async function resolveTeacher(db: Pick<ReadyDatabase, "repositories">, name: string | undefined): Promise<Id | undefined> {
  return (await findOrCreateTeacher(db, name)).id;
}

function courseFields(input: CourseInput, teacherId: Id | undefined) {
  return {
    subjectId: input.subjectId,
    weekday: input.weekday,
    start: input.start,
    end: input.end,
    slotNames: input.slotNames,
    week: input.week,
    room: input.room,
    teacherId,
  };
}

/**
 * Ajoute un cours (yearId : année affichée) ou modifie un cours existant.
 * Changement de MATIÈRE d'un cours (décision D13) : dans la même
 * transaction, les devoirs liés perdent leur lien (un devoir et son cours
 * doivent être de la même matière) ; ils gardent leur matière et ne sont
 * jamais supprimés. Le formulaire prévient l'élève avant.
 */
export function saveCourse(db: ScheduleDb, input: CourseInput, target: { yearId: Id } | { course: Course }): Promise<Course> {
  return db.transaction(async () => {
    const fields = courseFields(input, await resolveTeacher(db, input.teacherName));
    if ("course" in target) {
      const { course } = target;
      await unlinkOnSubjectChange(db, course, input);
      return db.repositories.courses.update(course.id, fields, { expectedRev: course.rev });
    }
    const draft = Object.fromEntries(Object.entries({ ...fields, yearId: target.yearId, source: "manual" }).filter(([, v]) => v !== undefined));
    return db.repositories.courses.create(draft as Parameters<typeof db.repositories.courses.create>[0]);
  });
}

/** D13 : si la matière du cours change, ses devoirs liés perdent leur lien (à appeler DANS la transaction). */
async function unlinkOnSubjectChange(db: ScheduleDb, course: Course, input: CourseInput): Promise<void> {
  if (input.subjectId === course.subjectId) return;
  for (const h of await db.repositories.homework.list()) {
    if (h.courseId === course.id) await db.repositories.homework.update(h.id, { courseId: undefined }, { expectedRev: h.rev });
  }
}

/* ---------- Changement du jour habituel d'un cours ---------- */

/** Exceptions d'un cours qui ne tombent plus le jour habituel `weekday` (à présenter à l'élève avant tout changement). */
export function exceptionsOffDay(exceptions: readonly CourseException[], course: Pick<Course, "id">, weekday: number): CourseException[] {
  return exceptions
    .filter((e) => e.courseId === course.id && e.deletedAt === undefined && isoWeekday(e.date) !== weekday)
    .sort((a, b) => compareText(a.date, b.date));
}

/** Ce qu'il faut pour annuler un changement de jour : l'état exact d'avant. */
export interface DayChange {
  course: Course;
  previous: Course;
  removed: CourseException[];
  createdTeacherId?: Id;
}

/**
 * Change le jour habituel d'un cours APRÈS confirmation explicite de
 * l'élève : en UNE transaction, les exceptions présentées (`confirmed`)
 * sont mises à la corbeille, puis le cours est modifié. Si d'autres
 * exceptions sont apparues entre-temps, rien n'est fait (conflit).
 */
export function saveCourseChangingDay(db: ScheduleDb, input: CourseInput, course: Course, confirmed: readonly CourseException[]): Promise<DayChange> {
  return db.transaction(async () => {
    const now = exceptionsOffDay(await db.repositories.courseExceptions.listByCourse(course.id), course, input.weekday);
    const expected = new Set(confirmed.map((e) => `${e.id}:${e.rev}`));
    if (now.length !== expected.size || now.some((e) => !expected.has(`${e.id}:${e.rev}`))) {
      throw new RepositoryError("conflict", "Exceptions modifiées entre-temps");
    }
    for (const e of now) await db.repositories.courseExceptions.remove(e.id);
    // Jour ET matière changés ensemble : liens des devoirs retirés aussi (D13)
    await unlinkOnSubjectChange(db, course, input);
    const teacher = await findOrCreateTeacher(db, input.teacherName);
    const saved = await db.repositories.courses.update(course.id, courseFields(input, teacher.id), { expectedRev: course.rev });
    return { course: saved, previous: course, removed: now, ...(teacher.created && teacher.id !== undefined ? { createdTeacherId: teacher.id } : {}) };
  });
}

/**
 * « Annuler » un changement de jour, en UNE transaction : le cours reprend
 * exactement ses champs d'avant, puis ses exceptions reviennent ; un
 * enseignant créé à cette occasion repart à la corbeille.
 */
export function undoDayChange(db: ScheduleDb, change: DayChange): Promise<void> {
  return db.transaction(async () => {
    const keys = new Set([...Object.keys(change.course), ...Object.keys(change.previous)].filter((k) => !(SYNC_KEYS as readonly string[]).includes(k)));
    const patch = Object.fromEntries([...keys].map((k) => [k, (change.previous as unknown as Record<string, unknown>)[k]]));
    await db.repositories.courses.update(change.course.id, patch as Parameters<typeof db.repositories.courses.update>[1], { expectedRev: change.course.rev });
    for (const e of change.removed) await db.repositories.courseExceptions.restore(e.id);
    if (change.createdTeacherId !== undefined) await db.repositories.teachers.remove(change.createdTeacherId);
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
 * Cours annulé ou déplacé un jour précis (`date` : jour de la séance
 * habituelle ; `newDate` : autre jour, pour cette séance seulement). Une
 * exception déjà présente ce jour-là est remplacée (un cours n'a qu'une
 * exception par date). Le cours habituel n'est jamais modifié.
 */
export function setException(db: ScheduleDb, course: Course, date: LocalDate, change: { kind: "cancelled" } | ({ kind: "moved" } & MoveChange), existing?: CourseException): Promise<CourseException> {
  // Remplace TOUT le changement précédent (un ancien nouveau jour ne reste jamais par erreur)
  const fields = { newDate: undefined, newStart: undefined, newEnd: undefined, newRoom: undefined, ...change };
  if (existing !== undefined) return db.repositories.courseExceptions.update(existing.id, fields, { expectedRev: existing.rev });
  const draft = Object.fromEntries(Object.entries({ ...fields, courseId: course.id, date }).filter(([, v]) => v !== undefined));
  return db.repositories.courseExceptions.create(draft as Parameters<typeof db.repositories.courseExceptions.create>[0]);
}

/** Le cours a lieu normalement ce jour-là (l'exception est retirée). */
export async function clearException(db: ScheduleDb, exception: CourseException): Promise<void> {
  await db.repositories.courseExceptions.remove(exception.id);
}

/** Écrit les réglages A/B donnés (les autres réglages sont gardés). */
async function writeWeekLetters(db: ScheduleDb, change: (current: WeekLetterSettings | undefined) => WeekLetterSettings): Promise<WeekLetterSettings> {
  const settings = await db.repositories.settings.get();
  const previous: WeekLetterSettings = { ...(settings?.weekAReference === undefined ? {} : { weekAReference: settings.weekAReference }), ...(settings?.weekLetterCorrections === undefined ? {} : { weekLetterCorrections: settings.weekLetterCorrections }) };
  const next = { ...settingsInputOf(settings) };
  delete next.weekAReference;
  delete next.weekLetterCorrections;
  await db.repositories.settings.save({ ...next, ...change(settings) });
  return previous;
}

/**
 * Semaine A/B : la semaine qui contient `date` est une semaine `letter`
 * (`undefined` : « je ne sais pas », tout est effacé ; les cours A et B
 * sont alors signalés, jamais devinés). Renvoie les réglages A/B
 * d'avant, pour « Annuler ».
 */
export function setWeekLetter(db: ScheduleDb, date: LocalDate, letter: WeekLetter | undefined, scope: WeekLetterScope = "fromThisWeek"): Promise<WeekLetterSettings> {
  return writeWeekLetters(db, (current) => nextWeekLetters(current, date, letter, scope));
}

/** Retire la correction du lundi `from` ; renvoie les réglages A/B d'avant. */
export function removeWeekCorrection(db: ScheduleDb, from: LocalDate): Promise<WeekLetterSettings> {
  return writeWeekLetters(db, (current) => withoutCorrection(current, from));
}

/** « Annuler » : remet exactement les réglages A/B d'avant. */
export async function restoreWeekLetters(db: ScheduleDb, previous: WeekLetterSettings): Promise<void> {
  await writeWeekLetters(db, () => previous);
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
