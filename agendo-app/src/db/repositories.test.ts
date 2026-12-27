/* Tests des dépôts : validation avant écriture, intégrité, révisions, lectures par index */
import { describe, expect, it } from "vitest";
import { draftOf, openReady, seed, testEnv } from "../../tests/fixtures/db";
import { make, sampleDataset, uuid } from "../../tests/fixtures/domain";
import { RepositoryError } from "./errors";
import type { Id } from "../domain/schemas/common";

async function setup() {
  const env = testEnv();
  const app = await openReady(env);
  return { env, app, repos: app.repositories };
}

/** Attend une RepositoryError d'un code précis. */
async function expectCode(promise: Promise<unknown>, code: RepositoryError["code"]) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(RepositoryError);
  expect((error as RepositoryError).code).toBe(code);
  return error as RepositoryError;
}

describe("création", () => {
  it("remplit les champs de suivi : UUID, horodatages, révision 1, appareil", async () => {
    const { app, repos } = await setup();
    const year = await repos.years.create(draftOf(make.year()));
    expect(year).toMatchObject({ rev: 1, updatedBy: app.ctx.deviceId, createdAt: "2026-09-01T08:00:00.000Z", updatedAt: "2026-09-01T08:00:00.000Z" });
    expect(year.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(await repos.years.get(year.id)).toEqual(year);
    expect(await repos.years.list()).toEqual([year]);
  });
  it("identifiant fourni (import) ; refusé s'il est déjà utilisé", async () => {
    const { repos } = await setup();
    const id = uuid(500);
    expect((await repos.teachers.create(draftOf(make.teacher()), { id })).id).toBe(id);
    await expectCode(repos.teachers.create(draftOf(make.teacher()), { id }), "integrity");
    // Même identifiant dans une AUTRE collection : refusé aussi (identifiants uniques partout)
    await expectCode(repos.years.create(draftOf(make.year()), { id }), "integrity");
  });
  it("validation Zod AVANT l'écriture : rien n'est écrit si l'objet est invalide", async () => {
    const { repos } = await setup();
    const bad = { ...draftOf(make.subject()), color: "red;background:url(x)" };
    const error = await expectCode(repos.subjects.create(bad as never), "validation");
    expect(Array.isArray(error.details)).toBe(true);
    await expectCode(repos.subjects.create({ ...draftOf(make.subject()), unknownField: 1 } as never), "validation");
    expect(await repos.subjects.listIncludingDeleted()).toEqual([]);
  });
  it("les champs de suivi ne peuvent pas être fournis par l'appelant", async () => {
    const { repos } = await setup();
    const error = await expectCode(repos.years.create({ ...draftOf(make.year()), rev: 99, deletedAt: "2026-01-01T00:00:00.000Z" } as never), "validation");
    expect(error.details).toEqual(["rev", "deletedAt"]);
  });
  it("référence vers un élément inexistant : refusée (intégrité)", async () => {
    const { repos } = await setup();
    const error = await expectCode(repos.periods.create(draftOf(make.period({ yearId: uuid(999) }))), "integrity");
    expect(error.details).toEqual([expect.objectContaining({ code: "missingReference", field: "yearId" })]);
    expect(await repos.periods.listIncludingDeleted()).toEqual([]);
  });
});

describe("modification", () => {
  it("révision +1, horodatage, et effacement d'un champ facultatif avec undefined", async () => {
    const { env, repos } = await setup();
    const teacher = await repos.teachers.create(draftOf(make.teacher()));
    const subject = await repos.subjects.create({ ...draftOf(make.subject()), teacherId: teacher.id, room: "B12" });
    env.clock.advance(60_000);
    const updated = await repos.subjects.update(subject.id, { room: undefined, customName: "Maths renforcées" });
    expect(updated).toMatchObject({ rev: 2, createdAt: subject.createdAt, updatedAt: "2026-09-01T08:01:00.000Z", customName: "Maths renforcées" });
    expect("room" in updated).toBe(false);
    expect(await repos.subjects.get(subject.id)).toEqual(updated);
  });
  it("sans changement réel, rien n'est écrit (pas de nouvelle révision)", async () => {
    const { repos } = await setup();
    const year = await repos.years.create(draftOf(make.year()));
    expect(await repos.years.update(year.id, { label: year.label })).toEqual(year);
  });
  it("révision attendue différente : conflit, la modification d'un autre écran n'est pas écrasée", async () => {
    const { repos } = await setup();
    const year = await repos.years.create(draftOf(make.year()));
    await repos.years.update(year.id, { label: "2026-27" }, { expectedRev: 1 });
    const error = await expectCode(repos.years.update(year.id, { label: "Écrasé" }, { expectedRev: 1 }), "conflict");
    expect(error.details).toEqual({ expected: 1, actual: 2 });
    expect((await repos.years.get(year.id))?.label).toBe("2026-27");
  });
  it("introuvable, supprimé, invalide, champs de suivi, incohérence : refusés", async () => {
    const { repos } = await setup();
    await expectCode(repos.years.update(uuid(404), { label: "x" }), "notFound");
    const year = await repos.years.create(draftOf(make.year()));
    await expectCode(repos.years.update(year.id, { end: "2020-01-01" } as never), "validation");
    await expectCode(repos.years.update(year.id, { rev: 5 } as never), "validation");
    await repos.years.create(draftOf(make.year({ label: "Suivante", start: "2027-08-23", end: "2028-06-30" })));
    await expectCode(repos.years.update(year.id, { end: "2027-09-01" } as never), "integrity"); // chevauche l'année suivante
    await repos.years.remove(year.id);
    await expectCode(repos.years.update(year.id, { label: "x" }), "deleted");
  });
  it("des incohérences ANCIENNES ne bloquent pas les modifications sans rapport", async () => {
    const { app, repos } = await setup();
    const { data, maths } = sampleDataset();
    data.homework.push(make.homework({ subjectId: uuid(4040) })); // ancienne donnée cassée
    await seed(app.ctx.db, data);
    expect((await repos.subjects.update(maths.id, { room: "A1" })).room).toBe("A1");
  });
});

describe("lectures", () => {
  it("un enregistrement illisible n'est jamais transmis", async () => {
    const { app, repos } = await setup();
    const year = await repos.years.create(draftOf(make.year()));
    await app.ctx.db.years.put({ ...year, id: uuid(77), label: "" });
    expect(await repos.years.listIncludingDeleted()).toEqual([year]);
    expect(await repos.years.get(uuid(77))).toBeUndefined();
  });
  it("lectures par index de chaque dépôt (enregistrements actifs seulement)", async () => {
    const { app, repos } = await setup();
    const s = sampleDataset();
    await seed(app.ctx.db, s.data);
    expect((await repos.years.listChronological()).map((y) => y.id)).toEqual([s.oldYear.id, s.year.id]);
    expect((await repos.periods.listByYear(s.year.id)).map((p) => p.order)).toEqual([1, 2, 3]);
    expect(await repos.holidays.listChronological()).toHaveLength(1);
    expect((await repos.subjects.listByCatalogKey("maths")).map((x) => x.id)).toEqual([s.maths.id]);
    expect((await repos.courses.listByYear(s.year.id)).map((c) => c.id)).toEqual([s.course.id]);
    expect((await repos.courses.listBySubject(s.maths.id)).map((c) => c.id)).toEqual([s.course.id]);
    expect((await repos.courseExceptions.listByCourse(s.course.id)).map((e) => e.id)).toEqual([s.exception.id]);
    expect((await repos.homework.listBySubject(s.maths.id)).map((h) => h.id)).toEqual([s.homework.id]);
    expect((await repos.assessments.listBySubject(s.maths.id)).map((a) => a.id)).toEqual([s.assessment.id]);
    expect((await repos.grades.listBySubjectAndPeriod(s.maths.id, s.periods[1].id)).map((g) => g.id)).toEqual([s.grade.id]);
    expect((await repos.grades.listByPeriod(s.oldPeriod.id)).map((g) => g.id)).toEqual([s.oldGrade.id]);
    expect((await repos.goals.listByYear(s.year.id)).map((g) => g.id)).toEqual([s.goal.id]);
    expect(await repos.lessonSlotSets.listBySchool("custom")).toHaveLength(1);
  });
  it("tri des cours par jour puis par heure, des années, des vacances et des exceptions", async () => {
    const { repos } = await setup();
    const y1 = await repos.years.create(draftOf(make.year({ label: "B", start: "2027-08-23", end: "2028-06-30" })));
    const y0 = await repos.years.create(draftOf(make.year()));
    expect((await repos.years.listChronological()).map((y) => y.id)).toEqual([y0.id, y1.id]);
    const subject = await repos.subjects.create(draftOf(make.subject()));
    const c = (weekday: number, start: string, end: string) => repos.courses.create(draftOf(make.course({ yearId: y0.id, subjectId: subject.id, weekday, start, end })));
    const tue = await c(2, "08:00", "08:45");
    const monLate = await c(1, "10:00", "10:45");
    const monEarly = await c(1, "08:00", "08:45");
    expect((await repos.courses.listByYear(y0.id)).map((x) => x.id)).toEqual([monEarly.id, monLate.id, tue.id]);
    const h2 = await repos.holidays.create(draftOf(make.holiday({ start: "2027-02-15", end: "2027-02-19" })));
    const h1 = await repos.holidays.create(draftOf(make.holiday()));
    expect((await repos.holidays.listChronological()).map((h) => h.id)).toEqual([h1.id, h2.id]);
    const e2 = await repos.courseExceptions.create(draftOf(make.courseException({ courseId: monEarly.id, date: "2026-12-07" })));
    const e1 = await repos.courseExceptions.create(draftOf(make.courseException({ courseId: monEarly.id, date: "2026-11-30" })));
    expect((await repos.courseExceptions.listByCourse(monEarly.id)).map((e) => e.id)).toEqual([e1.id, e2.id]);
  });
});

describe("archivage (matières, enseignants)", () => {
  it("archiver garde l'élément et ses références ; il sort des choix proposés", async () => {
    const { repos } = await setup();
    const teacher = await repos.teachers.create(draftOf(make.teacher()));
    const subject = await repos.subjects.create({ ...draftOf(make.subject()), teacherId: teacher.id });
    const archived = await repos.teachers.archive(teacher.id);
    expect(archived.archivedAt).toBe("2026-09-01T08:00:00.000Z");
    expect(await repos.teachers.listUnarchived()).toEqual([]);
    expect((await repos.subjects.get(subject.id))?.teacherId).toBe(teacher.id);
    expect((await repos.teachers.unarchive(teacher.id, { expectedRev: 2 })).archivedAt).toBeUndefined();
    expect(await repos.teachers.listUnarchived()).toHaveLength(1);
    await repos.subjects.archive(subject.id);
    expect(await repos.subjects.listUnarchived()).toEqual([]);
  });
});

describe("profil (un seul) et réglages (de l'appareil)", () => {
  it("le profil est créé puis mis à jour, avec contrôle de révision", async () => {
    const { repos } = await setup();
    expect(await repos.profile.get()).toBeUndefined();
    const created = await repos.profile.save(draftOf(make.profile()));
    expect(created.rev).toBe(1);
    expect(await repos.profile.save(draftOf(make.profile()))).toEqual(created); // identique : pas d'écriture
    const updated = await repos.profile.save({ ...draftOf(make.profile()), gradeLevel: 4 }, { expectedRev: 1 });
    expect(updated).toMatchObject({ id: created.id, rev: 2, gradeLevel: 4 });
    await expectCode(repos.profile.save(draftOf(make.profile()), { expectedRev: 1 }), "conflict");
    await expectCode(repos.profile.save({ ...draftOf(make.profile()), gradeLevel: 0 }), "validation");
    await expectCode(repos.profile.save({ ...draftOf(make.profile()), rev: 3 } as never), "validation");
    expect(await repos.profile.get()).toEqual(updated);
  });
  it("les réglages reçoivent l'identifiant de l'appareil ; l'année affichée doit exister", async () => {
    const { app, repos } = await setup();
    expect(await repos.settings.get()).toBeUndefined();
    const settings = await repos.settings.save({ language: "fr", theme: "dark" });
    expect(settings).toEqual({ language: "fr", theme: "dark", deviceId: app.ctx.deviceId, updatedAt: "2026-09-01T08:00:00.000Z" });
    await expectCode(repos.settings.save({ language: "fr", theme: "auto", currentYearId: uuid(31) as Id }), "integrity");
    await expectCode(repos.settings.save({ language: "xx", theme: "auto" } as never), "validation");
    const year = await repos.years.create(draftOf(make.year()));
    expect((await repos.settings.save({ language: "fr", theme: "auto", currentYearId: year.id })).currentYearId).toBe(year.id);
    // L'année affichée ne peut pas être supprimée
    expect(await repos.years.remove(year.id)).toMatchObject({ kind: "blocked", canArchive: false });
  });
});
