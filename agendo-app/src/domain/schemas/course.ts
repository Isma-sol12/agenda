/* =========================================================
   Cours de l'horaire et exceptions d'un jour précis
   ========================================================= */
import { z } from "zod";
import { IdSchema, LocalDateSchema, LocalTimeSchema, WeekPatternSchema, textSchema } from "./common";
import { checkSyncChronology, syncShape } from "./sync";

/** Bornes techniques (sécurité à l'import). */
export const MAX_SLOT_NAMES_PER_COURSE = 12;

/* ---------- Cours (créneau répété) ---------- */

export const CourseSchema = z
  .strictObject({
    ...syncShape,
    /** Un horaire appartient à une année scolaire : les années passées restent consultables. */
    yearId: IdSchema,
    subjectId: IdSchema,
    /** Jour ISO : 1 = lundi … 7 = dimanche (aucune semaine de 5 jours n'est supposée). */
    weekday: z.number().int().min(1).max(7),
    start: LocalTimeSchema,
    end: LocalTimeSchema,
    /** Noms des périodes de la journée couvertes, ex. ["H3", "H4"]. */
    slotNames: z.array(textSchema(10)).max(MAX_SLOT_NAMES_PER_COURSE).optional(),
    week: WeekPatternSchema,
    /** Salle et enseignant propres à ce cours (sinon ceux de la matière). */
    room: textSchema(20).optional(),
    teacherId: IdSchema.optional(),
    /** Changement d'horaire en cours d'année (bornes incluses). */
    validFrom: LocalDateSchema.optional(),
    validTo: LocalDateSchema.optional(),
    /** Origine, pour pouvoir « retirer ce qui vient de Léa ». */
    source: z.enum(["manual", "import", "share"]),
    sourceLabel: textSchema(40).optional(),
  })
  .superRefine((v, ctx) => {
    checkSyncChronology(v, ctx);
    if (v.start >= v.end) ctx.addIssue({ code: "custom", path: ["end"], message: "la fin doit suivre le début" });
    if (v.validFrom !== undefined && v.validTo !== undefined && v.validFrom > v.validTo) {
      ctx.addIssue({ code: "custom", path: ["validTo"], message: "fin de validité avant le début" });
    }
    if (v.slotNames !== undefined && new Set(v.slotNames).size !== v.slotNames.length) {
      ctx.addIssue({ code: "custom", path: ["slotNames"], message: "période en double" });
    }
  });
export type Course = z.infer<typeof CourseSchema>;

/* ---------- Exception d'un jour (cours annulé ou déplacé) ---------- */

export const CourseExceptionSchema = z
  .strictObject({
    ...syncShape,
    courseId: IdSchema,
    date: LocalDateSchema,
    kind: z.enum(["cancelled", "moved"]),
    newRoom: textSchema(20).optional(),
    newStart: LocalTimeSchema.optional(),
    newEnd: LocalTimeSchema.optional(),
    /** Déplacé vers un autre jour, pour cette date seulement (format de sauvegarde 2). */
    newDate: LocalDateSchema.optional(),
    note: textSchema(200).optional(),
  })
  .superRefine((v, ctx) => {
    checkSyncChronology(v, ctx);
    const changes = [v.newRoom, v.newStart, v.newEnd, v.newDate].filter((x) => x !== undefined).length;
    if (v.kind === "cancelled" && changes > 0) {
      ctx.addIssue({ code: "custom", path: ["kind"], message: "un cours annulé n'a ni nouvelle salle ni nouvel horaire" });
    }
    if (v.newDate !== undefined && v.newDate === v.date) {
      ctx.addIssue({ code: "custom", path: ["newDate"], message: "la nouvelle date est la date d'origine" });
    }
    if (v.kind === "moved" && changes === 0) {
      ctx.addIssue({ code: "custom", path: ["kind"], message: "un cours déplacé a une nouvelle salle ou un nouvel horaire" });
    }
    if ((v.newStart === undefined) !== (v.newEnd === undefined)) {
      ctx.addIssue({ code: "custom", path: ["newEnd"], message: "nouvel horaire incomplet (début et fin)" });
    } else if (v.newStart !== undefined && v.newEnd !== undefined && v.newStart >= v.newEnd) {
      ctx.addIssue({ code: "custom", path: ["newEnd"], message: "la fin doit suivre le début" });
    }
  });
export type CourseException = z.infer<typeof CourseExceptionSchema>;
