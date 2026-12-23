/* =========================================================
   Logique de l'onglet Horaire (sans React, sans horloge)

   - Semaine affichée : du lundi au vendredi ; samedi et dimanche
     seulement s'ils ont des cours cette semaine-là (aucune semaine de
     5 jours n'est imposée aux données).
   - Chaque jour vient de daySchedule() (lot 2) : vacances saisies par
     l'élève, semaines A/B, cours annulés ou déplacés ce jour-là.
   - L'heure courante est TOUJOURS passée en paramètre (date et heure
     de l'appareil, déjà lues par l'horloge de l'interface) : le
     changement de jour et d'heure (été/hiver) ne dépend que de l'heure
     affichée par le téléphone.
   ========================================================= */
import type { Dataset } from "../../domain/dataset";
import { addDays, isoWeekday, mondayOf, weekLetterOf } from "../../domain/dates";
import type { LocalDate, LocalTime, WeekLetter, WeekPattern } from "../../domain/schemas/common";
import type { Teacher } from "../../domain/schemas/subject";
import { formatTimeRange } from "../../domain/display-time";
import { formatDisplayDate } from "../../domain/display-date";
import { timeRangesOverlap } from "../../domain/times";
import { daySchedule, isAbsent, type DaySchedule, type ScheduledCourse } from "../../services/queries/schedule";
import type { Course, CourseException } from "../../domain/schemas/course";
import { t, type TranslationKey } from "../../i18n";

/** Instant courant, tel que l'affiche le téléphone. */
export interface Moment {
  date: LocalDate;
  time: LocalTime;
}

/** Jours ISO : 1 = lundi … 7 = dimanche. */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;
export type Weekday = (typeof WEEKDAYS)[number];
/** Jours toujours montrés dans la semaine. */
const SCHOOL_DAYS = 5;

/** Abréviation du jour (« Lu », ou « lun. ») ou nom complet (« lundi »). */
export function weekdayLabel(weekday: number, form: "short" | "medium" | "long" = "short"): string {
  return t(`schedule.weekday.${form}.${weekday}` as TranslationKey);
}

/** « 2026-11-30 » → « 30 nov. ». */
export function shortDate(date: LocalDate): string {
  return `${Number(date.slice(8, 10))} ${t(`schedule.month.short.${Number(date.slice(5, 7))}` as TranslationKey)}`;
}

export interface WeekDay {
  date: LocalDate;
  weekday: Weekday;
  schedule: DaySchedule;
}

export interface WeekView {
  monday: LocalDate;
  /** Lundi à vendredi, puis samedi et dimanche s'ils ont des cours. */
  days: WeekDay[];
  weekLetter: WeekLetter | null;
  /** Au moins un cours A ou B affiché alors que la semaine A/B n'est pas connue. */
  uncertain: boolean;
}

/** Cours affichés un jour (pendant des vacances : seulement ceux qui y ont été déplacés). */
export function coursesOf(day: DaySchedule): ScheduledCourse[] {
  return day.kind === "outsideYear" ? [] : day.courses;
}

/** Clé d'affichage : un cours peut apparaître deux fois le même jour (habituel et déplacé ici). */
export function itemKey(item: ScheduledCourse): string {
  return item.status === "movedHere" ? `${item.course.id}:${(item.exception as CourseException).id}` : item.course.id;
}

/** Date de la séance concernée : celle d'origine pour un cours déplacé ici, sinon le jour affiché. */
export function sessionDateOf(item: ScheduledCourse, shown: LocalDate): LocalDate {
  return item.status === "movedHere" ? (item.exception as CourseException).date : shown;
}

/** Semaine qui contient la date. */
export function weekView(data: Dataset, date: LocalDate): WeekView {
  const monday = mondayOf(date);
  const all = WEEKDAYS.map((weekday) => {
    const day = addDays(monday, weekday - 1);
    return { date: day, weekday, schedule: daySchedule(data, day) };
  });
  const days = all.filter((d) => d.weekday <= SCHOOL_DAYS || coursesOf(d.schedule).length > 0);
  return {
    monday,
    days,
    weekLetter: weekLetterOf(monday, { reference: data.settings?.weekAReference, corrections: data.settings?.weekLetterCorrections }),
    uncertain: days.some((d) => coursesOf(d.schedule).some((c) => c.weekUncertain)),
  };
}

/** Jour à montrer quand on ouvre la semaine d'une date : ce jour s'il est affiché, sinon lundi. */
export function dayInWeek(week: WeekView, date: LocalDate): LocalDate {
  return week.days.some((d) => d.date === date) ? date : week.monday;
}

/* ---------- Moment d'un cours ---------- */

export type Timing = "past" | "current" | "upcoming";

/** Cours fini, en cours ou à venir, par rapport à l'instant affiché par le téléphone. */
export function timingOf(date: LocalDate, course: { start: LocalTime; end: LocalTime }, now: Moment): Timing {
  if (date !== now.date) return date < now.date ? "past" : "upcoming";
  if (now.time >= course.end) return "past";
  return now.time >= course.start ? "current" : "upcoming";
}

/** Écart minimal entre deux plages horaires pour parler de pause (5 minutes = simple changement de salle). */
export const MIN_BREAK_MINUTES = 10;

/* ---------- Vue jour ---------- */

export interface DaySplit {
  /** Cours en cours, sinon le prochain qui a vraiment lieu : la grande carte. */
  first: ScheduledCourse | undefined;
  next: ScheduledCourse[];
  done: ScheduledCourse[];
}

/** Répartit les cours d'un jour : celui qui compte maintenant, les suivants, ceux qui sont finis. */
export function splitDay(courses: readonly ScheduledCourse[], date: LocalDate, now: Moment): DaySplit {
  const isPast = (item: ScheduledCourse) => timingOf(date, item, now) === "past";
  const todo = courses.filter((item) => !isPast(item));
  const first = todo.find((item) => !isAbsent(item));
  return { first, next: todo.filter((item) => item !== first), done: courses.filter(isPast) };
}

/* ---------- Vue semaine : cases égales, matin en haut, après-midi en bas ---------- */

/** Un cours qui commence à partir de cette heure est dans la partie « après-midi » de la grille. */
const AFTERNOON = "13:00";

/** Cases d'un jour, dans l'ordre ; les cours qui commencent à la même heure partagent une case. */
export function dayCells(courses: readonly ScheduledCourse[]): { morning: ScheduledCourse[][]; afternoon: ScheduledCourse[][] } {
  const cells: ScheduledCourse[][] = [];
  for (const item of courses) {
    const last = cells.at(-1);
    if (last?.[0]?.start === item.start) last.push(item);
    else cells.push([item]);
  }
  const isMorning = (cell: ScheduledCourse[]) => (cell[0] as ScheduledCourse).start < AFTERNOON;
  return { morning: cells.filter(isMorning), afternoon: cells.filter((cell) => !isMorning(cell)) };
}

/* ---------- Textes ---------- */

/** « Semaine A », « Semaine B », « Toutes les semaines ». */
export function patternLabel(pattern: WeekPattern): string {
  return t(`schedule.pattern.${pattern}`);
}

/** « 1er », « 2 »… */
function dayOfMonth(date: LocalDate): string {
  const day = Number(date.slice(8, 10));
  return day === 1 ? t("schedule.dayOfMonth.first") : String(day);
}

/** « 30 nov. au 4 déc. », « 7 au 11 déc. » (mois écrit une seule fois quand il ne change pas). */
export function weekRangeLabel(week: WeekView): string {
  const month = (date: LocalDate) => t(`schedule.month.short.${Number(date.slice(5, 7))}` as TranslationKey);
  const last = (week.days.at(-1) as WeekDay).date;
  const from = month(week.monday) === month(last) ? dayOfMonth(week.monday) : `${dayOfMonth(week.monday)} ${month(week.monday)}`;
  return t("schedule.weekRange", { from, to: `${dayOfMonth(last)} ${month(last)}` });
}

/** « Mardi 1er décembre » */
export function longDate(date: LocalDate): string {
  return `${capitalized(weekdayLabel(weekdayOf(date), "long"))} ${dayOfMonth(date)} ${t(`schedule.month.long.${Number(date.slice(5, 7))}` as TranslationKey)}`;
}

/** « mardi » → « Mardi » */
export function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Jour ISO d'une date (raccourci typé pour l'interface). */
export function weekdayOf(date: LocalDate): Weekday {
  return isoWeekday(date) as Weekday;
}

/* ---------- Salle et enseignant ---------- */

/** Salle du jour : celle du déplacement, sinon celle du cours, sinon celle de la matière. */
export function roomOf(item: ScheduledCourse): string | undefined {
  return item.room ?? item.subject.room;
}

/** Enseignant du cours, sinon celui de la matière (archivé compris : l'historique reste lisible). */
export function teacherOf(item: Pick<ScheduledCourse, "course" | "subject">, teachers: readonly Teacher[]): string | undefined {
  const id = item.course.teacherId ?? item.subject.teacherId;
  return teachers.find((x) => x.id === id)?.displayName;
}

/** « 8h15–9h50 · CE02 · Mme Keller » (salle et enseignant seulement s'ils sont connus). */
export function courseLine(item: ScheduledCourse, teachers: readonly Teacher[]): string {
  return [formatTimeRange(item.start, item.end), roomOf(item), teacherOf(item, teachers)].filter((x) => x !== undefined).join(" · ");
}

/* ---------- États affichés d'un cours ---------- */

/** Étiquettes d'un cours ce jour-là : annulé, déplacé (ici, ou vers un autre jour), en cours, semaine incertaine. */
export function courseBadges(item: ScheduledCourse, timing: Timing): string[] {
  const badges: string[] = [];
  const exception = item.exception as CourseException;
  if (item.status === "cancelled") badges.push(t("schedule.status.cancelled"));
  if (item.status === "moved") badges.push(t("schedule.status.moved"));
  if (item.status === "movedAway") badges.push(t("schedule.status.movedAway", { date: dayLabelOf(exception.newDate as LocalDate) }));
  if (item.status === "movedHere") badges.push(t("schedule.status.movedHere", { date: dayLabelOf(exception.date) }));
  if (timing === "current" && !isAbsent(item)) badges.push(t("schedule.status.current"));
  if (item.weekUncertain) badges.push(t("schedule.status.uncertain", { letter: item.course.week }));
  return badges;
}

/** Espace entre deux textes visibles d'un même bouton (lus à la suite). */
export const SPACE = " ";

/** « B? » : lettre d'un cours A ou B quand la semaine affichée est inconnue. */
export const uncertainFlag = (week: string) => `${week}?`;

/**
 * Nom lu d'une carte de la vue jour. Il COMMENCE par le texte visible de la carte
 * (« Mathématiques », horaire, salle, enseignant, étiquettes), dans le même ordre
 * (WCAG 2.5.3, commande vocale) ; le jour vient à la fin.
 */
export function courseLabel(name: string, date: LocalDate, item: ScheduledCourse, teachers: readonly Teacher[], timing: Timing): string {
  return [name, courseLine(item, teachers), ...courseBadges(item, timing), dayLabelOf(date)].join(", ");
}

/** Nom lu d'un bloc de la vue semaine : son texte visible (« Maths D305 B? ») d'abord, puis le détail. */
export function blockLabel(name: string, date: LocalDate, item: ScheduledCourse, teachers: readonly Teacher[], timing: Timing): string {
  const visible = [name, roomOf(item), item.weekUncertain ? uncertainFlag(item.course.week) : undefined].filter((x) => x !== undefined).join(" ");
  return [visible, formatTimeRange(item.start, item.end), teacherOf(item, teachers), ...courseBadges(item, timing), dayLabelOf(date)].filter((x) => x !== undefined).join(", ");
}

/** « jeudi 3 sept. » */
export function dayLabelOf(date: LocalDate): string {
  return `${weekdayLabel(weekdayOf(date), "long")} ${shortDate(date)}`;
}

/* ---------- Avertissements d'un déplacement (jamais bloquants) ---------- */

export interface MoveWarnings {
  /** Vacances qui couvrent la nouvelle date (l'élève doit confirmer). */
  holidays: string[];
  /** Autres cours au même moment ce jour-là (simple avertissement). */
  conflicts: ScheduledCourse[];
}

/**
 * Avertissements pour la séance du `origin` déplacée vers `target`
 * (même jour ou autre jour), au nouvel horaire. La séance elle-même
 * n'est jamais comptée comme un conflit.
 */
export function moveWarnings(data: Dataset, course: Course, origin: LocalDate, target: { date: LocalDate; start: LocalTime; end: LocalTime }): MoveWarnings {
  const day = daySchedule(data, target.date);
  const conflicts = coursesOf(day).filter(
    (c) => !isAbsent(c) && !(c.course.id === course.id && sessionDateOf(c, target.date) === origin) && timeRangesOverlap(c, target),
  );
  return { holidays: day.kind === "holiday" ? day.holidays.map((h) => h.label) : [], conflicts };
}

/* ---------- Exceptions présentées avant un changement de jour ---------- */

/** « Annulé le 01.12.2026 », « Déplacé le 08.12.2026 : au jeudi 10 déc. · 13h30–14h15 · B104 ». */
export function exceptionSummary(exception: CourseException): string {
  const date = formatDisplayDate(exception.date);
  if (exception.kind === "cancelled") return t("course.dayChange.cancelled", { date });
  const details = [
    exception.newDate === undefined ? undefined : t("course.dayChange.movedTo", { date: dayLabelOf(exception.newDate) }),
    // Début et fin vont toujours ensemble (schéma)
    exception.newStart === undefined ? undefined : formatTimeRange(exception.newStart, exception.newEnd as LocalTime),
    exception.newRoom,
  ].filter((x) => x !== undefined);
  return t("course.dayChange.moved", { date, details: details.join(" · ") });
}
