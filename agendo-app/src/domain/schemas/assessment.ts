/* =========================================================
   Évaluations (tests prévus) et chapitres à réviser

   La note obtenue n'est pas stockée ici : c'est une entité Grade
   séparée, qui peut pointer vers l'évaluation.
   ========================================================= */
import { z } from "zod";
import { CentiSchema, IdSchema, LocalDateSchema, LocalTimeSchema, TimestampSchema, textSchema } from "./common";
import { checkSyncChronology, syncShape } from "./sync";

/** Bornes techniques (sécurité à l'import). */
export const MAX_REVISION_ITEMS = 50;
export const MAX_REMINDERS = 5;
export const MAX_REMINDER_DAYS_BEFORE = 60;

export const RevisionItemSchema = z.strictObject({
  id: IdSchema,
  label: textSchema(100),
  doneAt: TimestampSchema.optional(),
});
export type RevisionItem = z.infer<typeof RevisionItemSchema>;

export const ReminderSchema = z.strictObject({
  daysBefore: z.number().int().min(0).max(MAX_REMINDER_DAYS_BEFORE),
  time: LocalTimeSchema,
});
export type Reminder = z.infer<typeof ReminderSchema>;

export const AssessmentSchema = z
  .strictObject({
    ...syncShape,
    subjectId: IdSchema,
    kind: z.enum(["test", "recitation", "oral", "other"]),
    title: textSchema(100).optional(),
    date: LocalDateSchema,
    /** Coefficient prévu, en centièmes (200 = ×2). */
    weight: CentiSchema.refine((w) => w > 0, "coefficient strictement positif"),
    revisionItems: z.array(RevisionItemSchema).max(MAX_REVISION_ITEMS),
    reminders: z.array(ReminderSchema).max(MAX_REMINDERS).optional(),
  })
  .superRefine((v, ctx) => {
    checkSyncChronology(v, ctx);
    const ids = v.revisionItems.map((item) => item.id);
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({ code: "custom", path: ["revisionItems"], message: "chapitre en double" });
    }
    const reminders = (v.reminders ?? []).map((r) => `${r.daysBefore}@${r.time}`);
    if (new Set(reminders).size !== reminders.length) {
      ctx.addIssue({ code: "custom", path: ["reminders"], message: "rappel en double" });
    }
  });
export type Assessment = z.infer<typeof AssessmentSchema>;
