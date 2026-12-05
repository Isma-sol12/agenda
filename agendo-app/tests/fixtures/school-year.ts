/* =========================================================
   Année scolaire réaliste, créée par les VRAIS dépôts (étape 3.2)

   Premier lancement complet (Collège de Genève, deux périodes, trois
   matières), puis un enseignant, des cours (semaines A et B), un cours
   annulé, des devoirs (dont un rattaché à un cours et un à la corbeille),
   une évaluation, des notes dans chaque période, des vacances et un
   objectif. Sert à vérifier qu'une sauvegarde restaure TOUTES les
   relations : matière ↔ cours ↔ devoir, période ↔ note, évaluation ↔ note.
   ========================================================= */
import type { ReadyDatabase } from "../../src/db/open";
import type { Color, Icon, LocalDate, Timestamp } from "../../src/domain/schemas/common";
import { completeSetup, type SetupDraft } from "../../src/features/setup/save";
import { draftOf } from "./db";
import { make } from "./domain";

const d = (s: string) => s as LocalDate;

export const SCHOOL_YEAR_DRAFT: SetupDraft = {
  firstName: "Léa",
  school: { cantonKey: "geneve", schoolTypeKey: "geneve-college", schoolKey: "andre-chavanne", gradeLevel: 1 },
  year: {
    label: "2026-2027",
    start: d("2026-08-24"),
    end: d("2027-06-25"),
    periods: [
      { start: d("2026-08-24"), end: d("2027-01-29") },
      { start: d("2027-02-01"), end: d("2027-06-25") },
    ],
  },
  subjects: [
    { catalogKey: "maths", color: "#22D3EE" as Color, icon: "📐" as Icon },
    { catalogKey: "francais", color: "#F472B6" as Color, icon: "📖" as Icon },
    { catalogKey: "anglais", color: "#60A5FA" as Color, icon: "🇬🇧" as Icon },
  ],
};

/** Remplit la base ; renvoie les identifiants utiles aux vérifications. */
export async function fillSchoolYear(db: ReadyDatabase, now = "2026-09-01T08:00:00.000Z" as Timestamp) {
  await completeSetup(db, SCHOOL_YEAR_DRAFT, now);
  const r = db.repositories;
  const [year] = await r.years.listChronological();
  if (year === undefined) throw new Error("année absente");
  const periods = await r.periods.listByYear(year.id);
  const subjects = await r.subjects.list();
  const byKey = (key: string) => {
    const subject = subjects.find((s) => s.catalogKey === key);
    if (subject === undefined) throw new Error(`matière ${key} absente`);
    return subject;
  };
  const [p1, p2] = periods;
  if (p1 === undefined || p2 === undefined) throw new Error("périodes absentes");
  const maths = byKey("maths");
  const french = byKey("francais");
  const english = byKey("anglais");

  const teacher = await r.teachers.create(draftOf(make.teacher({ displayName: "Mme Keller" })));
  const mathsCourse = await r.courses.create(draftOf(make.course({ yearId: year.id, subjectId: maths.id, teacherId: teacher.id, weekday: 1, start: "08:00", end: "08:45", week: "A", room: "B204" })));
  const frenchCourse = await r.courses.create(draftOf(make.course({ yearId: year.id, subjectId: french.id, weekday: 2, start: "10:15", end: "11:00", week: "B" })));
  const cancelled = await r.courseExceptions.create(draftOf(make.courseException({ courseId: mathsCourse.id, date: "2026-11-30", kind: "cancelled" })));
  const linkedHomework = await r.homework.create(draftOf(make.homework({ subjectId: maths.id, courseId: mathsCourse.id, text: "Exercices 4 à 7 p. 52", dueDate: "2026-12-07" })));
  const frenchHomework = await r.homework.create(draftOf(make.homework({ subjectId: french.id, text: "Lire le chapitre 3", dueDate: "2026-12-08", priority: 1 })));
  const trashedHomework = await r.homework.create(draftOf(make.homework({ subjectId: english.id, text: "Vocabulaire unité 2", dueDate: "2026-12-09" })));
  await r.homework.remove(trashedHomework.id);
  const test = await r.assessments.create(draftOf(make.assessment({ subjectId: maths.id, kind: "test", date: "2026-12-10" })));
  const grades = [
    await r.grades.create(draftOf(make.grade({ subjectId: maths.id, periodId: p1.id, assessmentId: test.id, value: 525, weight: 100, date: "2026-12-10" }))),
    await r.grades.create(draftOf(make.grade({ subjectId: maths.id, periodId: p2.id, value: 450, weight: 200, date: "2027-03-02" }))),
    await r.grades.create(draftOf(make.grade({ subjectId: french.id, periodId: p1.id, value: 500, weight: 100, date: "2026-10-02" }))),
  ];
  const holiday = await r.holidays.create(draftOf(make.holiday({ label: "Vacances de Noël", start: "2026-12-21", end: "2027-01-01" })));
  const goal = await r.goals.create(draftOf(make.goal({ yearId: year.id, target: 500 })));
  return { year, p1, p2, maths, french, english, teacher, mathsCourse, frenchCourse, cancelled, linkedHomework, frenchHomework, trashedHomework, test, grades, holiday, goal };
}
