/* =========================================================
   Réglages de l'appareil (un seul enregistrement)

   Séparation stricte (ajustement validé) :
   - les RÈGLES OFFICIELLES d'un profil ne sont jamais stockées ici :
     elles sont relues depuis le profil, en lecture seule ;
   - gradingPreferences : préférences d'AFFICHAGE seulement, sans aucun
     champ de calcul (le type ne permet pas d'y glisser une règle) ;
   - customGradingRules : règles personnelles, utilisées UNIQUEMENT si
     l'élève n'a pas de profil officiel (« Autre ») ; ignorées sinon.
   Les objectifs sont des entités à part (Goal).
   ========================================================= */
import { z } from "zod";
import { IdSchema, LocalDateSchema, TimestampSchema, WeekLetterSchema } from "./common";
import { GradingRulesSchema } from "./grading";

/** Préférences d'affichage des notes : n'influencent jamais le calcul. */
export const StudentGradingPreferencesSchema = z.strictObject({
  /** Afficher aussi la moyenne exacte (avant arrondi) à côté de la moyenne officielle. */
  showExactAverages: z.boolean(),
});
export type StudentGradingPreferences = z.infer<typeof StudentGradingPreferencesSchema>;

export const LanguageSchema = z.enum(["fr", "en", "de", "it", "es", "pt"]);
export type Language = z.infer<typeof LanguageSchema>;

export const ThemeSchema = z.enum(["light", "dark", "auto"]);
export type Theme = z.infer<typeof ThemeSchema>;

/** Nombre maximal de corrections A/B (bien au-delà d'une année : sécurité à l'import). */
export const MAX_WEEK_LETTER_CORRECTIONS = 60;

/** « À partir du lundi `from`, la semaine est `letter` » (format de sauvegarde 2). */
export const WeekLetterCorrectionSchema = z.strictObject({
  from: LocalDateSchema.refine((d) => new Date(`${d}T00:00:00Z`).getUTCDay() === 1, { message: "une correction commence un lundi" }),
  letter: WeekLetterSchema,
});

export const SettingsSchema = z.strictObject({
  language: LanguageSchema,
  theme: ThemeSchema,
  /** Identifiant de cet appareil (créé à l'installation, pour la synchronisation future). */
  deviceId: IdSchema,
  /** Année scolaire affichée. Une seule année « en cours » par construction. */
  currentYearId: IdSchema.optional(),
  /** N'importe quel jour d'une semaine A. Absent : les cours A/B sont signalés « inconnus ». */
  weekAReference: LocalDateSchema.optional(),
  /** Corrections datées de l'alternance (reprise après des vacances) ; ne changent jamais les semaines d'avant. */
  weekLetterCorrections: z
    .array(WeekLetterCorrectionSchema)
    .max(MAX_WEEK_LETTER_CORRECTIONS)
    .refine((list) => new Set(list.map((c) => c.from)).size === list.length, { message: "deux corrections pour la même semaine" })
    .optional(),
  lastBackupAt: TimestampSchema.optional(),
  gradingPreferences: StudentGradingPreferencesSchema.optional(),
  /** Règles personnelles, seulement pour un élève sans profil officiel. */
  customGradingRules: GradingRulesSchema.optional(),
  updatedAt: TimestampSchema,
});
export type Settings = z.infer<typeof SettingsSchema>;
