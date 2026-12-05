/* Requêtes métier sur les données réellement écrites dans la base (Dexie + IndexedDB de test) */
import { describe, expect, it } from "vitest";
import { draftOf, openReady, testEnv } from "../../../tests/fixtures/db";
import { make } from "../../../tests/fixtures/domain";
import type { LocalDate, LocalTime } from "../../domain/schemas/common";
import { toInteger, type Fraction } from "../../engine/grades/fraction";
import { loadCatalog } from "../../profiles/catalog";
import { resolveEffectiveRules } from "../../profiles/grading";
import { daySchedule, homeworkByDueDate, nextCourse, yearAverages } from "./index";

const college = resolveEffectiveRules(loadCatalog().grading.get("geneve-college"), undefined);

describe("de la base aux requêtes", () => {
  it("écrire par les dépôts, relire en une transaction, interroger ; puis supprimer et restaurer", async () => {
    const env = testEnv();
    const app = await openReady(env);
    const repos = app.repositories;
    const year = await repos.years.create(draftOf(make.year({ start: "2026-08-24", end: "2027-06-25" })));
    const p1 = await repos.periods.create(draftOf(make.period({ yearId: year.id, order: 1, start: "2026-08-24", end: "2027-01-22" })));
    const maths = await repos.subjects.create(draftOf(make.subject()));
    const course = await repos.courses.create(draftOf(make.course({ yearId: year.id, subjectId: maths.id, weekday: 1, start: "08:15", end: "09:00" })));
    const homework = await repos.homework.create(draftOf(make.homework({ subjectId: maths.id, courseId: course.id, dueDate: "2026-09-07" })));
    await repos.grades.create(draftOf(make.grade({ subjectId: maths.id, periodId: p1.id, value: 400 })));
    await repos.grades.create(draftOf(make.grade({ subjectId: maths.id, periodId: p1.id, value: 450 })));

    let data = await app.readDataset();
    expect(daySchedule(data, "2026-09-07" as LocalDate)).toMatchObject({ kind: "school", courses: [{ course: { id: course.id } }] });
    expect(nextCourse(data, maths.id, { date: "2026-09-01" as LocalDate, time: "12:00" as LocalTime })?.date).toBe("2026-09-07");
    expect(homeworkByDueDate(data, "2026-09-07" as LocalDate)).toMatchObject([{ kind: "today", items: [{ homework: { id: homework.id } }] }]);
    const averages = yearAverages(data, year.id, college);
    if (averages.status !== "ok") throw new Error(averages.status);
    expect(toInteger(averages.subjects[0]?.periods[0]?.rounded as Fraction)).toBe(430);

    // Suppression du cours : il disparaît de l'horaire ; le devoir reste, détaché
    await repos.courses.remove(course.id);
    data = await app.readDataset();
    expect(daySchedule(data, "2026-09-07" as LocalDate)).toMatchObject({ kind: "school", courses: [] });
    expect(homeworkByDueDate(data, "2026-09-07" as LocalDate)[0]?.items[0]?.homework.courseId).toBeUndefined();

    // Restauration du cours : de retour dans l'horaire ; le devoir, resté intact, retrouve son cours (étape 3.4.4, D14)
    await repos.courses.restore(course.id);
    data = await app.readDataset();
    expect(daySchedule(data, "2026-09-07" as LocalDate)).toMatchObject({ kind: "school", courses: [{ course: { id: course.id } }] });
    expect(homeworkByDueDate(data, "2026-09-07" as LocalDate)[0]?.items[0]?.homework.courseId).toBe(course.id);

    // Persistance : même résultat après fermeture et réouverture
    app.close();
    const reopened = await openReady(env);
    expect(await reopened.readDataset()).toEqual(data);
    reopened.close();
  });
});
