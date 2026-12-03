/* =========================================================
   Format des sauvegardes Agendo (fichier JSON exporté)

   - Le fichier porte son propre numéro de format (formatVersion),
     distinct de la version de la base : un ancien fichier passe par
     les migrations de format avant d'être validé.
   - TOUT est revalidé à l'import : chaque enregistrement par son
     schéma (objets stricts : un champ inconnu fait refuser le
     fichier), avec des limites de taille contre les fichiers piégés.
   - Les éléments supprimés (corbeille) et le journal des suppressions
     sont inclus : une restauration rend exactement l'état sauvegardé,
     y compris ce qui pouvait encore être restauré.
   - Les réglages sont inclus (langue, thème, semaine A, règles
     personnelles…) ; l'identifiant d'appareil, lui, n'est jamais repris.
   ========================================================= */
import { z } from "zod";
import { COLLECTION_NAMES, type CollectionName, type CollectionTypes } from "../dataset";
import { AcademicPeriodSchema, AcademicYearSchema, HolidaySchema } from "./academic";
import { AssessmentSchema } from "./assessment";
import { IdSchema, TimestampSchema } from "./common";
import { CourseExceptionSchema, CourseSchema } from "./course";
import { GoalSchema, GradeSchema } from "./grade";
import { HomeworkSchema } from "./homework";
import { SettingsSchema, type Settings } from "./settings";
import { LessonSlotSetSchema, StudentProfileSchema, type StudentProfile } from "./student";
import { SubjectSchema, TeacherSchema } from "./subject";

/**
 * Format actuel des fichiers de sauvegarde.
 * - 1 : lot 2 et étapes 3.0 à 3.3 ;
 * - 2 (étape 3.3, compléments) : cours déplacé vers un autre jour
 *   (`courseExceptions[].newDate`) et corrections datées des semaines A/B
 *   (`settings.weekLetterCorrections`). Un fichier 1 est toujours lu
 *   (migration 1 → 2, stricte) ; une version plus ancienne d'Agendo refuse
 *   un fichier 2 avec un message explicite (« version plus récente »),
 *   jamais en silence.
 */
export const BACKUP_FORMAT = "agendo-backup";
export const BACKUP_FORMAT_VERSION = 2;

/** Limites techniques contre les fichiers piégés (bien au-delà d'un usage réel). */
export const MAX_RECORDS_PER_COLLECTION = 20_000;
export const MAX_PROFILES = 20;
export const MAX_DELETION_LOG = 100_000;

/** Schéma de chaque collection du domaine. */
export const COLLECTION_SCHEMAS: Record<CollectionName, z.ZodType> = {
  years: AcademicYearSchema,
  periods: AcademicPeriodSchema,
  holidays: HolidaySchema,
  teachers: TeacherSchema,
  subjects: SubjectSchema,
  courses: CourseSchema,
  courseExceptions: CourseExceptionSchema,
  homework: HomeworkSchema,
  assessments: AssessmentSchema,
  grades: GradeSchema,
  goals: GoalSchema,
  lessonSlotSets: LessonSlotSetSchema,
};

/** Tables qui portent les champs de suivi : les collections, plus le profil. */
export const SYNCED_COLLECTIONS = [...COLLECTION_NAMES, "profile"] as const;

/** Entrée du journal des suppressions (aussi utilisée par la base). */
export const DeletionLogEntrySchema = z.strictObject({
  id: IdSchema,
  /** Opérations faites ensemble (une suppression en cascade, une restauration…). */
  batchId: IdSchema,
  kind: z.enum(["softDelete", "detach", "restore", "purge"]),
  collection: z.enum(SYNCED_COLLECTIONS),
  recordId: IdSchema,
  /** Enregistrement à l'origine de l'opération. */
  rootId: IdSchema,
  /** Champ vidé (pour « detach »). */
  field: z.string().min(1).max(64).optional(),
  at: TimestampSchema,
});
/** Entrée du journal, telle que stockée (le schéma ci-dessus la valide à l'import). */
export interface DeletionLogEntryRecord {
  id: string;
  batchId: string;
  kind: "softDelete" | "detach" | "restore" | "purge";
  collection: (typeof SYNCED_COLLECTIONS)[number];
  recordId: string;
  rootId: string;
  field?: string | undefined;
  at: string;
}

const collectionsShape = Object.fromEntries(COLLECTION_NAMES.map((name) => [name, z.array(COLLECTION_SCHEMAS[name]).max(MAX_RECORDS_PER_COLLECTION)])) as {
  [K in CollectionName]: z.ZodArray<z.ZodType>;
};

/** Contenu d'une sauvegarde : toutes les données de l'élève. */
export const BackupContentSchema = z
  .strictObject({
    ...collectionsShape,
    /** Profils, supprimés compris ; au plus un profil actif. */
    profile: z.array(StudentProfileSchema).max(MAX_PROFILES),
    settings: SettingsSchema.optional(),
    deletionLog: z.array(DeletionLogEntrySchema).max(MAX_DELETION_LOG),
  })
  .superRefine((content, ctx) => {
    const live = content.profile.filter((p) => p.deletedAt === undefined);
    if (live.length > 1) ctx.addIssue({ code: "custom", path: ["profile"], message: "plusieurs profils actifs" });
  });

/** Fichier de sauvegarde complet. */
export const BackupFileSchema = z.strictObject({
  format: z.literal(BACKUP_FORMAT),
  formatVersion: z.literal(BACKUP_FORMAT_VERSION),
  exportedAt: TimestampSchema,
  content: BackupContentSchema,
});

/** Contenu validé (les schémas des collections sont regroupés dans une table : on redonne leurs types). */
export type BackupContent = { [K in CollectionName]: Array<CollectionTypes[K]> } & {
  profile: StudentProfile[];
  settings?: Settings;
  deletionLog: DeletionLogEntryRecord[];
};
export type BackupFile = Omit<z.infer<typeof BackupFileSchema>, "content"> & { content: BackupContent };
