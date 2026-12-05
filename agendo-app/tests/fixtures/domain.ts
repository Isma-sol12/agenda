/* =========================================================
   Fabriques de données de test pour le domaine

   raw.xxx() : objet brut valide (à modifier pour les tests de refus) ;
   make.xxx() : même objet, validé par son schéma (typé).
   Les identifiants sont des UUID v4 déterministes.
   ========================================================= */
import { AcademicPeriodSchema, AcademicYearSchema, HolidaySchema } from "../../src/domain/schemas/academic";
import { AssessmentSchema } from "../../src/domain/schemas/assessment";
import { CourseExceptionSchema, CourseSchema } from "../../src/domain/schemas/course";
import { GoalSchema, GradeSchema } from "../../src/domain/schemas/grade";
import { HomeworkSchema } from "../../src/domain/schemas/homework";
import { SettingsSchema } from "../../src/domain/schemas/settings";
import { LessonSlotSetSchema, StudentProfileSchema } from "../../src/domain/schemas/student";
import { SubjectSchema, TeacherSchema } from "../../src/domain/schemas/subject";
import { IdSchema, type Id } from "../../src/domain/schemas/common";
import { emptyDataset, type Dataset } from "../../src/domain/dataset";

let counter = 0;
/** UUID v4 déterministe : 00000000-0000-4000-8000-00000000000n. */
export function uuid(n: number = ++counter): Id {
  return IdSchema.parse(`00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`);
}

export const DEVICE = uuid(0xdead);
export const T0 = "2026-08-20T08:00:00.000Z";

type Raw = Record<string, unknown>;
const meta = (): Raw => ({ id: uuid(), createdAt: T0, updatedAt: T0, rev: 1, updatedBy: DEVICE });

export const raw = {
  year: (o: Raw = {}): Raw => ({ ...meta(), label: "2026-2027", start: "2026-08-24", end: "2027-06-25", ...o }),
  period: (o: Raw = {}): Raw => ({ ...meta(), yearId: uuid(), order: 1, start: "2026-08-24", end: "2026-11-27", weight: 100, ...o }),
  holiday: (o: Raw = {}): Raw => ({ ...meta(), label: "Noël", start: "2026-12-21", end: "2027-01-01", source: "manual", ...o }),
  teacher: (o: Raw = {}): Raw => ({ ...meta(), displayName: "M. Rossi", ...o }),
  subject: (o: Raw = {}): Raw => ({ ...meta(), catalogKey: "maths", color: "#7c5cff", icon: "📐", countsInGeneralAverage: true, ...o }),
  course: (o: Raw = {}): Raw => ({
    ...meta(),
    yearId: uuid(),
    subjectId: uuid(),
    weekday: 1,
    start: "08:00",
    end: "08:45",
    week: "AB",
    source: "manual",
    ...o,
  }),
  courseException: (o: Raw = {}): Raw => ({ ...meta(), courseId: uuid(), date: "2026-11-30", kind: "cancelled", ...o }),
  homework: (o: Raw = {}): Raw => ({ ...meta(), subjectId: uuid(), text: "Exercices 4 à 7", dueDate: "2026-12-04", priority: 2, ...o }),
  assessment: (o: Raw = {}): Raw => ({ ...meta(), subjectId: uuid(), kind: "test", date: "2026-12-10", weight: 100, revisionItems: [], ...o }),
  grade: (o: Raw = {}): Raw => ({ ...meta(), subjectId: uuid(), periodId: uuid(), value: 450, weight: 100, date: "2026-10-02", ...o }),
  goal: (o: Raw = {}): Raw => ({ ...meta(), scope: "general", yearId: uuid(), target: 500, ...o }),
  profile: (o: Raw = {}): Raw => ({ ...meta(), firstName: "Bao", cantonKey: "geneve", schoolTypeKey: "college", schoolKey: "andre-chavanne", gradeLevel: 3, ...o }),
  lessonSlotSet: (o: Raw = {}): Raw => ({
    ...meta(),
    schoolKey: "custom",
    slots: [
      { name: "H1", start: "08:00", end: "08:45" },
      { name: "H2", start: "08:50", end: "09:35" },
    ],
    confirmedByUser: true,
    ...o,
  }),
  settings: (o: Raw = {}): Raw => ({ language: "fr", theme: "auto", deviceId: DEVICE, updatedAt: T0, ...o }),
};

export const make = {
  year: (o: Raw = {}) => AcademicYearSchema.parse(raw.year(o)),
  period: (o: Raw = {}) => AcademicPeriodSchema.parse(raw.period(o)),
  holiday: (o: Raw = {}) => HolidaySchema.parse(raw.holiday(o)),
  teacher: (o: Raw = {}) => TeacherSchema.parse(raw.teacher(o)),
  subject: (o: Raw = {}) => SubjectSchema.parse(raw.subject(o)),
  course: (o: Raw = {}) => CourseSchema.parse(raw.course(o)),
  courseException: (o: Raw = {}) => CourseExceptionSchema.parse(raw.courseException(o)),
  homework: (o: Raw = {}) => HomeworkSchema.parse(raw.homework(o)),
  assessment: (o: Raw = {}) => AssessmentSchema.parse(raw.assessment(o)),
  grade: (o: Raw = {}) => GradeSchema.parse(raw.grade(o)),
  goal: (o: Raw = {}) => GoalSchema.parse(raw.goal(o)),
  profile: (o: Raw = {}) => StudentProfileSchema.parse(raw.profile(o)),
  lessonSlotSet: (o: Raw = {}) => LessonSlotSetSchema.parse(raw.lessonSlotSet(o)),
  settings: (o: Raw = {}) => SettingsSchema.parse(raw.settings(o)),
};

/**
 * Jeu de données cohérent : deux années (historique), trois périodes dans
 * l'année en cours (aucun nombre n'est supposé), une matière avec cours,
 * exception, devoir, évaluation, note et objectif.
 */
export function sampleDataset() {
  const oldYear = make.year({ label: "2025-2026", start: "2025-08-25", end: "2026-06-26" });
  const year = make.year();
  const periods = [
    make.period({ yearId: year.id, order: 1, start: "2026-08-24", end: "2026-11-27" }),
    make.period({ yearId: year.id, order: 2, start: "2026-11-30", end: "2027-03-12" }),
    make.period({ yearId: year.id, order: 3, start: "2027-03-15", end: "2027-06-25" }),
  ] as const;
  const oldPeriod = make.period({ yearId: oldYear.id, order: 1, start: "2025-08-25", end: "2026-06-26" });
  const teacher = make.teacher();
  const maths = make.subject({ teacherId: teacher.id });
  const french = make.subject({ catalogKey: "francais", color: "#f472b6", icon: "📖" });
  const course = make.course({ yearId: year.id, subjectId: maths.id, weekday: 1 });
  const exception = make.courseException({ courseId: course.id, date: "2026-11-30" });
  const homework = make.homework({ subjectId: maths.id, courseId: course.id });
  const assessment = make.assessment({ subjectId: maths.id });
  const grade = make.grade({ subjectId: maths.id, periodId: periods[1].id, assessmentId: assessment.id, date: "2026-12-10" });
  const oldGrade = make.grade({ subjectId: maths.id, periodId: oldPeriod.id, date: "2026-03-02" });
  const goal = make.goal({ yearId: year.id });
  const data: Dataset = {
    ...emptyDataset(),
    years: [oldYear, year],
    periods: [oldPeriod, ...periods],
    holidays: [make.holiday()],
    teachers: [teacher],
    subjects: [maths, french],
    courses: [course],
    courseExceptions: [exception],
    homework: [homework],
    assessments: [assessment],
    grades: [grade, oldGrade],
    goals: [goal],
    lessonSlotSets: [make.lessonSlotSet()],
    profile: make.profile(),
    settings: make.settings({ currentYearId: year.id }),
  };
  return { data, oldYear, year, periods, oldPeriod, teacher, maths, french, course, exception, homework, assessment, grade, oldGrade, goal };
}

/** Marque un enregistrement comme supprimé. */
export function deleted<T extends object>(record: T): T {
  return { ...record, deletedAt: "2026-12-01T10:00:00.000Z" };
}

/** Valeur attendue présente dans un test (remplace l'assertion non nulle « ! », interdite par le lint). */
export function must<T>(value: T | undefined | null): T {
  if (value === undefined || value === null) throw new Error("valeur attendue absente");
  return value;
}
