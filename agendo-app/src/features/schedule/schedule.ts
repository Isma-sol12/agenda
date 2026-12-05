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
import { addDays, diffDays, isoWeekday, mondayOf, weekLetterOf } from "../../domain/dates";
import type { LocalDate, LocalTime, WeekLetter, WeekPattern } from "../../domain/schemas/common";
import type { Teacher } from "../../domain/schemas/subject";
import { formatShortTime, formatTimeRange } from "../../domain/display-time";
import { formatDisplayDate } from "../../domain/display-date";
import { timeRangesOverlap, toMinutes } from "../../domain/times";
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

/** Abréviation du jour (« Lu ») ou nom complet (« lundi »). */
export function weekdayLabel(weekday: number, form: "short" | "long" = "short"): string {
  return t(`schedule.weekday.${form}.${weekday}` as TranslationKey);
}

const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."] as const;

/** « 2026-11-30 » → « 30 nov. ». */
export function shortDate(date: LocalDate): string {
  return `${Number(date.slice(8, 10))} ${MONTHS[Number(date.slice(5, 7)) - 1] as string}`;
}

/** Numéro de semaine ISO 8601 (la semaine 1 contient le premier jeudi de l'année). */
export function isoWeekNumber(date: LocalDate): number {
  const thursday = addDays(mondayOf(date), 3);
  const firstJanuary = `${thursday.slice(0, 4)}-01-01` as LocalDate;
  return Math.floor(diffDays(firstJanuary, thursday) / 7) + 1;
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
  weekNumber: number;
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
    weekNumber: isoWeekNumber(monday),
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

/* ---------- Vue jour : cours et pauses ---------- */

/** Écart minimal entre deux cours pour afficher une pause (5 minutes = simple changement de salle). */
export const MIN_BREAK_MINUTES = 10;

export type DayEntry = { kind: "course"; item: ScheduledCourse } | { kind: "break"; start: LocalTime; end: LocalTime; minutes: number };

/** Cours dans l'ordre, avec les pauses entre deux cours (d'au moins 10 minutes). */
export function dayEntries(courses: readonly ScheduledCourse[]): DayEntry[] {
  const entries: DayEntry[] = [];
  let lastEnd: LocalTime | undefined;
  for (const item of courses) {
    if (lastEnd !== undefined && toMinutes(item.start) - toMinutes(lastEnd) >= MIN_BREAK_MINUTES) {
      entries.push({ kind: "break", start: lastEnd, end: item.start, minutes: toMinutes(item.start) - toMinutes(lastEnd) });
    }
    entries.push({ kind: "course", item });
    if (lastEnd === undefined || item.end > lastEnd) lastEnd = item.end;
  }
  return entries;
}

/* ---------- Vue semaine : placement proportionnel à la durée ---------- */

export interface GridBounds {
  /** Minutes depuis minuit. */
  start: number;
  end: number;
}

/** Journée affichée par défaut sans aucun cours (aucun horaire supposé : simple cadre vide). */
const EMPTY_BOUNDS: GridBounds = { start: 8 * 60, end: 17 * 60 };

/**
 * Du début du premier cours à la fin du dernier, à l'heure pleine près. `minMinutes` : durée minimale
 * DESSINÉE d'un cours (voir `placeCourses`), pour qu'un cours très court en fin de journée ne sorte pas de la grille.
 */
export function gridBounds(days: readonly WeekDay[], minMinutes = 0): GridBounds {
  const courses = days.flatMap((d) => coursesOf(d.schedule));
  if (courses.length === 0) return EMPTY_BOUNDS;
  const start = Math.min(...courses.map((c) => toMinutes(c.start)));
  const end = Math.max(...courses.map((c) => drawnEnd(c, minMinutes)));
  return { start: Math.floor(start / 60) * 60, end: Math.ceil(end / 60) * 60 };
}

/** Fin d'un cours telle que dessinée : jamais moins de `minMinutes` après son début. */
function drawnEnd(course: Pick<ScheduledCourse, "start" | "end">, minMinutes: number): number {
  return Math.max(toMinutes(course.end), toMinutes(course.start) + minMinutes);
}

export interface Placed {
  item: ScheduledCourse;
  /** Position et hauteur en fraction de la journée affichée (0 à 1). */
  top: number;
  height: number;
  /** Colonne et nombre de colonnes quand des cours se chevauchent. */
  lane: number;
  lanes: number;
}

/**
 * Place les cours d'un jour ; deux cours qui se chevauchent sont mis côte à côte.
 * `minMinutes` : un cours plus court est DESSINÉ sur cette durée (son horaire réel reste affiché et lu),
 * afin que son nom et sa salle restent lisibles ; les cours qu'il recouvre alors passent à côté de lui.
 */
export function placeCourses(courses: readonly ScheduledCourse[], bounds: GridBounds, minMinutes = 0): Placed[] {
  const span = bounds.end - bounds.start;
  const placed: Placed[] = [];
  const ends = new Map<Placed, number>();
  let group: Placed[] = [];
  let groupEnd = -1;
  const close = () => {
    const lanes = Math.max(...group.map((p) => p.lane)) + 1;
    for (const p of group) p.lanes = lanes;
    group = [];
  };
  for (const item of courses) {
    const start = toMinutes(item.start);
    const end = drawnEnd(item, minMinutes);
    if (group.length > 0 && start >= groupEnd) close();
    // Première colonne libre à cette heure
    const busy = new Set(group.filter((p) => (ends.get(p) as number) > start).map((p) => p.lane));
    let lane = 0;
    while (busy.has(lane)) lane += 1;
    const entry: Placed = { item, top: (start - bounds.start) / span, height: (end - start) / span, lane, lanes: 1 };
    ends.set(entry, end);
    group.push(entry);
    placed.push(entry);
    groupEnd = Math.max(groupEnd, end);
  }
  if (group.length > 0) close();
  return placed;
}

/* ---------- Colonnes de la vue semaine (largeurs et défilement horizontal) ---------- */

/** Colonne des heures, écart entre colonnes (pixels) et largeur minimale d'une colonne de cours (par colonne de cours côte à côte). */
export const HOURS_COLUMN = 32;
export const COLUMN_GAP = 3;
export const LANE_MIN_WIDTH = 56;
/** Largeur minimale d'un jour sans cours simultanés (jamais écrasé par ses voisins) : 48 px jusqu'à cinq jours, `LANE_MIN_WIDTH` au-delà. */
export const DAY_MIN_WIDTH = 48;

export interface WeekColumns {
  /** `grid-template-columns` commun à l'en-tête et à la grille (ils défilent ensemble : même gabarit). */
  template: string;
  /** Largeur minimale de la grille ; au-delà de la largeur disponible, elle défile horizontalement. */
  minWidth: number;
}

/**
 * Gabarit des colonnes de jours d'après le nombre de cours côte à côte de chaque jour (`lanes`).
 * Les jours sans cours simultanés restent de largeur égale (jamais moins de `DAY_MIN_WIDTH`) ; une colonne où des
 * cours se chevauchent prend `LANE_MIN_WIDTH` par cours (nom et salle lisibles) ; une semaine de plus de cinq
 * jours donne aussi cette largeur à chaque jour. Si la somme dépasse la largeur disponible, la grille défile
 * horizontalement, en-tête compris.
 */
export function weekColumns(lanes: readonly number[]): WeekColumns {
  const single = lanes.length > 5 ? LANE_MIN_WIDTH : DAY_MIN_WIDTH;
  const mins = lanes.map((n) => (n > 1 ? n * LANE_MIN_WIDTH : single));
  const template = [`${HOURS_COLUMN}px`, ...lanes.map((n, i) => `minmax(${mins[i] as number}px, ${n}fr)`)].join(" ");
  return { template, minWidth: HOURS_COLUMN + mins.reduce((sum, m) => sum + m, 0) + COLUMN_GAP * lanes.length };
}

/** Heures repères de la grille : début de chaque cours de la semaine (« 8h15 »), sans doublon. */
export function gridMarks(days: readonly WeekDay[], bounds: GridBounds): Array<{ label: string; top: number }> {
  const starts = [...new Set(days.flatMap((d) => coursesOf(d.schedule).map((c) => c.start)))].sort();
  return starts.map((s) => ({ label: formatShortTime(s), top: (toMinutes(s) - bounds.start) / (bounds.end - bounds.start) }));
}

/** Position de la ligne « maintenant », ou undefined si l'heure est hors de la grille. */
export function nowPosition(time: LocalTime, bounds: GridBounds): number | undefined {
  const minutes = toMinutes(time);
  if (minutes < bounds.start || minutes > bounds.end) return undefined;
  return (minutes - bounds.start) / (bounds.end - bounds.start);
}

/* ---------- Textes ---------- */

/** « Semaine A », « Semaine B », « Toutes les semaines ». */
export function patternLabel(pattern: WeekPattern): string {
  return t(`schedule.pattern.${pattern}`);
}

/** « 30 nov. – 4 déc. » */
export function weekRangeLabel(week: WeekView): string {
  const last = week.days.at(-1) as WeekDay;
  return `${shortDate(week.monday)} – ${shortDate(last.date)}`;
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

/** Nom accessible d'un cours : matière, jour, horaire, salle, enseignant, états. */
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

/** Nom lu d'un bloc de la vue semaine : son texte visible (« Mathématiques D305 B? ») d'abord, puis le détail. */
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
