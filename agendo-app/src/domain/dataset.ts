/* =========================================================
   Jeu de données complet de l'élève

   C'est la forme commune à la vérification des relations, à la
   planification des suppressions, et plus tard à la sauvegarde et
   à la base de données.
   ========================================================= */
import type { AcademicPeriod, AcademicYear, Holiday } from "./schemas/academic";
import type { Assessment } from "./schemas/assessment";
import type { Course, CourseException } from "./schemas/course";
import type { Goal, Grade } from "./schemas/grade";
import type { Homework } from "./schemas/homework";
import type { Settings } from "./schemas/settings";
import type { LessonSlotSet, StudentProfile } from "./schemas/student";
import type { Subject, Teacher } from "./schemas/subject";
import type { Id } from "./schemas/common";

/** Type des enregistrements de chaque collection. */
export interface CollectionTypes {
  years: AcademicYear;
  periods: AcademicPeriod;
  holidays: Holiday;
  teachers: Teacher;
  subjects: Subject;
  courses: Course;
  courseExceptions: CourseException;
  homework: Homework;
  assessments: Assessment;
  grades: Grade;
  goals: Goal;
  lessonSlotSets: LessonSlotSet;
}

export type CollectionName = keyof CollectionTypes;

/** Liste fixe des collections, dans l'ordre des dépendances (parents d'abord). */
export const COLLECTION_NAMES = [
  "years",
  "periods",
  "holidays",
  "teachers",
  "subjects",
  "courses",
  "courseExceptions",
  "homework",
  "assessments",
  "grades",
  "goals",
  "lessonSlotSets",
] as const satisfies readonly CollectionName[];

export type Dataset = { [K in CollectionName]: Array<CollectionTypes[K]> } & {
  profile?: StudentProfile;
  settings?: Settings;
};

/** Référence vers un enregistrement précis. */
export interface RecordRef {
  collection: CollectionName;
  id: Id;
}

/** Jeu de données vide. */
export function emptyDataset(): Dataset {
  return {
    years: [],
    periods: [],
    holidays: [],
    teachers: [],
    subjects: [],
    courses: [],
    courseExceptions: [],
    homework: [],
    assessments: [],
    grades: [],
    goals: [],
    lessonSlotSets: [],
  };
}
