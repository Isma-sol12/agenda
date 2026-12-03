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
import { IdSchema, LocalDateSchema, TimestampSchema } from "./common";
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

export const SettingsSchema = z.strictObject({
  language: LanguageSchema,
  theme: ThemeSchema,
  /** Identifiant de cet appareil (créé à l'installation, pour la synchronisation future). */
  deviceId: IdSchema,
  /** Année scolaire affichée. Une seule année « en cours » par construction. */
  currentYearId: IdSchema.optional(),
  /** N'importe quel jour d'une semaine A. Absent : les cours A/B sont signalés « inconnus ». */
  weekAReference: LocalDateSchema.optional(),
  lastBackupAt: TimestampSchema.optional(),
  gradingPreferences: StudentGradingPreferencesSchema.optional(),
  /** Règles personnelles, seulement pour un élève sans profil officiel. */
  customGradingRules: GradingRulesSchema.optional(),
  updatedAt: TimestampSchema,
});
export type Settings = z.infer<typeof SettingsSchema>;
