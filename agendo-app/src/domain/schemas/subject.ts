/* =========================================================
   Matières et enseignants

   Une matière ou un enseignant qui a des données n'est jamais
   supprimé : il est archivé (archivedAt) et disparaît des listes,
   mais les notes et devoirs passés gardent leur lien.
   ========================================================= */
import { z } from "zod";
import { CentiSchema, ColorSchema, IconSchema, IdSchema, KeySchema, TimestampSchema, textSchema } from "./common";
import { checkSyncChronology, syncShape } from "./sync";

/* ---------- Enseignant ---------- */

export const TeacherSchema = z
  .strictObject({
    ...syncShape,
    /** Ex. « M. Rossi ». Aucune autre donnée personnelle de l'enseignant n'est stockée. */
    displayName: textSchema(40),
    archivedAt: TimestampSchema.optional(),
  })
  .superRefine(checkSyncChronology);
export type Teacher = z.infer<typeof TeacherSchema>;

/* ---------- Matière ---------- */

export const SubjectSchema = z
  .strictObject({
    ...syncShape,
    /** Clé d'une matière proposée par le catalogue (nom traduit). Absente : matière créée par l'élève. */
    catalogKey: KeySchema.optional(),
    /** Nom saisi par l'élève (jamais traduit). Obligatoire sans catalogKey. */
    customName: textSchema(40).optional(),
    color: ColorSchema,
    icon: IconSchema,
    teacherId: IdSchema.optional(),
    room: textSchema(20).optional(),
    /**
     * Déclaration de l'élève : la matière compte-t-elle dans sa moyenne générale ?
     * Pour un profil officiel, ce sont les règles officielles qui décident (étape 2.4) ;
     * cette valeur ne sert que si les règles ne tranchent pas.
     */
    countsInGeneralAverage: z.boolean(),
    /**
     * Coefficient de la matière dans la moyenne générale, en centièmes (100 = 1).
     * Utilisé seulement si les règles pondèrent les disciplines (par exemple École
     * de commerce, RCFPCom art. 21) ; absent : coefficient 1.
     */
    generalAverageWeight: CentiSchema.refine((w) => w > 0, "coefficient strictement positif").optional(),
    archivedAt: TimestampSchema.optional(),
  })
  .superRefine((v, ctx) => {
    checkSyncChronology(v, ctx);
    if (v.catalogKey === undefined && v.customName === undefined) {
      ctx.addIssue({ code: "custom", path: ["customName"], message: "nom obligatoire pour une matière hors catalogue" });
    }
  });
export type Subject = z.infer<typeof SubjectSchema>;
