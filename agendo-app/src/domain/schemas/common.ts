/* =========================================================
   Types de base d'Agendo (schémas Zod = source unique des types)

   Chaque type est « marqué » (brand) : une simple chaîne ne peut pas
   être utilisée là où une LocalDate est attendue. La seule façon
   d'obtenir une valeur marquée est de la valider (schéma ou fonction
   dédiée). Ainsi, toute donnée venant de l'extérieur (import, partage,
   base de données) passe obligatoirement par une validation.
   ========================================================= */
import { z } from "zod";

/* ---------- Identifiant ---------- */

/** UUID v4 en minuscules, ex. "3f0c1f5e-8a4b-4c2d-9e7f-0a1b2c3d4e5f". */
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export const IdSchema = z.string().regex(UUID_V4, "identifiant UUID v4 attendu").brand<"Id">();
export type Id = z.infer<typeof IdSchema>;

/* ---------- Date locale « AAAA-MM-JJ » ---------- */

/** Bornes raisonnables : une année scolaire ne sort jamais de cet intervalle. */
export const MIN_YEAR = 1900;
export const MAX_YEAR = 2199;

const LOCAL_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Vrai si la chaîne est une date du calendrier qui existe (refuse 2026-02-30). */
export function isValidLocalDate(value: string): boolean {
  const m = LOCAL_DATE.exec(value);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < MIN_YEAR || year > MAX_YEAR || month < 1 || month > 12 || day < 1) return false;
  // Date.UTC ne dépend pas du fuseau horaire de l'appareil
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

export const LocalDateSchema = z
  .string()
  .refine(isValidLocalDate, "date AAAA-MM-JJ existante attendue")
  .brand<"LocalDate">();
export type LocalDate = z.infer<typeof LocalDateSchema>;

/* ---------- Heure locale « HH:mm » ---------- */

const LOCAL_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export const LocalTimeSchema = z.string().regex(LOCAL_TIME, "heure HH:mm attendue (00:00 à 23:59)").brand<"LocalTime">();
export type LocalTime = z.infer<typeof LocalTimeSchema>;

/* ---------- Horodatage ISO 8601 UTC ---------- */

const TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/** Vrai si la chaîne est exactement la forme produite par Date.prototype.toISOString(). */
export function isValidTimestamp(value: string): boolean {
  if (!TIMESTAMP.test(value)) return false;
  if (!isValidLocalDate(value.slice(0, 10))) return false;
  const d = new Date(value);
  // L'aller-retour refuse les heures impossibles (25:00, 23:60…)
  return !Number.isNaN(d.getTime()) && d.toISOString() === value;
}

export const TimestampSchema = z
  .string()
  .refine(isValidTimestamp, "horodatage ISO UTC attendu (AAAA-MM-JJTHH:mm:ss.sssZ)")
  .brand<"Timestamp">();
export type Timestamp = z.infer<typeof TimestampSchema>;

/* ---------- Centièmes (notes, coefficients) ---------- */

/**
 * Entier en centièmes : 450 = 4,5 ; 200 = coefficient ×2.
 * Aucun nombre à virgule n'est stocké, le calcul reste exact.
 * La borne haute protège contre les valeurs absurdes d'un fichier importé.
 */
export const MAX_CENTI = 1_000_000;

export const CentiSchema = z.number().int().min(0).max(MAX_CENTI).brand<"Centi">();
export type Centi = z.infer<typeof CentiSchema>;

/* ---------- Couleur ---------- */

/**
 * Uniquement « #RRGGBB ». Aucun autre format (nom, rgb(), var(), url()…)
 * n'est accepté : une couleur ne peut donc jamais injecter du CSS (faille S1 de l'audit).
 */
const COLOR = /^#[0-9a-fA-F]{6}$/;

export const ColorSchema = z.string().regex(COLOR, "couleur #RRGGBB attendue").brand<"Color">();
export type Color = z.infer<typeof ColorSchema>;

/* ---------- Icône (un seul émoji) ---------- */

/** Longueur maximale en unités UTF-16 (les émojis composés les plus longs en font ~15). */
export const MAX_ICON_LENGTH = 32;

/**
 * Caractères autorisés dans un émoji : pictogrammes et « composants » Unicode
 * (teintes de peau, ZWJ U+200D, sélecteur U+FE0F, touche U+20E3, lettres de drapeau, balises).
 */
const EMOJI_CHARS = /^[\p{Extended_Pictographic}\p{Emoji_Component}]+$/u;
/** Au moins un vrai pictogramme (refuse « 1 », « # » ou un sélecteur seul). */
const EMOJI_CORE = /[\p{Extended_Pictographic}\p{Regional_Indicator}\u20E3]/u;

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/**
 * Vrai si la chaîne est exactement UN émoji (un seul graphème).
 * Tout texte, HTML ou caractère de contrôle est refusé (faille S1 de l'audit).
 */
export function isValidIcon(value: string): boolean {
  if (value.length === 0 || value.length > MAX_ICON_LENGTH) return false;
  if (!EMOJI_CHARS.test(value) || !EMOJI_CORE.test(value)) return false;
  // Un émoji valide forme exactement un graphème : le deuxième doit être absent
  const segments = graphemes.segment(value)[Symbol.iterator]();
  segments.next();
  return segments.next().done === true;
}

export const IconSchema = z.string().refine(isValidIcon, "un seul émoji attendu").brand<"Icon">();
export type Icon = z.infer<typeof IconSchema>;

/* ---------- Semaines A/B ---------- */

/** Rythme d'un cours : chaque semaine (« AB »), semaines A seulement, ou B seulement. */
export const WeekPatternSchema = z.enum(["AB", "A", "B"]);
export type WeekPattern = z.infer<typeof WeekPatternSchema>;

/** Lettre d'une semaine donnée. */
export const WeekLetterSchema = z.enum(["A", "B"]);
export type WeekLetter = z.infer<typeof WeekLetterSchema>;

/* ---------- Textes saisis ---------- */

/**
 * Caractères interdits dans tout texte : caractères de contrôle (C0, DEL, C1)
 * et contrôles de direction bidirectionnelle (U+202A–U+202E, U+2066–U+2069),
 * qui permettent de maquiller un texte affiché.
 */
// eslint-disable-next-line no-control-regex -- ces caractères sont justement ceux qu'on refuse
const FORBIDDEN_SINGLE_LINE = /[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/u;
/** Même règle, mais le retour à la ligne (U+000A) est autorisé. */
// eslint-disable-next-line no-control-regex -- idem, sauf le retour à la ligne
const FORBIDDEN_MULTI_LINE = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/u;

export interface TextOptions {
  /** Longueur minimale (1 par défaut : texte non vide). */
  min?: number;
  /** Retours à la ligne autorisés (texte d'un devoir, par exemple). */
  multiline?: boolean;
}

/**
 * Texte saisi par l'élève : borné, sans espaces au début ni à la fin,
 * sans caractère de contrôle. Le texte n'est jamais interprété comme du HTML
 * (React l'échappe à l'affichage) ; ces règles évitent les textes piégés ou invisibles.
 */
export function textSchema(max: number, options: TextOptions = {}) {
  const { min = 1, multiline = false } = options;
  const forbidden = multiline ? FORBIDDEN_MULTI_LINE : FORBIDDEN_SINGLE_LINE;
  return z
    .string()
    .min(min)
    .max(max)
    .refine((v) => v.trim() === v, "pas d'espace au début ni à la fin")
    .refine((v) => !forbidden.test(v), "caractère de contrôle interdit");
}

/* ---------- Clés techniques ---------- */

/**
 * Clé d'un élément de catalogue ou d'un fichier de profil, ex. « maths », « andre-chavanne »,
 * « arts_visuels » : minuscules et chiffres, séparés par un tiret ou un souligné isolé.
 */
export const KeySchema = z.string().regex(/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/, "clé en minuscules attendue").max(60);
export type Key = z.infer<typeof KeySchema>;
