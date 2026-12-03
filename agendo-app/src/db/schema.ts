/* =========================================================
   Tables de la base locale et schémas Zod associés

   - Tables « synchronisables » : une par collection du domaine, plus
     le profil. Elles portent les champs de suivi (id, updatedAt, rev,
     updatedBy, deletedAt) et sont validées à chaque lecture/écriture.
   - Tables techniques : meta (identifiant d'appareil, horloge),
     settings (réglages de CET appareil), deletionLog (journal des
     suppressions), quarantine (données illisibles mises de côté),
     snapshots (copies avant migration).
   ========================================================= */
import type { z } from "zod";
import { COLLECTION_NAMES, type CollectionName } from "../domain/dataset";
import { AcademicPeriodSchema, AcademicYearSchema, HolidaySchema } from "../domain/schemas/academic";
import { AssessmentSchema } from "../domain/schemas/assessment";
import { CourseExceptionSchema, CourseSchema } from "../domain/schemas/course";
import { GoalSchema, GradeSchema } from "../domain/schemas/grade";
import { HomeworkSchema } from "../domain/schemas/homework";
import { LessonSlotSetSchema, StudentProfileSchema } from "../domain/schemas/student";
import { SubjectSchema, TeacherSchema } from "../domain/schemas/subject";

export const DEFAULT_DB_NAME = "agendo";

/** Tables qui portent les champs de synchronisation. */
export type SyncedTableName = CollectionName | "profile";
export const SYNCED_TABLE_NAMES: readonly SyncedTableName[] = [...COLLECTION_NAMES, "profile"];

/** Schéma de validation de chaque table synchronisable. */
export const TABLE_SCHEMAS: Record<SyncedTableName, z.ZodType> = {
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
  profile: StudentProfileSchema,
};

/** Enregistrement tel que stocké : validé seulement à la lecture. */
export type StoredRecord = Record<string, unknown> & { id: string };

/** Ligne de la table meta. */
export interface MetaRow {
  key: "deviceId" | "installedAt" | "clock";
  value: string;
}

/** Ligne unique des réglages (clé « current »). */
export interface SettingsRow {
  key: "current";
  value: unknown;
}

/** Entrée du journal des suppressions. */
export interface DeletionLogEntry {
  id: string;
  /** Opérations faites ensemble (une suppression en cascade, une restauration…). */
  batchId: string;
  kind: "softDelete" | "detach" | "restore" | "purge";
  collection: SyncedTableName;
  recordId: string;
  /** Enregistrement à l'origine de l'opération (cible de la suppression). */
  rootId: string;
  /** Champ vidé (pour « detach »). */
  field?: string;
  at: string;
}

/** Donnée illisible mise de côté au démarrage (jamais effacée automatiquement). */
export interface QuarantineEntry {
  id: string;
  table: string;
  /** Contenu d'origine, tel quel. */
  raw: unknown;
  reason: string;
  at: string;
}

/** Copie complète des tables, prise avant une migration. */
export interface SnapshotEntry {
  id: string;
  createdAt: string;
  fromVersion: number;
  toVersion: number;
  tables: Record<string, unknown[]>;
}
