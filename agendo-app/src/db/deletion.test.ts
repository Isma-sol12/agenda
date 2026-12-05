/* Tests des suppressions douces, du journal, de la restauration et du nettoyage définitif */
import { describe, expect, it } from "vitest";
import { openReady, seed, testEnv } from "../../tests/fixtures/db";
import { make, sampleDataset, uuid } from "../../tests/fixtures/domain";
import { RepositoryError } from "./errors";
import { MIN_RETENTION_DAYS } from "./maintenance";
import type { Timestamp } from "../domain/schemas/common";

async function setup() {
  const env = testEnv();
  const app = await openReady(env);
  const s = sampleDataset();
  await seed(app.ctx.db, s.data);
  return { env, app, repos: app.repositories, s };
}

const codeOf = (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e: unknown) => (e instanceof RepositoryError ? e.code : String(e)),
  );

describe("suppression douce et journal", () => {
  it("un cours supprimé emporte ses exceptions ; le devoir est gardé et détaché ; tout est journalisé", async () => {
    const { app, repos, s } = await setup();
    const result = await repos.courses.remove(s.course.id);
    expect(result).toMatchObject({
      kind: "removed",
      softDeleted: [
        { collection: "courses", id: s.course.id },
        { collection: "courseExceptions", id: s.exception.id },
      ],
      detached: [{ collection: "homework", id: s.homework.id, field: "courseId" }],
    });
    // Rien n'est effacé : les enregistrements restent, marqués supprimés (historique, synchronisation)
    const course = await repos.courses.getIncludingDeleted(s.course.id);
    expect(course).toMatchObject({ rev: 2, deletedAt: "2026-09-01T08:00:00.000Z", updatedBy: app.ctx.deviceId });
    expect(await repos.courses.get(s.course.id)).toBeUndefined();
    expect(await repos.courseExceptions.listByCourse(s.course.id)).toEqual([]);
    const homework = await repos.homework.get(s.homework.id);
    expect(homework).toMatchObject({ rev: 2 });
    expect(homework !== undefined && "courseId" in homework).toBe(false);
    const log = await app.ctx.db.deletionLog.toArray();
    expect(log.map((e) => [e.kind, e.collection, e.recordId, e.rootId])).toEqual(
      expect.arrayContaining([
        ["softDelete", "courses", s.course.id, s.course.id],
        ["softDelete", "courseExceptions", s.exception.id, s.course.id],
        ["detach", "homework", s.homework.id, s.course.id],
      ]),
    );
    expect(new Set(log.map((e) => e.batchId)).size).toBe(1);
  });
  it("une note est gardée quand son évaluation est supprimée", async () => {
    const { repos, s } = await setup();
    await repos.assessments.remove(s.assessment.id);
    const grade = await repos.grades.get(s.grade.id);
    expect(grade?.value).toBe(s.grade.value);
    expect(grade !== undefined && "assessmentId" in grade).toBe(false);
  });
  it("suppression bloquée : rien ne change, l'archivage est proposé", async () => {
    const { app, repos, s } = await setup();
    const before = await app.ctx.db.subjects.toArray();
    const result = await repos.subjects.remove(s.maths.id);
    expect(result).toMatchObject({ kind: "blocked", canArchive: true });
    expect(await app.ctx.db.subjects.toArray()).toEqual(before);
    expect(await app.ctx.db.deletionLog.count()).toBe(0);
  });
  it("introuvable ou déjà supprimé", async () => {
    const { repos, s } = await setup();
    expect(await codeOf(repos.goals.remove(uuid(404)))).toBe("notFound");
    await repos.goals.remove(s.goal.id);
    expect(await codeOf(repos.goals.remove(s.goal.id))).toBe("deleted");
  });
});

describe("restauration", () => {
  it("restaurer la cible d'une cascade restaure aussi ce qui est parti avec elle", async () => {
    const { app, repos, s } = await setup();
    await repos.courses.remove(s.course.id);
    const restored = await repos.courses.restore(s.course.id);
    expect(restored.map((r) => r.id)).toEqual([s.course.id, s.exception.id, s.homework.id]);
    expect(await repos.courses.get(s.course.id)).toMatchObject({ rev: 3 });
    expect(await repos.courseExceptions.get(s.exception.id)).toMatchObject({ rev: 3 });
    // Le devoir, resté tel que la suppression l'a laissé, retrouve son lien (étape 3.4.4, D14)
    expect(await repos.homework.get(s.homework.id)).toMatchObject({ courseId: s.course.id, rev: 3 });
    const restores = (await app.ctx.db.deletionLog.toArray()).filter((e) => e.kind === "restore");
    expect(restores.map((e) => e.recordId).sort()).toEqual([s.course.id, s.exception.id, s.homework.id].sort());
    expect(restores.find((e) => e.recordId === s.homework.id)).toMatchObject({ collection: "homework", field: "courseId", rootId: s.course.id });
    expect(new Set(restores.map((e) => e.batchId)).size).toBe(1);
  });
  it("restaurer un élément de la cascade seul est refusé si son parent est encore supprimé", async () => {
    const { repos, s } = await setup();
    await repos.courses.remove(s.course.id);
    expect(await codeOf(repos.courseExceptions.restore(s.exception.id))).toBe("integrity");
    expect(await repos.courseExceptions.get(s.exception.id)).toBeUndefined();
  });
  it("un élément de la cascade modifié depuis n'est pas touché", async () => {
    const { app, repos, s, env } = await setup();
    await repos.courses.remove(s.course.id);
    env.clock.advance(1000);
    // L'exception a été supprimée une seconde fois par ailleurs (autre horodatage)
    const exception = await repos.courseExceptions.getIncludingDeleted(s.exception.id);
    await app.ctx.db.courseExceptions.put({ ...exception, deletedAt: "2026-09-01T09:00:00.000Z" } as never);
    expect((await repos.courses.restore(s.course.id)).map((r) => r.id)).toEqual([s.course.id, s.homework.id]);
    expect(await repos.courseExceptions.get(s.exception.id)).toBeUndefined();
  });
  it("supprimé sans journal (par exemple par un import) : seul l'enregistrement revient", async () => {
    const { app, repos } = await setup();
    const teacher = make.teacher({ deletedAt: "2026-08-21T08:00:00.000Z" });
    await app.ctx.db.teachers.put(teacher as never);
    expect((await repos.teachers.restore(teacher.id)).map((r) => r.id)).toEqual([teacher.id]);
  });
  it("introuvable ou déjà actif", async () => {
    const { repos, s } = await setup();
    expect(await codeOf(repos.years.restore(uuid(404)))).toBe("notFound");
    expect(await codeOf(repos.years.restore(s.year.id))).toBe("notDeleted");
  });
});

describe("nettoyage définitif", () => {
  const DAY = 86_400_000;
  it("refusé avant le délai minimal de conservation", async () => {
    const { env, app } = await setup();
    const tooRecent = new Date(env.clock.now().getTime() - (MIN_RETENTION_DAYS - 1) * DAY).toISOString() as Timestamp;
    expect(await codeOf(app.purgeDeleted(tooRecent))).toBe("retention");
  });
  it("efface seulement ce qui a été supprimé avant la date, et le journalise", async () => {
    const { env, app, repos, s } = await setup();
    await repos.courses.remove(s.course.id); // supprimés le 1er septembre
    env.clock.advance(40 * DAY);
    await repos.goals.remove(s.goal.id); // supprimé 40 jours plus tard : gardé
    env.clock.advance(MIN_RETENTION_DAYS * DAY);
    const cutoff = "2026-09-02T00:00:00.000Z" as Timestamp;
    const purged = await app.purgeDeleted(cutoff);
    expect(purged.map((p) => [p.collection, p.id])).toEqual([
      ["courses", s.course.id],
      ["courseExceptions", s.exception.id],
    ]);
    expect(await app.ctx.db.courses.get(s.course.id)).toBeUndefined();
    expect(await repos.goals.getIncludingDeleted(s.goal.id)).toBeDefined();
    expect((await app.ctx.db.deletionLog.toArray()).filter((e) => e.kind === "purge")).toHaveLength(2);
    expect(await app.purgeDeleted(cutoff)).toEqual([]); // rien de plus à effacer
  });
  it("refusé s'il cassait une référence active (ancienne donnée incohérente)", async () => {
    const { env, app, s } = await setup();
    // Ancienne donnée : une matière supprimée encore utilisée par des données actives
    await app.ctx.db.subjects.put({ ...s.french, deletedAt: "2026-08-21T08:00:00.000Z" } as never);
    await app.ctx.db.homework.put(make.homework({ subjectId: s.french.id }) as never);
    env.clock.advance(60 * DAY);
    expect(await codeOf(app.purgeDeleted("2026-08-30T00:00:00.000Z" as Timestamp))).toBe("integrity");
    expect(await app.ctx.db.subjects.get(s.french.id)).toBeDefined();
  });
});
