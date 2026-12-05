/* =========================================================
   Formulaires de l'horaire (sans React) — étape 3.3

   - Cours : matière, jour, horaire (plages H1… ou heures libres),
     semaine A, B ou les deux, salle et enseignant (repris de la matière
     s'ils y sont renseignés).
   - Cours déplacé un jour précis : le même jour (nouvel horaire et/ou
     nouvelle salle) ou vers un autre jour de l'année scolaire.
   Contrôles de confort seulement : la validation qui fait foi est celle
   des dépôts (Zod + intégrité), avant chaque écriture.
   ========================================================= */
import type { Course, CourseException } from "../../domain/schemas/course";
import type { AcademicYear } from "../../domain/schemas/academic";
import type { Id, LocalDate, LocalTime, WeekPattern } from "../../domain/schemas/common";
import type { LessonSlot } from "../../domain/schemas/student";
import type { Subject, Teacher } from "../../domain/schemas/subject";
import { parseDisplayTime } from "../../domain/display-time";
import { formatDisplayDate } from "../../domain/display-date";
import { tryLocalDate } from "../../domain/dates";
import { timeRangesOverlap } from "../../domain/times";
import { RepositoryError } from "../../db/errors";
import { t } from "../../i18n";
import { slotsMatching, spanOf } from "./slots";

/** Longueurs maximales (schémas Course.room et Teacher.displayName). */
export const MAX_ROOM = 20;
export const MAX_TEACHER = 40;

export type TimeMode = "slots" | "free";

export interface CourseFormValues {
  subjectId: string;
  weekday: number | undefined;
  timeMode: TimeMode;
  firstSlot: string;
  lastSlot: string;
  start: string;
  end: string;
  week: WeekPattern;
  room: string;
  teacher: string;
}

export type CourseField = "subjectId" | "weekday" | "time" | "room" | "teacher";
export type CourseErrors = Partial<Record<CourseField, string>>;

/** Ce que l'interface envoie aux actions (l'enseignant est un nom, retrouvé ou créé à l'enregistrement). */
export interface CourseInput {
  subjectId: Id;
  weekday: number;
  start: LocalTime;
  end: LocalTime;
  slotNames?: string[];
  week: WeekPattern;
  room?: string;
  teacherName?: string;
}

const clean = (text: string) => text.trim().replace(/\s+/g, " ");

/** Nom d'un enseignant (undefined si aucun ou introuvable). */
export function teacherName(teachers: readonly Teacher[], id: Id | undefined): string | undefined {
  return id === undefined ? undefined : teachers.find((x) => x.id === id)?.displayName;
}

/** Valeurs de départ : un cours existant, ou un nouveau cours (jour choisi, plages si connues). */
export function initialCourseValues(options: { course?: Course; weekday?: number; slots: readonly LessonSlot[]; teachers: readonly Teacher[] }): CourseFormValues {
  const { course, slots } = options;
  if (course === undefined) {
    const first = slots[0]?.name ?? "";
    return { subjectId: "", weekday: options.weekday, timeMode: slots.length > 0 ? "slots" : "free", firstSlot: first, lastSlot: first, start: "", end: "", week: "AB", room: "", teacher: "" };
  }
  const names = slotsMatching(slots, course.start, course.end);
  return {
    subjectId: course.subjectId,
    weekday: course.weekday,
    timeMode: names === undefined ? "free" : "slots",
    firstSlot: names?.[0] ?? slots[0]?.name ?? "",
    lastSlot: names?.at(-1) ?? slots[0]?.name ?? "",
    start: course.start,
    end: course.end,
    week: course.week,
    room: course.room ?? "",
    teacher: teacherName(options.teachers, course.teacherId) ?? "",
  };
}

/** Salle et enseignant de la matière, proposés quand on la choisit (champs encore vides seulement). */
export function subjectDefaults(values: CourseFormValues, subject: Subject | undefined, teachers: readonly Teacher[]): CourseFormValues {
  if (subject === undefined) return values;
  return {
    ...values,
    room: values.room === "" ? (subject.room ?? "") : values.room,
    teacher: values.teacher === "" ? (teacherName(teachers, subject.teacherId) ?? "") : values.teacher,
  };
}

export type CourseCheck = { ok: true; input: CourseInput } | { ok: false; errors: CourseErrors };

export function checkCourse(values: CourseFormValues, slots: readonly LessonSlot[]): CourseCheck {
  const errors: CourseErrors = {};
  if (values.subjectId === "") errors.subjectId = t("course.error.subject");
  if (values.weekday === undefined) errors.weekday = t("course.error.weekday");
  let time: { start: LocalTime; end: LocalTime; slotNames?: string[] } | undefined;
  if (values.timeMode === "slots") {
    time = spanOf(slots, values.firstSlot, values.lastSlot);
    if (time === undefined) errors.time = t("course.error.slots");
  } else {
    const start = parseDisplayTime(values.start);
    const end = parseDisplayTime(values.end);
    if (start === undefined || end === undefined) errors.time = t("course.error.time");
    else if (start >= end) errors.time = t("course.error.order");
    else time = { start, end };
  }
  const room = clean(values.room);
  const teacher = clean(values.teacher);
  if ([...room].length > MAX_ROOM) errors.room = t("course.error.room", { max: MAX_ROOM });
  if ([...teacher].length > MAX_TEACHER) errors.teacher = t("course.error.teacher", { max: MAX_TEACHER });
  if (Object.keys(errors).length > 0 || time === undefined) return { ok: false, errors };
  return {
    ok: true,
    input: {
      subjectId: values.subjectId as Id,
      weekday: values.weekday as number,
      ...time,
      week: values.week,
      ...(room === "" ? {} : { room }),
      ...(teacher === "" ? {} : { teacherName: teacher }),
    },
  };
}

/** Semaines compatibles : deux cours A et B ne se rencontrent jamais. */
function weeksMeet(a: WeekPattern, b: WeekPattern): boolean {
  return a === "AB" || b === "AB" || a === b;
}

/** Autres cours au même moment (même jour, semaines compatibles, même année) : simple avertissement. */
export function overlappingCourses(courses: readonly Course[], input: CourseInput, yearId: Id, ignoreId?: Id): Course[] {
  return courses.filter(
    (c) => c.id !== ignoreId && c.deletedAt === undefined && c.yearId === yearId && c.weekday === input.weekday && weeksMeet(c.week, input.week) && timeRangesOverlap(c, input),
  );
}

/* ---------- Cours déplacé un jour précis ---------- */

/** Le même jour (autre horaire ou salle) ou un autre jour (n'importe lequel, samedi et dimanche compris). */
export type MoveDay = "same" | "other";

export interface MoveValues {
  day: MoveDay;
  /** Nouvelle date (« AAAA-MM-JJ » ou texte en cours de saisie), pour « un autre jour ». */
  date: string;
  start: string;
  end: string;
  room: string;
}

export const EMPTY_MOVE: MoveValues = { day: "same", date: "", start: "", end: "", room: "" };

export type MoveChange = Pick<CourseException, "newDate" | "newStart" | "newEnd" | "newRoom">;
export type MoveCheck = { ok: true; change: MoveChange } | { ok: false; error: string };

/** Contexte de la séance déplacée : sa date et l'année scolaire du cours. */
export interface MoveContext {
  origin: LocalDate;
  year: Pick<AcademicYear, "start" | "end">;
}

/**
 * Le même jour : nouvel horaire (début ET fin) et/ou nouvelle salle, au moins un changement.
 * Un autre jour : une date valide, différente, dans l'année scolaire du cours ; horaire et salle facultatifs.
 */
export function checkMove(values: MoveValues, course: Pick<Course, "start" | "end" | "room">, context: MoveContext): MoveCheck {
  const room = clean(values.room);
  const startText = values.start.trim();
  const endText = values.end.trim();
  const change: MoveChange = {};
  if (values.day === "other") {
    const date = tryLocalDate(values.date);
    if (date === undefined) return { ok: false, error: t("course.error.moveDate") };
    if (date === context.origin) return { ok: false, error: t("course.error.sameDate") };
    if (date < context.year.start || date > context.year.end) {
      return { ok: false, error: t("course.error.outsideYear", { start: formatDisplayDate(context.year.start), end: formatDisplayDate(context.year.end) }) };
    }
    change.newDate = date;
  }
  if ([...room].length > MAX_ROOM) return { ok: false, error: t("course.error.room", { max: MAX_ROOM }) };
  if (startText !== "" || endText !== "") {
    const start = parseDisplayTime(startText);
    const end = parseDisplayTime(endText);
    if (start === undefined || end === undefined) return { ok: false, error: t("course.error.time") };
    if (start >= end) return { ok: false, error: t("course.error.order") };
    if (start !== course.start || end !== course.end) Object.assign(change, { newStart: start, newEnd: end });
  }
  if (room !== "" && room !== course.room) change.newRoom = room;
  if (Object.keys(change).length === 0) return { ok: false, error: t("course.error.noChange") };
  return { ok: true, change };
}

/** Message clair pour une écriture refusée ; dans tous les cas, rien n'a été enregistré. */
export function scheduleErrorMessage(error: unknown): string {
  if (error instanceof RepositoryError) {
    if (error.code === "storageFull") return t("schedule.error.storageFull");
    if (error.code === "conflict") return t("schedule.error.conflict");
    if (error.code === "notFound" || error.code === "deleted") return t("schedule.error.gone");
    if (error.code === "validation" || error.code === "integrity") return t("schedule.error.invalid");
  }
  return t("schedule.error.storage");
}
