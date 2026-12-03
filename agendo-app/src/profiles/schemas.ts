/* =========================================================
   Profils scolaires : format des fichiers et conversion

   Les fichiers de profils (copiés tels quels depuis agendo/profils/,
   vérifiés un par un pendant les maquettes) gardent leurs clés en
   français. Ce module :
   1. valide chaque fichier avec un schéma STRICT (format d'origine) ;
   2. le convertit en types anglais utilisés par l'application.
   Aucune valeur n'est ajoutée ni devinée pendant la conversion.
   ========================================================= */
import { z } from "zod";
import { parseCenti } from "../domain/centi";
import { ColorSchema, IconSchema, KeySchema, LocalTimeSchema, textSchema, type Centi, type LocalTime } from "../domain/schemas/common";

/* ---------- Format d'origine (clés en français) ---------- */

/** Nombre décimal du fichier (1, 0.5, 0.1…) convertible exactement en centièmes. */
const DecimalSchema = z.number().refine((n) => n >= 0 && parseCenti(String(n)) !== undefined, "nombre décimal positif à 2 décimales au plus");

/** Note explicative facultative des fichiers (« _note »). */
const NoteSchema = textSchema(200).optional();

export const RawCantonSchema = z.strictObject({
  id: KeySchema,
  niveau: z.literal("canton"),
  nom: textSchema(60),
  exemple: z.boolean(),
  verifie: z.boolean().optional(),
  source: textSchema(300).optional(),
  _note: NoteSchema,
  notes: z.strictObject({
    systeme: textSchema(20),
    min: DecimalSchema,
    max: DecimalSchema,
    pas: DecimalSchema,
    suffisant: DecimalSchema,
    arrondiMatiere: DecimalSchema,
    arrondiAnnuelle: DecimalSchema.optional(),
    arrondiGenerale: DecimalSchema,
    generaleDepuis: z.enum(["arrondies", "exactes"]),
  }),
  semestres: z.number().int().min(1),
  poidsSemestres: z.array(z.number().positive()).optional(),
});

const RawCatalogSubjectSchema = z.strictObject({
  cle: KeySchema,
  icone: IconSchema,
  couleur: ColorSchema,
  annees: z.array(z.number().int().min(1)).min(1),
});

export const RawSchoolTypeSchema = z.strictObject({
  id: KeySchema,
  niveau: z.literal("type"),
  canton: KeySchema.optional(),
  nom: textSchema(60),
  exemple: z.boolean(),
  _note: NoteSchema,
  annees: z.number().int().min(1).optional(),
  matieres: z.array(RawCatalogSubjectSchema),
  options: z.array(RawCatalogSubjectSchema),
});

const RawSlotSchema = z.strictObject({ nom: textSchema(10), debut: LocalTimeSchema, fin: LocalTimeSchema });
const RawBreakSchema = z.strictObject({ debut: LocalTimeSchema, fin: LocalTimeSchema });

export const RawSchoolSchema = z.strictObject({
  id: KeySchema,
  niveau: z.literal("etablissement"),
  canton: KeySchema,
  nom: textSchema(80),
  types: z.array(KeySchema).min(1),
  verifie: z.boolean(),
  _note: NoteSchema,
  complet: z.boolean(),
  periodes: z.array(RawSlotSchema),
  pauses: z.array(RawBreakSchema),
  periodesManquantes: z.array(textSchema(10)),
  suiteManquante: z.boolean(),
});

/* ---------- Types de l'application (anglais) ---------- */

export interface CantonProfile {
  key: string;
  name: string;
  /** Valeurs d'exemple, pas des règles réelles. */
  isExample: boolean;
  /** Fichier vérifié (au moins en partie) ; le détail règle par règle est dans grading/. */
  verified: boolean;
  source?: string;
  note?: string;
  /** Valeurs de notes telles qu'écrites dans le fichier, converties en centièmes. */
  grading: {
    system: string;
    min: Centi;
    max: Centi;
    step: Centi;
    passing: Centi;
    periodRounding: Centi;
    annualRounding?: Centi;
    generalRounding: Centi;
    generalFrom: "rounded" | "exact";
  };
  /** Périodes indiquées par le fichier (nombre, poids éventuels) : une SUGGESTION de
      pré-remplissage, jamais imposée (le nombre de périodes reste configurable). */
  suggestedPeriods: { count: number; weights?: number[] };
}

export interface CatalogSubject {
  key: string;
  icon: string;
  color: string;
  /** Degrés où la matière est proposée. */
  years: number[];
}

export interface SchoolTypeProfile {
  key: string;
  /** Absent : type sans canton (« Autre »). */
  cantonKey?: string;
  name: string;
  /** Liste de matières d'exemple : à présenter comme des suggestions, jamais comme officielles. */
  isExample: boolean;
  note?: string;
  yearCount?: number;
  /** Matières proposées par défaut, puis matières à option. */
  subjects: CatalogSubject[];
  options: CatalogSubject[];
}

export interface LessonSlotTemplate {
  name: string;
  start: LocalTime;
  end: LocalTime;
}

export interface SchoolProfile {
  key: string;
  cantonKey: string;
  name: string;
  /** Types d'école proposés (« college », « commerce », « ecg »…). */
  typeKeys: string[];
  /** Horaires vérifiés. */
  verified: boolean;
  note?: string;
  /** Tous les horaires de la journée sont connus. */
  complete: boolean;
  slots: LessonSlotTemplate[];
  breaks: Array<{ start: LocalTime; end: LocalTime }>;
  /** Périodes connues pour exister mais dont l'horaire manque (ex. H4, H5). */
  missingSlots: string[];
  /** D'autres périodes existent après la dernière connue. */
  laterSlotsMissing: boolean;
}

/* ---------- Conversion ---------- */

/** Nombre du fichier → centièmes (exact : passe par le texte, jamais par une multiplication à virgule). */
export function decimalToCenti(n: number): Centi {
  const value = parseCenti(String(n));
  if (value === undefined) throw new RangeError(`nombre non convertible : ${n}`);
  return value;
}

/** Ajoute une propriété facultative seulement si elle est définie (types optionnels exacts). */
function optional<K extends string, V>(key: K, value: V | undefined): { [P in K]?: V } {
  return (value === undefined ? {} : { [key]: value }) as { [P in K]?: V };
}

export function toCantonProfile(raw: z.infer<typeof RawCantonSchema>): CantonProfile {
  const n = raw.notes;
  return {
    key: raw.id,
    name: raw.nom,
    isExample: raw.exemple,
    verified: raw.verifie ?? false,
    ...optional("source", raw.source),
    ...optional("note", raw._note),
    grading: {
      system: n.systeme,
      min: decimalToCenti(n.min),
      max: decimalToCenti(n.max),
      step: decimalToCenti(n.pas),
      passing: decimalToCenti(n.suffisant),
      periodRounding: decimalToCenti(n.arrondiMatiere),
      ...optional("annualRounding", n.arrondiAnnuelle === undefined ? undefined : decimalToCenti(n.arrondiAnnuelle)),
      generalRounding: decimalToCenti(n.arrondiGenerale),
      generalFrom: n.generaleDepuis === "arrondies" ? "rounded" : "exact",
    },
    suggestedPeriods: { count: raw.semestres, ...optional("weights", raw.poidsSemestres) },
  };
}

const toCatalogSubject = (s: z.infer<typeof RawCatalogSubjectSchema>): CatalogSubject => ({ key: s.cle, icon: s.icone, color: s.couleur, years: s.annees });

export function toSchoolTypeProfile(raw: z.infer<typeof RawSchoolTypeSchema>): SchoolTypeProfile {
  return {
    key: raw.id,
    ...optional("cantonKey", raw.canton),
    name: raw.nom,
    isExample: raw.exemple,
    ...optional("note", raw._note),
    ...optional("yearCount", raw.annees),
    subjects: raw.matieres.map(toCatalogSubject),
    options: raw.options.map(toCatalogSubject),
  };
}

export function toSchoolProfile(raw: z.infer<typeof RawSchoolSchema>): SchoolProfile {
  return {
    key: raw.id,
    cantonKey: raw.canton,
    name: raw.nom,
    typeKeys: raw.types,
    verified: raw.verifie,
    ...optional("note", raw._note),
    complete: raw.complet,
    slots: raw.periodes.map((p) => ({ name: p.nom, start: p.debut, end: p.fin })),
    breaks: raw.pauses.map((p) => ({ start: p.debut, end: p.fin })),
    missingSlots: raw.periodesManquantes,
    laterSlotsMissing: raw.suiteManquante,
  };
}

export type RawCanton = z.infer<typeof RawCantonSchema>;
export type RawSchoolType = z.infer<typeof RawSchoolTypeSchema>;
export type RawSchool = z.infer<typeof RawSchoolSchema>;
