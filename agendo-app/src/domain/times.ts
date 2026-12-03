/* =========================================================
   Heures locales (« HH:mm ») et chevauchements de créneaux

   Un créneau est un intervalle semi-ouvert [début, fin) : un cours
   de 08:00 à 08:45 et un cours de 08:45 à 09:30 se touchent mais ne
   se chevauchent pas.
   ========================================================= */
import { LocalTimeSchema, type LocalTime } from "./schemas/common";

export const MINUTES_PER_DAY = 24 * 60;

/** Valide une chaîne et la transforme en LocalTime (lève une erreur sinon). */
export function parseLocalTime(value: string): LocalTime {
  return LocalTimeSchema.parse(value);
}

/** Minutes depuis minuit (« 10:10 » → 610). */
export function toMinutes(time: LocalTime): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}

/** Inverse de toMinutes (0 à 1439). */
export function fromMinutes(minutes: number): LocalTime {
  if (!Number.isInteger(minutes) || minutes < 0 || minutes >= MINUTES_PER_DAY) {
    throw new RangeError("minutes entières entre 0 et 1439 attendues");
  }
  const h = String(Math.floor(minutes / 60)).padStart(2, "0");
  const m = String(minutes % 60).padStart(2, "0");
  return parseLocalTime(`${h}:${m}`);
}

/** Comparaison pour Array.prototype.sort. */
export function compareLocalTimes(a: LocalTime, b: LocalTime): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Heure affichée par l'appareil pour un instant donné (fuseau local). */
export function localTimeOf(instant: Date): LocalTime {
  return fromMinutes(instant.getHours() * 60 + instant.getMinutes());
}

/* ---------- Créneaux ---------- */

/** Créneau horaire dans une journée, fin exclue. */
export interface TimeRange {
  start: LocalTime;
  end: LocalTime;
}

/** Vrai si le créneau est cohérent : début strictement avant la fin, dans la même journée. */
export function isValidTimeRange(range: TimeRange): boolean {
  return range.start < range.end;
}

/** Durée en minutes. */
export function durationMinutes(range: TimeRange): number {
  return toMinutes(range.end) - toMinutes(range.start);
}

/** Vrai si l'heure est dans le créneau (début inclus, fin exclue). */
export function isTimeInRange(time: LocalTime, range: TimeRange): boolean {
  return range.start <= time && time < range.end;
}

/** Vrai si deux créneaux ont au moins une minute en commun. */
export function timeRangesOverlap(a: TimeRange, b: TimeRange): boolean {
  return a.start < b.end && b.start < a.end;
}

/**
 * Toutes les paires qui se chevauchent dans une liste de créneaux.
 * Retourne les indices [i, j] avec i < j, triés. Sert à signaler
 * un horaire incohérent (deux cours en même temps le même jour).
 */
export function findOverlaps(ranges: readonly TimeRange[]): Array<[number, number]> {
  const order = ranges
    .map((range, index) => ({ range, index }))
    .sort((x, y) => compareLocalTimes(x.range.start, y.range.start) || x.index - y.index);
  const pairs: Array<[number, number]> = [];
  order.forEach((a, i) => {
    for (const b of order.slice(i + 1)) {
      // Liste triée par début : plus aucun chevauchement possible avec `a`
      if (b.range.start >= a.range.end) break;
      pairs.push(a.index < b.index ? [a.index, b.index] : [b.index, a.index]);
    }
  });
  return pairs.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
}
