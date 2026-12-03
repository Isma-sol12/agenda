/* =========================================================
   Devoirs

   Le statut « fait » est un horodatage (doneAt) et non un booléen :
   IndexedDB ne sait pas indexer les booléens, et la date sert aussi
   à l'historique.
   ========================================================= */
import { z } from "zod";
import { IdSchema, LocalDateSchema, TimestampSchema, textSchema } from "./common";
import { checkSyncChronology, syncShape } from "./sync";

export const HomeworkSchema = z
  .strictObject({
    ...syncShape,
    subjectId: IdSchema,
    text: textSchema(500, { multiline: true }),
    dueDate: LocalDateSchema,
    /** 1 = faible, 2 = normale, 3 = haute. */
    priority: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    /** Absent : à faire. */
    doneAt: TimestampSchema.optional(),
    /** Cours où le devoir a été donné (facultatif, doit être un cours de la même matière). */
    courseId: IdSchema.optional(),
  })
  .superRefine(checkSyncChronology);
export type Homework = z.infer<typeof HomeworkSchema>;
