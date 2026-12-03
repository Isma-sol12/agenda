/* =========================================================
   Notes et objectifs

   L'échelle (min, max, pas) dépend des règles officielles du profil :
   elle n'est PAS écrite ici. Le schéma vérifie seulement la forme
   (centièmes, coefficient positif) ; le contrôle « 1 à 6 au demi-point »
   viendra des règles chargées à l'étape 2.4.
   ========================================================= */
import { z } from "zod";
import { CentiSchema, IdSchema, LocalDateSchema, textSchema } from "./common";
import { checkSyncChronology, syncShape } from "./sync";

/* ---------- Note ---------- */

export const GradeSchema = z
  .strictObject({
    ...syncShape,
    subjectId: IdSchema,
    /** Évaluation d'origine (facultative : une note peut être saisie sans évaluation prévue). */
    assessmentId: IdSchema.optional(),
    /** Période d'enseignement, proposée d'après la date mais modifiable. */
    periodId: IdSchema,
    value: CentiSchema,
    /** Coefficient en centièmes (100 = ×1). */
    weight: CentiSchema.refine((w) => w > 0, "coefficient strictement positif"),
    date: LocalDateSchema,
    label: textSchema(100).optional(),
  })
  .superRefine(checkSyncChronology);
export type Grade = z.infer<typeof GradeSchema>;

/* ---------- Objectif ---------- */

export const GoalSchema = z
  .strictObject({
    ...syncShape,
    scope: z.enum(["general", "subject"]),
    /** Obligatoire si scope = "subject", interdit sinon. */
    subjectId: IdSchema.optional(),
    yearId: IdSchema,
    target: CentiSchema,
  })
  .superRefine((v, ctx) => {
    checkSyncChronology(v, ctx);
    if (v.scope === "subject" && v.subjectId === undefined) {
      ctx.addIssue({ code: "custom", path: ["subjectId"], message: "matière obligatoire pour un objectif de matière" });
    }
    if (v.scope === "general" && v.subjectId !== undefined) {
      ctx.addIssue({ code: "custom", path: ["subjectId"], message: "un objectif général ne vise pas une matière" });
    }
  });
export type Goal = z.infer<typeof GoalSchema>;
