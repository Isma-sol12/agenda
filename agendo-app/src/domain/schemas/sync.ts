/* =========================================================
   Champs de suivi communs à toutes les entités enregistrées

   Ils préparent la synchronisation future sans la construire :
   - id : UUID créé par l'appareil (jamais par la base) ;
   - createdAt / updatedAt : horodatages UTC ;
   - rev : compteur de versions, +1 à chaque écriture ;
   - updatedBy : identifiant de l'appareil qui a écrit en dernier ;
   - deletedAt : suppression douce (l'enregistrement reste pour l'historique).
   ========================================================= */
import { z } from "zod";
import { IdSchema, TimestampSchema } from "./common";

export const syncShape = {
  id: IdSchema,
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
  rev: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  updatedBy: IdSchema,
  deletedAt: TimestampSchema.optional(),
};

/** Partie commune, utile aux fonctions qui traitent toutes les entités de la même façon. */
export interface SyncFields {
  id: z.infer<typeof IdSchema>;
  createdAt: z.infer<typeof TimestampSchema>;
  updatedAt: z.infer<typeof TimestampSchema>;
  rev: number;
  updatedBy: z.infer<typeof IdSchema>;
  deletedAt?: z.infer<typeof TimestampSchema> | undefined;
}

/**
 * Cohérence chronologique : modification et suppression jamais avant la création.
 * Les horodatages ISO UTC de même format se comparent comme du texte.
 */
export function checkSyncChronology(value: SyncFields, ctx: z.RefinementCtx): void {
  if (value.updatedAt < value.createdAt) {
    ctx.addIssue({ code: "custom", path: ["updatedAt"], message: "modification antérieure à la création" });
  }
  if (value.deletedAt !== undefined && value.deletedAt < value.createdAt) {
    ctx.addIssue({ code: "custom", path: ["deletedAt"], message: "suppression antérieure à la création" });
  }
}

/** Vrai si l'enregistrement est actif (pas supprimé). */
export function isLive(record: Pick<SyncFields, "deletedAt">): boolean {
  return record.deletedAt === undefined;
}
