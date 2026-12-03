/* =========================================================
   Plages horaires de la journée (H1, H2…) — étape 3.3

   D'où viennent les plages proposées, dans cet ordre :
   1. celles que l'élève a enregistrées pour son établissement ;
   2. celles du profil de l'établissement, VÉRIFIÉES (André-Chavanne) ;
   3. celles du profil NON vérifiées (« données des années précédentes,
      à confirmer ») : proposées, toujours signalées comme telles ;
   4. aucune : l'élève saisit les heures librement.
   Rien n'est jamais inventé : sans profil ni saisie, aucune plage.
   ========================================================= */
import type { LocalTime } from "../../domain/schemas/common";
import type { LessonSlot, LessonSlotSet, StudentProfile } from "../../domain/schemas/student";
import { MAX_LESSON_SLOTS } from "../../domain/schemas/student";
import { parseDisplayTime } from "../../domain/display-time";
import { findOverlaps, fromMinutes, MINUTES_PER_DAY, toMinutes } from "../../domain/times";
import type { ProfileCatalog } from "../../profiles/catalog";
import type { SchoolProfile } from "../../profiles/schemas";
import { t } from "../../i18n";
import { compareText } from "../../utils/compare";
import { MIN_BREAK_MINUTES } from "./schedule";

/** Clé des plages d'un élève sans établissement du catalogue. */
export const CUSTOM_SLOTS_KEY = "custom";

export type SlotSource =
  | { kind: "saved"; slots: LessonSlot[]; set: LessonSlotSet }
  | { kind: "verified"; slots: LessonSlot[]; school: SchoolProfile }
  | { kind: "unverified"; slots: LessonSlot[]; school: SchoolProfile }
  | { kind: "none"; slots: [] };

/** Clé sous laquelle l'élève enregistre ses plages (établissement, ou « custom »). */
export function slotKeyOf(profile: StudentProfile | undefined): string {
  return profile?.schoolKey ?? CUSTOM_SLOTS_KEY;
}

export function slotSource(sets: readonly LessonSlotSet[], profile: StudentProfile | undefined, catalog: ProfileCatalog): SlotSource {
  const key = slotKeyOf(profile);
  const own = sets
    .filter((s) => s.schoolKey === key && s.deletedAt === undefined)
    .sort((a, b) => compareText(b.updatedAt, a.updatedAt))[0];
  if (own !== undefined) return { kind: "saved", slots: own.slots, set: own };
  const school = profile?.schoolKey === undefined ? undefined : catalog.schools.get(profile.schoolKey);
  if (school === undefined || school.slots.length === 0) return { kind: "none", slots: [] };
  const slots = school.slots.map((s) => ({ name: s.name, start: s.start, end: s.end }));
  return school.verified ? { kind: "verified", slots, school } : { kind: "unverified", slots, school };
}

/** Phrase qui dit d'où viennent les plages (jamais « vérifié » sans vérification). */
export function slotSourceText(source: SlotSource): string {
  switch (source.kind) {
    case "saved":
      return t("slots.source.saved");
    case "verified":
      return t("slots.source.verified", { school: source.school.name });
    case "unverified":
      return source.school.complete ? t("slots.source.unverified", { school: source.school.name }) : t("slots.source.incomplete", { school: source.school.name });
    case "none":
      return t("slots.source.none");
  }
}

/* ---------- Générateur (maquette « Périodes de l'école ») ---------- */

export interface GeneratorValues {
  first: string;
  duration: string;
  gap: string;
  count: string;
}

export type SlotsResult = { ok: true; slots: LessonSlot[] } | { ok: false; error: string };

const wholeNumber = (text: string, min: number, max: number) => {
  const n = /^\d{1,3}$/.test(text.trim()) ? Number(text.trim()) : Number.NaN;
  return n >= min && n <= max ? n : undefined;
};

/** Plages régulières : première heure, durée, battement, nombre. Chacune reste modifiable ensuite. */
export function generateSlots(values: GeneratorValues): SlotsResult {
  const first = parseDisplayTime(values.first);
  const duration = wholeNumber(values.duration, 5, 240);
  const gap = wholeNumber(values.gap, 0, 120);
  const count = wholeNumber(values.count, 1, MAX_LESSON_SLOTS);
  if (first === undefined) return { ok: false, error: t("slots.error.first") };
  if (duration === undefined) return { ok: false, error: t("slots.error.duration") };
  if (gap === undefined) return { ok: false, error: t("slots.error.gap") };
  if (count === undefined) return { ok: false, error: t("slots.error.count", { max: MAX_LESSON_SLOTS }) };
  const slots: LessonSlot[] = [];
  for (let i = 0; i < count; i++) {
    const start = toMinutes(first) + i * (duration + gap);
    if (start + duration >= MINUTES_PER_DAY) return { ok: false, error: t("slots.error.pastMidnight") };
    slots.push({ name: `H${i + 1}`, start: fromMinutes(start), end: fromMinutes(start + duration) });
  }
  return { ok: true, slots };
}

/* ---------- Saisie plage par plage ---------- */

export interface SlotRow {
  start: string;
  end: string;
}

/** Contrôle des plages saisies ; noms H1…Hn dans l'ordre de la journée. */
export function checkSlotRows(rows: readonly SlotRow[]): SlotsResult {
  if (rows.length === 0) return { ok: false, error: t("slots.error.empty") };
  if (rows.length > MAX_LESSON_SLOTS) return { ok: false, error: t("slots.error.count", { max: MAX_LESSON_SLOTS }) };
  const parsed: Array<{ start: LocalTime; end: LocalTime }> = [];
  for (const [i, row] of rows.entries()) {
    const start = parseDisplayTime(row.start);
    const end = parseDisplayTime(row.end);
    if (start === undefined || end === undefined) return { ok: false, error: t("slots.error.time", { n: i + 1 }) };
    if (start >= end) return { ok: false, error: t("slots.error.order", { n: i + 1 }) };
    parsed.push({ start, end });
  }
  parsed.sort((a, b) => compareText(a.start, b.start));
  const overlap = findOverlaps(parsed)[0];
  if (overlap !== undefined) return { ok: false, error: t("slots.error.overlap", { a: overlap[0] + 1, b: overlap[1] + 1 }) };
  return { ok: true, slots: parsed.map((s, i) => ({ name: `H${i + 1}`, ...s })) };
}

/** Pauses entre deux plages (au moins 10 minutes), placées après la plage d'indice `after`. */
export function slotBreaks(slots: readonly LessonSlot[]): Array<{ after: number; minutes: number }> {
  return slots.slice(1).flatMap((slot, i) => {
    const minutes = toMinutes(slot.start) - toMinutes((slots[i] as LessonSlot).end);
    return minutes >= MIN_BREAK_MINUTES ? [{ after: i, minutes }] : [];
  });
}

/* ---------- Cours ↔ plages ---------- */

/** Heures et noms d'un cours qui va de la plage `first` à la plage `last` (incluses). */
export function spanOf(slots: readonly LessonSlot[], first: string, last: string): { start: LocalTime; end: LocalTime; slotNames: string[] } | undefined {
  const from = slots.findIndex((s) => s.name === first);
  const to = slots.findIndex((s) => s.name === last);
  if (from < 0 || to < from) return undefined;
  const covered = slots.slice(from, to + 1);
  return { start: (covered[0] as LessonSlot).start, end: (covered.at(-1) as LessonSlot).end, slotNames: covered.map((s) => s.name) };
}

/** Plages exactement couvertes par un horaire (« H3–H4 »), sinon undefined. */
export function slotsMatching(slots: readonly LessonSlot[], start: LocalTime, end: LocalTime): string[] | undefined {
  const from = slots.findIndex((s) => s.start === start);
  const to = slots.findIndex((s) => s.end === end);
  if (from < 0 || to < from) return undefined;
  return slots.slice(from, to + 1).map((s) => s.name);
}

/** « H3–H4 », « H5 ». */
export function slotSpanLabel(names: readonly string[]): string {
  return names.length === 1 ? (names[0] as string) : `${names[0] as string}–${names.at(-1) as string}`;
}
