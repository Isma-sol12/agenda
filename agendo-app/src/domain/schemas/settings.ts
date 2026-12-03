/* =========================================================
   Réglages de l'appareil (un seul enregistrement)

   Les préférences de notes de l'élève (objectif, affichage, règles
   personnelles pour « Autre ») seront ajoutées avec le moteur et les
   profils (étapes 2.3 et 2.4) : elles restent séparées des règles
   officielles, qui ne sont jamais stockées ici.
   ========================================================= */
import { z } from "zod";
import { IdSchema, LocalDateSchema, TimestampSchema } from "./common";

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
  updatedAt: TimestampSchema,
});
export type Settings = z.infer<typeof SettingsSchema>;
