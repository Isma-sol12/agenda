/* =========================================================
   Années scolaires, périodes d'enseignement et vacances

   Plusieurs années peuvent coexister (historique). Le nombre de
   périodes d'une année est libre : au moins 1, sans maximum métier.
   Seule une borne technique protège contre les fichiers malveillants.
   Aucune règle cantonale (nombre, dates, poids) n'est écrite ici :
   les modèles de périodes viennent des profils (étape 2.4).
   ========================================================= */
import { z } from "zod";
import { CentiSchema, IdSchema, LocalDateSchema, textSchema } from "./common";
import { checkSyncChronology, syncShape } from "./sync";

/** Borne technique (sécurité à l'import), pas une règle scolaire. */
export const MAX_PERIODS_PER_YEAR = 100;

/* ---------- Année scolaire ---------- */

export const AcademicYearSchema = z
  .strictObject({
    ...syncShape,
    /** Libellé libre, ex. « 2026-2027 ». */
    label: textSchema(20),
    start: LocalDateSchema,
    end: LocalDateSchema,
  })
  .superRefine((v, ctx) => {
    checkSyncChronology(v, ctx);
    if (v.start >= v.end) ctx.addIssue({ code: "custom", path: ["end"], message: "la fin doit suivre le début" });
  });
export type AcademicYear = z.infer<typeof AcademicYearSchema>;

/* ---------- Période d'enseignement ---------- */

export const AcademicPeriodSchema = z
  .strictObject({
    ...syncShape,
    yearId: IdSchema,
    /** Ordre d'affichage (1, 2, 3…), pas une identité. */
    order: z.number().int().min(1).max(MAX_PERIODS_PER_YEAR),
    /** Absent : un libellé traduit est généré (« 1re période »). */
    label: textSchema(40).optional(),
    start: LocalDateSchema,
    end: LocalDateSchema,
    /** Poids de la période dans la note annuelle, en centièmes (100 = ×1). */
    weight: CentiSchema.refine((w) => w > 0, "poids strictement positif"),
  })
  .superRefine((v, ctx) => {
    checkSyncChronology(v, ctx);
    if (v.start > v.end) ctx.addIssue({ code: "custom", path: ["end"], message: "la fin doit suivre le début" });
  });
export type AcademicPeriod = z.infer<typeof AcademicPeriodSchema>;

/* ---------- Vacances ---------- */

export const HolidaySchema = z
  .strictObject({
    ...syncShape,
    label: textSchema(60),
    /** Bornes incluses. */
    start: LocalDateSchema,
    end: LocalDateSchema,
    /** « profile » : proposées par le profil de l'école ; « manual » : ajoutées par l'élève. */
    source: z.enum(["profile", "manual"]),
  })
  .superRefine((v, ctx) => {
    checkSyncChronology(v, ctx);
    if (v.start > v.end) ctx.addIssue({ code: "custom", path: ["end"], message: "la fin doit suivre le début" });
  });
export type Holiday = z.infer<typeof HolidaySchema>;
