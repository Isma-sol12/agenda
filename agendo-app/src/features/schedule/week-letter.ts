/* =========================================================
   Semaines A/B : réglage par l'élève et reprise après des vacances
   (étape 3.3, compléments) — sans React, sans horloge

   - Agendo ne devine JAMAIS la lettre : l'élève la donne.
   - « À partir de cette semaine » (choix par défaut) enregistre une
     correction datée : les semaines d'avant ne changent jamais.
   - « Pour toute l'année » remplace la référence et retire les
     corrections (annulable).
   - « Je ne sais pas » efface tout (annulable) : les cours A et B sont
     alors tous affichés et signalés.
   - Reprise : après des vacances d'au moins une semaine entière, l'élève
     confirme ou corrige la lettre de la semaine de reprise. Le rappel
     apparaît dès la dernière semaine d'école avant les vacances.
   ========================================================= */
import type { Dataset } from "../../domain/dataset";
import { addDays, isDateInRange, isoWeekday, mondayOf, weekLetterOf, type WeekAlternation, type WeekLetterCorrection } from "../../domain/dates";
import type { Holiday } from "../../domain/schemas/academic";
import type { LocalDate, WeekLetter } from "../../domain/schemas/common";
import type { Settings } from "../../domain/schemas/settings";
import { compareText, live, yearContaining } from "../../services/queries/common";

/** Partie des réglages qui décrit l'alternance A/B. */
export type WeekLetterSettings = Pick<Settings, "weekAReference" | "weekLetterCorrections">;

export type WeekLetterScope = "fromThisWeek" | "wholeYear";

/** Alternance A/B des réglages (référence et corrections datées). */
export function alternationOf(settings: WeekLetterSettings | undefined): WeekAlternation {
  return { reference: settings?.weekAReference, corrections: settings?.weekLetterCorrections };
}

/** Une lettre est-elle connue pour au moins une semaine ? */
export function hasAlternation(settings: WeekLetterSettings | undefined): boolean {
  return settings?.weekAReference !== undefined || (settings?.weekLetterCorrections ?? []).length > 0;
}

/** Corrections triées par date (la liste stockée l'est toujours). */
export function sortedCorrections(corrections: readonly WeekLetterCorrection[] | undefined): WeekLetterCorrection[] {
  return [...(corrections ?? [])].sort((a, b) => compareText(a.from, b.from));
}

/**
 * Nouveaux réglages A/B quand l'élève dit que la semaine de `date` est `letter`.
 * - undefined (« je ne sais pas ») : tout est effacé ;
 * - rien de connu jusque-là : la référence est fixée (première fois) ;
 * - « pour toute l'année » : nouvelle référence, corrections retirées ;
 * - « à partir de cette semaine » : correction datée de ce lundi (remplace
 *   celle du même lundi), les semaines d'avant ne changent pas.
 */
export function nextWeekLetters(current: WeekLetterSettings | undefined, date: LocalDate, letter: WeekLetter | undefined, scope: WeekLetterScope): WeekLetterSettings {
  if (letter === undefined) return {};
  const monday = mondayOf(date);
  if (!hasAlternation(current) || scope === "wholeYear") return { weekAReference: letter === "A" ? monday : addDays(monday, -7) };
  const corrections = sortedCorrections([...(current?.weekLetterCorrections ?? []).filter((c) => c.from !== monday), { from: monday, letter }]);
  return { ...(current?.weekAReference === undefined ? {} : { weekAReference: current.weekAReference }), weekLetterCorrections: corrections };
}

/** Réglages A/B sans la correction du lundi `from`. */
export function withoutCorrection(current: WeekLetterSettings | undefined, from: LocalDate): WeekLetterSettings {
  const corrections = (current?.weekLetterCorrections ?? []).filter((c) => c.from !== from);
  return { ...(current?.weekAReference === undefined ? {} : { weekAReference: current.weekAReference }), ...(corrections.length === 0 ? {} : { weekLetterCorrections: corrections }) };
}

/* ---------- Reprise après des vacances ---------- */

export interface Resumption {
  holiday: Holiday;
  /** Lundi de la semaine de reprise. */
  monday: LocalDate;
  /** Lundi de la dernière semaine d'école avant les vacances (début du rappel). */
  noticeFrom: LocalDate;
  /** Lettre prévue par l'alternance actuelle. */
  letter: WeekLetter;
  /** L'élève a déjà confirmé ou corrigé cette semaine (correction datée de ce lundi). */
  confirmed: boolean;
}

/** Des vacances couvrent-elles au moins une semaine entière, du lundi au vendredi ? */
export function coversSchoolWeek(holiday: Pick<Holiday, "start" | "end">): boolean {
  const monday = isoWeekday(holiday.start) === 1 ? holiday.start : addDays(mondayOf(holiday.start), 7);
  return addDays(monday, 4) <= holiday.end;
}

/** Lundi de la dernière semaine d'école avant des vacances (en remontant les vacances accolées). */
function lastSchoolWeek(holiday: Holiday, holidays: readonly Holiday[]): LocalDate {
  let start = holiday.start;
  for (;;) {
    const monday = mondayOf(addDays(start, -1));
    const earlier = holidays.find((h) => h.start < start && h.end >= monday);
    if (earlier === undefined) return monday;
    start = earlier.start;
  }
}

/**
 * Semaines de reprise de l'année qui contient `date` : le lundi qui suit des
 * vacances d'au moins une semaine entière, s'il est dans l'année et n'est
 * pas lui-même en vacances. Seulement s'il y a des cours A ou B et une
 * lettre connue (sinon rien à confirmer).
 */
export function resumptions(data: Dataset, date: LocalDate): Resumption[] {
  const year = yearContaining(data, date);
  if (year === undefined) return [];
  const hasAB = live(data, "courses").some((c) => c.yearId === year.id && c.week !== "AB");
  if (!hasAB) return [];
  const holidays = live(data, "holidays");
  const alternation = alternationOf(data.settings);
  const found: Resumption[] = [];
  for (const holiday of holidays) {
    if (!coversSchoolWeek(holiday)) continue;
    const monday = addDays(mondayOf(holiday.end), 7);
    if (monday < year.start || monday > year.end || holidays.some((h) => isDateInRange(monday, h))) continue;
    const letter = weekLetterOf(monday, alternation);
    if (letter === null) continue;
    const confirmed = (data.settings?.weekLetterCorrections ?? []).some((c) => c.from === monday);
    found.push({ holiday, monday, noticeFrom: lastSchoolWeek(holiday, holidays), letter, confirmed });
  }
  return found.sort((a, b) => compareText(a.monday, b.monday));
}

/**
 * Rappel de reprise à montrer : non confirmé, et aujourd'hui entre la
 * dernière semaine d'école avant les vacances et la fin de la semaine de
 * reprise ; ou semaine affichée = semaine de reprise.
 */
export function resumptionNotice(data: Dataset, today: LocalDate, shown: LocalDate): Resumption | undefined {
  const shownMonday = mondayOf(shown);
  return [...resumptions(data, today), ...resumptions(data, shown)].find(
    (r) => !r.confirmed && ((today >= r.noticeFrom && today <= addDays(r.monday, 6)) || r.monday === shownMonday),
  );
}

/** Lettre opposée (bouton « Non, semaine … »). */
export function otherLetter(letter: WeekLetter): WeekLetter {
  return letter === "A" ? "B" : "A";
}

/** Semaine entièrement en vacances (du lundi au vendredi) : le badge dit « Vacances ». */
export function isHolidayWeek(data: Dataset, date: LocalDate): boolean {
  const monday = mondayOf(date);
  const holidays = live(data, "holidays");
  return [0, 1, 2, 3, 4].every((i) => holidays.some((h) => isDateInRange(addDays(monday, i), h)));
}
