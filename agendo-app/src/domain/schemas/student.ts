/* =========================================================
   Profil de l'élève et horaires des périodes de la journée

   Le canton, le type d'école et l'établissement sont des clés de
   fichiers de profils (étape 2.4) : aucune liste n'est figée ici.
   ========================================================= */
import { z } from "zod";
import { KeySchema, LocalTimeSchema, TimestampSchema, textSchema } from "./common";
import { checkSyncChronology, syncShape } from "./sync";
import { findOverlaps } from "../times";

/** Borne technique (sécurité à l'import). */
export const MAX_LESSON_SLOTS = 30;
/** Borne technique du degré (aucun nombre d'années d'études n'est supposé). */
export const MAX_GRADE_LEVEL = 20;

/* ---------- Profil ---------- */

export const StudentProfileSchema = z
  .strictObject({
    ...syncShape,
    /** Facultatif (étape 3.1) : l'élève peut ne pas donner son prénom. */
    firstName: textSchema(30).optional(),
    /** Clé du profil de canton (ou « other »). */
    cantonKey: KeySchema,
    /** Clé du profil de type d'école (ou « other »). */
    schoolTypeKey: KeySchema,
    /** Clé de l'établissement ; absente = « pas dans la liste ». */
    schoolKey: KeySchema.optional(),
    /** Nom saisi si l'établissement n'est pas dans la liste. */
    customSchoolName: textSchema(60).optional(),
    /** Degré (1re, 2e…). */
    gradeLevel: z.number().int().min(1).max(MAX_GRADE_LEVEL),
    onboardingDoneAt: TimestampSchema.optional(),
  })
  .superRefine((v, ctx) => {
    checkSyncChronology(v, ctx);
    if (v.schoolKey === undefined && v.customSchoolName === undefined) {
      ctx.addIssue({ code: "custom", path: ["customSchoolName"], message: "établissement de la liste ou nom saisi obligatoire" });
    }
  });
export type StudentProfile = z.infer<typeof StudentProfileSchema>;

/* ---------- Horaires des périodes de la journée (H1, H2…) ---------- */

export const LessonSlotSchema = z.strictObject({
  /** Ex. « H1 ». */
  name: textSchema(10),
  start: LocalTimeSchema,
  end: LocalTimeSchema,
});
export type LessonSlot = z.infer<typeof LessonSlotSchema>;

/**
 * Horaires de l'établissement modifiés ou confirmés par l'élève.
 * Les horaires non modifiés restent lus depuis le profil, sans être copiés.
 */
export const LessonSlotSetSchema = z
  .strictObject({
    ...syncShape,
    /** Clé de l'établissement, ou « custom » pour un horaire saisi entièrement. */
    schoolKey: KeySchema,
    slots: z.array(LessonSlotSchema).min(1).max(MAX_LESSON_SLOTS),
    confirmedByUser: z.boolean(),
  })
  .superRefine((v, ctx) => {
    checkSyncChronology(v, ctx);
    v.slots.forEach((slot, i) => {
      if (slot.start >= slot.end) ctx.addIssue({ code: "custom", path: ["slots", i, "end"], message: "la fin doit suivre le début" });
    });
    const names = v.slots.map((slot) => slot.name);
    if (new Set(names).size !== names.length) {
      ctx.addIssue({ code: "custom", path: ["slots"], message: "nom de période en double" });
    }
    for (const [i, j] of findOverlaps(v.slots.filter((s) => s.start < s.end))) {
      ctx.addIssue({ code: "custom", path: ["slots"], message: `périodes ${i + 1} et ${j + 1} superposées` });
    }
  });
export type LessonSlotSet = z.infer<typeof LessonSlotSetSchema>;
