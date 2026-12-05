/* =========================================================
   Dates affichées et saisies au format suisse « JJ.MM.AAAA »

   Seul l'AFFICHAGE change : la base enregistre toujours « AAAA-MM-JJ »
   (LocalDate). La saisie se lit TOUJOURS jour d'abord, puis mois, puis
   année (jamais à l'américaine) ; une date impossible (31.02, 13e mois)
   est refusée, jamais corrigée en silence.
   ========================================================= */
import type { LocalDate } from "./schemas/common";
import { localDateOf, tryLocalDate } from "./dates";

/** Format montré à l'élève (aide de saisie). */
export const DISPLAY_DATE_PATTERN = "JJ.MM.AAAA";

/** « 2026-08-24 » → « 24.08.2026 ». */
export function formatDisplayDate(date: LocalDate): string {
  return `${date.slice(8, 10)}.${date.slice(5, 7)}.${date.slice(0, 4)}`;
}

/**
 * Saisie → date, ou `undefined` si incomplète ou impossible.
 * Acceptés : « 24.08.2026 », « 24.8.2026 », « 24/08/2026 », « 24-08-2026 »,
 * « 24,08,2026 » (virgule du clavier numérique), « 24 08 2026 » et « 24082026 » (8 chiffres) : toujours jour, mois, année.
 */
export function parseDisplayDate(text: string): LocalDate | undefined {
  const clean = text.trim();
  const match = /^(\d{1,2})[.,/\- ](\d{1,2})[.,/\- ](\d{4})$/.exec(clean) ?? /^(\d{2})(\d{2})(\d{4})$/.exec(clean);
  if (match === null) return undefined;
  const [, day, month, year] = match as unknown as [string, string, string, string];
  return tryLocalDate(`${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`);
}

/**
 * Valeur gardée dans un formulaire pendant la saisie : la date (« AAAA-MM-JJ »)
 * dès qu'elle est complète et valide, sinon le texte tel que tapé.
 */
export function dateFieldValue(text: string): string {
  return parseDisplayDate(text) ?? text;
}

/** Texte à afficher dans le champ pour une valeur de formulaire. */
export function dateFieldText(value: string): string {
  const date = tryLocalDate(value);
  return date === undefined ? value : formatDisplayDate(date);
}

/** Heure « HH:MM » (24 h) d'un instant, à l'heure de l'appareil. */
export function formatDisplayTime(instant: Date): string {
  return `${String(instant.getHours()).padStart(2, "0")}:${String(instant.getMinutes()).padStart(2, "0")}`;
}

/** Horodatage (« 2026-12-03T09:05:00.000Z ») → date « JJ.MM.AAAA » et heure « HH:MM » de l'appareil. */
export function formatDisplayInstant(timestamp: string): { date: string; time: string } {
  const instant = new Date(timestamp);
  return { date: formatDisplayDate(localDateOf(instant)), time: formatDisplayTime(instant) };
}
