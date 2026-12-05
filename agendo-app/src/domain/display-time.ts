/* =========================================================
   Heures affichées et saisies (étape 3.3)

   Affichage à la suisse romande, comme dans les maquettes : « 8h15 »,
   « 10h10–11h45 ». La base enregistre toujours « HH:MM » (LocalTime).
   La saisie accepte « 8h15 », « 8:15 », « 08.15 », « 815 », « 0815 »
   et « 8h » ; une heure impossible (25h00, 8h75) est refusée, jamais
   corrigée en silence. Toujours sur 24 heures : aucun « AM/PM ».
   ========================================================= */
import type { LocalTime } from "./schemas/common";
import { fromMinutes } from "./times";

/** Format montré à l'élève (aide de saisie). */
export const DISPLAY_TIME_PATTERN = "8h15";

/** « 08:15 » → « 8h15 ». */
export function formatShortTime(time: LocalTime): string {
  return `${Number(time.slice(0, 2))}h${time.slice(3, 5)}`;
}

/** « 08:15 », « 09:50 » → « 8h15–9h50 ». */
export function formatTimeRange(start: LocalTime, end: LocalTime): string {
  return `${formatShortTime(start)}–${formatShortTime(end)}`;
}

/** Saisie → heure « HH:MM », ou `undefined` si incomplète ou impossible. */
export function parseDisplayTime(text: string): LocalTime | undefined {
  const clean = text.trim().toLowerCase();
  const match = /^(\d{1,2})\s*[h:.,]\s*(\d{2})?$/.exec(clean) ?? /^(\d{1,2})(\d{2})$/.exec(clean);
  if (match === null) return undefined;
  const hours = Number(match[1]);
  const minutes = Number(match[2] ?? "0");
  if (hours > 23 || minutes > 59) return undefined;
  return fromMinutes(hours * 60 + minutes);
}

/** Valeur gardée pendant la saisie : l'heure dès qu'elle est valide, sinon le texte tapé. */
export function timeFieldValue(text: string): string {
  return parseDisplayTime(text) ?? text;
}

/** Texte du champ pour une valeur de formulaire. */
export function timeFieldText(value: string): string {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? formatShortTime(value as LocalTime) : value;
}
