/* =========================================================
   Dates locales (« AAAA-MM-JJ »), semaines A/B et périodes de dates

   Une date scolaire n'a pas de fuseau horaire : un devoir est « pour
   le 4 décembre », où que soit l'appareil. Tous les calculs se font
   donc en nombre de jours, via Date.UTC, jamais avec l'heure locale.
   ========================================================= */
import {
  LocalDateSchema,
  TimestampSchema,
  type LocalDate,
  type Timestamp,
  type WeekLetter,
  type WeekPattern,
} from "./schemas/common";

const MS_PER_DAY = 86_400_000;

/** Jour de la semaine ISO : 1 = lundi … 7 = dimanche. */
export type IsoWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

/* ---------- Création et conversion ---------- */

/** Valide une chaîne et la transforme en LocalDate (lève une erreur sinon). */
export function parseLocalDate(value: string): LocalDate {
  return LocalDateSchema.parse(value);
}

/** Version sans erreur : `undefined` si la chaîne n'est pas une date valide. */
export function tryLocalDate(value: string): LocalDate | undefined {
  const result = LocalDateSchema.safeParse(value);
  return result.success ? result.data : undefined;
}

/** Numéro de jour (jours depuis le 1970-01-01). Sert à tous les calculs. */
export function toDayNumber(date: LocalDate): number {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  return Date.UTC(year, month - 1, day) / MS_PER_DAY;
}

/** Inverse de toDayNumber. Lève une erreur si le résultat sort des bornes admises. */
export function fromDayNumber(dayNumber: number): LocalDate {
  if (!Number.isInteger(dayNumber)) throw new RangeError("numéro de jour entier attendu");
  const iso = new Date(dayNumber * MS_PER_DAY).toISOString().slice(0, 10);
  return parseLocalDate(iso);
}

/**
 * Date du calendrier affichée par l'appareil pour un instant donné.
 * C'est la seule fonction qui utilise le fuseau horaire local.
 */
export function localDateOf(instant: Date): LocalDate {
  const y = String(instant.getFullYear()).padStart(4, "0");
  const m = String(instant.getMonth() + 1).padStart(2, "0");
  const d = String(instant.getDate()).padStart(2, "0");
  return parseLocalDate(`${y}-${m}-${d}`);
}

/** Horodatage UTC d'un instant (forme exacte de toISOString). */
export function timestampOf(instant: Date): Timestamp {
  return TimestampSchema.parse(instant.toISOString());
}

/* ---------- Calculs ---------- */

/** Ajoute (ou retire, si négatif) un nombre entier de jours. */
export function addDays(date: LocalDate, days: number): LocalDate {
  if (!Number.isInteger(days)) throw new RangeError("nombre de jours entier attendu");
  return fromDayNumber(toDayNumber(date) + days);
}

/** Nombre de jours de `from` à `to` (positif si `to` est après). */
export function diffDays(from: LocalDate, to: LocalDate): number {
  return toDayNumber(to) - toDayNumber(from);
}

/** Comparaison pour Array.prototype.sort : négatif, 0 ou positif. */
export function compareLocalDates(a: LocalDate, b: LocalDate): number {
  // Le format AAAA-MM-JJ se trie correctement comme du texte
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Jour de la semaine ISO (1 = lundi, 7 = dimanche). */
export function isoWeekday(date: LocalDate): IsoWeekday {
  // Le 1970-01-01 était un jeudi (4)
  return ((((toDayNumber(date) + 3) % 7) + 7) % 7 + 1) as IsoWeekday;
}

/** Lundi de la semaine qui contient cette date. */
export function mondayOf(date: LocalDate): LocalDate {
  return addDays(date, 1 - isoWeekday(date));
}

/* ---------- Semaines A/B ---------- */

/**
 * Lettre de la semaine qui contient `date`, sachant que la semaine
 * contenant `weekAReference` est une semaine A.
 *
 * L'alternance suit le calendrier, semaine après semaine, y compris
 * pendant les vacances. Le jour de référence peut être n'importe quel
 * jour de sa semaine. Retourne `null` si aucune référence n'est connue.
 */
export function weekLetterOf(date: LocalDate, weekAReference: LocalDate | undefined): WeekLetter | null {
  if (weekAReference === undefined) return null;
  const weeks = diffDays(mondayOf(weekAReference), mondayOf(date)) / 7;
  return weeks % 2 === 0 ? "A" : "B";
}

/** Résultat de la question « ce cours a-t-il lieu cette semaine ? ». */
export type WeekMatch = "yes" | "no" | "unknown";

/**
 * Indique si un cours au rythme `pattern` a lieu la semaine de `date`.
 * « unknown » : le cours est A ou B mais la référence des semaines n'est pas réglée.
 * L'interface doit alors le signaler au lieu de deviner.
 */
export function weekPatternMatches(
  pattern: WeekPattern,
  date: LocalDate,
  weekAReference: LocalDate | undefined,
): WeekMatch {
  if (pattern === "AB") return "yes";
  const letter = weekLetterOf(date, weekAReference);
  if (letter === null) return "unknown";
  return letter === pattern ? "yes" : "no";
}

/* ---------- Périodes de dates (bornes incluses) ---------- */

/** Intervalle de dates, début et fin inclus (ex. des vacances). */
export interface DateRange {
  start: LocalDate;
  end: LocalDate;
}

/** Vrai si l'intervalle est cohérent (début ≤ fin). */
export function isValidDateRange(range: DateRange): boolean {
  return range.start <= range.end;
}

/** Vrai si `date` est dans l'intervalle (bornes incluses). */
export function isDateInRange(date: LocalDate, range: DateRange): boolean {
  return range.start <= date && date <= range.end;
}

/** Vrai si deux intervalles ont au moins un jour en commun (bornes incluses). */
export function dateRangesOverlap(a: DateRange, b: DateRange): boolean {
  return a.start <= b.end && b.start <= a.end;
}

