/* Tests de la vérification des relations entre les données */
import { describe, expect, it } from "vitest";
import { deleted, make, sampleDataset, uuid } from "../../tests/fixtures/domain";
import { COLLECTION_NAMES, emptyDataset } from "./dataset";
import { checkIntegrity } from "./relations";
import { addDays, parseLocalDate } from "./dates";

describe("jeu de données", () => {
  it("la liste des collections correspond exactement au jeu de données vide", () => {
    expect([...COLLECTION_NAMES].sort()).toEqual(Object.keys(emptyDataset()).sort());
  });
  it("un jeu vide est cohérent", () => expect(checkIntegrity(emptyDataset())).toEqual([]));
  it("le jeu d'exemple (2 années, 3 périodes, historique) est cohérent", () => {
    expect(checkIntegrity(sampleDataset().data)).toEqual([]);
  });
});

describe("identifiants", () => {
  it("refuse le même identifiant dans une collection", () => {
    const { data, maths } = sampleDataset();
    data.subjects.push({ ...maths });
    expect(checkIntegrity(data)).toContainEqual({ code: "duplicateId", collection: "subjects", id: maths.id });
  });
  it("refuse le même identifiant dans deux collections", () => {
    const { data, maths } = sampleDataset();
    data.teachers.push(make.teacher({ id: maths.id }));
    expect(checkIntegrity(data).map((i) => i.code)).toContain("duplicateId");
  });
});

describe("références vers des éléments inexistants", () => {
  const ghost = uuid(0xbad);
  it.each([
    ["subjects", "teacherId"],
    ["periods", "yearId"],
    ["courses", "yearId"],
    ["courses", "subjectId"],
    ["courses", "teacherId"],
    ["assessments", "subjectId"],
    ["goals", "yearId"],
    ["homework", "subjectId"],
    ["homework", "courseId"],
    ["grades", "subjectId"],
    ["grades", "periodId"],
    ["grades", "assessmentId"],
    ["courseExceptions", "courseId"],
  ] as const)("%s.%s inconnu", (collection, field) => {
    const { data } = sampleDataset();
    const records = data[collection] as unknown as Array<Record<string, unknown>>;
    const target = records[0] as Record<string, unknown>;
    target[field] = ghost;
    expect(checkIntegrity(data)).toContainEqual({ code: "missingReference", collection, id: target.id, field, relatedId: ghost });
  });
  it("goals.subjectId inconnu", () => {
    const { data, year } = sampleDataset();
    const goal = make.goal({ scope: "subject", subjectId: ghost, yearId: year.id });
    data.goals.push(goal);
    expect(checkIntegrity(data)).toContainEqual({ code: "missingReference", collection: "goals", id: goal.id, field: "subjectId", relatedId: ghost });
  });
  it("année affichée inconnue dans les réglages", () => {
    const { data } = sampleDataset();
    data.settings = make.settings({ currentYearId: ghost });
    expect(checkIntegrity(data)).toContainEqual({ code: "missingReference", collection: "settings", id: "settings", field: "currentYearId", relatedId: ghost });
  });
  it("sans réglages, rien n'est vérifié de ce côté", () => {
    const { data } = sampleDataset();
    delete data.settings;
    expect(checkIntegrity(data)).toEqual([]);
  });
});

describe("suppressions et historique", () => {
  it("une donnée active ne peut pas pointer vers un élément supprimé", () => {
    const { data, maths, homework } = sampleDataset();
    data.subjects = data.subjects.map((s) => (s.id === maths.id ? deleted(s) : s));
    expect(checkIntegrity(data)).toContainEqual({ code: "deletedReference", collection: "homework", id: homework.id, field: "subjectId", relatedId: maths.id });
  });
  it("une donnée supprimée n'est plus contrôlée (historique gardé tel quel)", () => {
    const { data } = sampleDataset();
    const orphan = deleted(make.homework({ subjectId: uuid(0xbad) }));
    data.homework.push(orphan);
    expect(checkIntegrity(data)).toEqual([]);
  });
  it("une référence vers une matière ou un enseignant ARCHIVÉ reste valide", () => {
    const { data } = sampleDataset();
    data.subjects = data.subjects.map((s) => ({ ...s, archivedAt: "2026-12-01T10:00:00.000Z" as never }));
    data.teachers = data.teachers.map((t) => ({ ...t, archivedAt: "2026-12-01T10:00:00.000Z" as never }));
    expect(checkIntegrity(data)).toEqual([]);
  });
  it("les notes d'une année passée restent valides", () => {
    const { data, oldGrade } = sampleDataset();
    expect(data.grades).toContainEqual(oldGrade);
    expect(checkIntegrity(data)).toEqual([]);
  });
});

describe("cohérence entre matières", () => {
  it("un devoir ne peut pas citer le cours d'une autre matière", () => {
    const { data, homework, french, course } = sampleDataset();
    data.homework = [{ ...homework, subjectId: french.id }];
    expect(checkIntegrity(data)).toContainEqual({ code: "subjectMismatch", collection: "homework", id: homework.id, field: "courseId", relatedId: course.id });
  });
  it("une note ne peut pas citer l'évaluation d'une autre matière", () => {
    const { data, grade, french, assessment } = sampleDataset();
    data.grades = [{ ...grade, subjectId: french.id }];
    expect(checkIntegrity(data)).toContainEqual({ code: "subjectMismatch", collection: "grades", id: grade.id, field: "assessmentId", relatedId: assessment.id });
  });
  it("une seule note active par évaluation (une note supprimée ne compte pas)", () => {
    const { data, grade, assessment } = sampleDataset();
    const second = make.grade({ subjectId: grade.subjectId, periodId: grade.periodId, assessmentId: assessment.id });
    data.grades.push(deleted(make.grade({ subjectId: grade.subjectId, periodId: grade.periodId, assessmentId: assessment.id })));
    expect(checkIntegrity(data)).toEqual([]);
    data.grades.push(second);
    expect(checkIntegrity(data)).toEqual([
      { code: "multipleGradesForAssessment", collection: "grades", id: second.id, field: "assessmentId", relatedId: grade.id },
    ]);
  });
});

describe("exceptions de cours", () => {
  it("une seule exception par cours et par jour", () => {
    const { data, exception } = sampleDataset();
    const twin = make.courseException({ courseId: exception.courseId, date: exception.date });
    data.courseExceptions.push(twin);
    expect(checkIntegrity(data)).toEqual([{ code: "duplicateCourseException", collection: "courseExceptions", id: twin.id, relatedId: exception.id }]);
  });
  it("la date doit tomber le jour du cours", () => {
    const { data, exception, course } = sampleDataset();
    data.courseExceptions = [{ ...exception, date: make.courseException({ date: "2026-12-01" }).date }]; // mardi
    expect(checkIntegrity(data)).toEqual([
      { code: "exceptionWrongWeekday", collection: "courseExceptions", id: exception.id, field: "date", relatedId: course.id },
    ]);
  });
  it("la date doit être dans la validité du cours", () => {
    const { data, exception, course } = sampleDataset();
    const expected = [{ code: "exceptionOutsideValidity", collection: "courseExceptions", id: exception.id, field: "date", relatedId: course.id }];
    data.courses = [{ ...course, validFrom: parseLocalDate("2026-12-07") }];
    expect(checkIntegrity(data)).toEqual(expected);
    data.courses = [{ ...course, validTo: parseLocalDate("2026-11-29") }];
    expect(checkIntegrity(data)).toEqual(expected);
    data.courses = [{ ...course, validFrom: parseLocalDate("2026-11-30"), validTo: parseLocalDate("2026-11-30") }];
    expect(checkIntegrity(data)).toEqual([]);
  });
  it("cours déplacé vers un autre jour : la nouvelle date doit être dans l'année du cours (samedi et vacances permis)", () => {
    const { data, exception, year } = sampleDataset();
    const moved = (newDate: string) => [{ ...exception, kind: "moved" as const, newDate: parseLocalDate(newDate) }];
    data.courseExceptions = moved("2026-12-05");
    expect(checkIntegrity(data)).toEqual([]);
    data.courseExceptions = moved(year.end);
    expect(checkIntegrity(data)).toEqual([]);
    for (const outside of [addDays(year.end, 1), addDays(year.start, -1)]) {
      data.courseExceptions = moved(outside);
      expect(checkIntegrity(data)).toEqual([{ code: "exceptionNewDateOutsideYear", collection: "courseExceptions", id: exception.id, field: "newDate", relatedId: year.id }]);
    }
    // Année du cours introuvable : déjà signalé comme référence cassée, pas de second signalement
    data.years = data.years.filter((y) => y.id !== year.id);
    expect(checkIntegrity(data).map((i) => i.code)).not.toContain("exceptionNewDateOutsideYear");
  });
});

describe("années et périodes", () => {
  it("deux années ne se chevauchent pas", () => {
    const { data, year } = sampleDataset();
    const overlap = make.year({ start: "2027-06-01", end: "2028-06-30" });
    data.years.push(overlap);
    expect(checkIntegrity(data)).toEqual([{ code: "yearsOverlap", collection: "years", id: overlap.id, relatedId: year.id }]);
  });
  it("une période reste dans son année", () => {
    const { data, year, periods } = sampleDataset();
    const p = periods[2];
    data.periods = data.periods.map((x) => (x.id === p.id ? { ...x, end: make.period({ end: "2027-07-10" }).end } : x));
    expect(checkIntegrity(data)).toEqual([{ code: "periodOutsideYear", collection: "periods", id: p.id, relatedId: year.id }]);
    data.periods = data.periods.map((x) => (x.id === periods[0].id ? { ...x, start: make.period({ start: "2026-08-01" }).start } : x));
    expect(checkIntegrity(data).map((i) => i.code)).toEqual(["periodOutsideYear", "periodOutsideYear"]);
  });
  it("deux périodes d'une même année ne se chevauchent pas", () => {
    const { data, periods } = sampleDataset();
    data.periods = data.periods.map((x) => (x.id === periods[1].id ? { ...x, start: periods[0].end } : x));
    expect(checkIntegrity(data)).toEqual([{ code: "periodsOverlap", collection: "periods", id: periods[1].id, relatedId: periods[0].id }]);
  });
  it("deux périodes d'années différentes peuvent avoir le même numéro", () => {
    const { data, oldPeriod, periods } = sampleDataset();
    expect(oldPeriod.order).toBe(periods[0].order);
    expect(checkIntegrity(data)).toEqual([]);
  });
  it("numéros uniques dans une année", () => {
    const { data, periods } = sampleDataset();
    data.periods = data.periods.map((x) => (x.id === periods[2].id ? { ...x, order: 2 } : x));
    expect(checkIntegrity(data)).toEqual([{ code: "duplicatePeriodOrder", collection: "periods", id: periods[2].id, field: "order", relatedId: periods[1].id }]);
  });
  it("les numéros suivent l'ordre des dates (les trous sont permis)", () => {
    const { data, periods } = sampleDataset();
    data.periods = data.periods.map((x) => (x.id === periods[2].id ? { ...x, order: 9 } : x));
    expect(checkIntegrity(data)).toEqual([]);
    data.periods = data.periods.map((x) => (x.id === periods[0].id ? { ...x, order: 4 } : x));
    expect(checkIntegrity(data)).toEqual([
      { code: "periodOrderMismatch", collection: "periods", id: periods[1].id, field: "order", relatedId: periods[0].id },
    ]);
  });
  it("une année peut avoir une seule période, ou beaucoup", () => {
    const { data, year, periods } = sampleDataset();
    data.grades = [];
    data.periods = data.periods.filter((p) => p.yearId !== year.id);
    data.periods.push(make.period({ yearId: year.id, order: 1, start: year.start, end: year.end }));
    expect(checkIntegrity(data)).toEqual([]);
    data.periods = data.periods.filter((p) => p.yearId !== year.id);
    // 40 périodes d'une semaine : aucun maximum métier
    for (let i = 0; i < 40; i += 1) {
      const start = new Date(Date.UTC(2026, 7, 24 + 7 * i)).toISOString().slice(0, 10);
      const end = new Date(Date.UTC(2026, 7, 28 + 7 * i)).toISOString().slice(0, 10);
      data.periods.push(make.period({ yearId: year.id, order: i + 1, start, end }));
    }
    expect(periods.length).toBe(3);
    expect(checkIntegrity(data)).toEqual([]);
  });
});

describe("objectifs", () => {
  it("un seul objectif actif par cible et par année", () => {
    const { data, goal, year, oldYear, maths } = sampleDataset();
    data.goals.push(make.goal({ yearId: oldYear.id }), make.goal({ scope: "subject", subjectId: maths.id, yearId: year.id }));
    expect(checkIntegrity(data)).toEqual([]);
    const twin = make.goal({ yearId: year.id, target: 550 });
    data.goals.push(twin);
    expect(checkIntegrity(data)).toEqual([{ code: "duplicateGoal", collection: "goals", id: twin.id, relatedId: goal.id }]);
  });
});
