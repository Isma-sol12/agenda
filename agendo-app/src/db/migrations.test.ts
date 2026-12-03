/* Tests des migrations : versions figées, copie de sécurité, échec sans perte, version plus récente */
import { describe, expect, it } from "vitest";
import { draftOf, openReady, openRescue, testEnv } from "../../tests/fixtures/db";
import { make, must } from "../../tests/fixtures/domain";
import { TeacherSchema } from "../domain/schemas/subject";
import { MAX_SNAPSHOTS, MIGRATIONS, V1_STORES, assertMigrationChain, migrateRecords, snapshotRestorable, type Migration } from "./migrations";

/** Migrations FICTIVES (tests uniquement), après les versions publiées (1 et 2). */
const upper = (version: number, extra: Partial<Migration> = {}): Migration => ({
  version,
  description: `test v${String(version)}`,
  stores: { teachers: "id, updatedAt, displayName" },
  upgrade: (tx) => migrateRecords(tx, "teachers", TeacherSchema, (r) => ({ ...r, displayName: `${String(r["displayName"])}!` })),
  ...extra,
});

async function currentWithTeacher() {
  const env = testEnv();
  const app = await openReady(env);
  const teacher = await app.repositories.teachers.create(draftOf(make.teacher()));
  app.close();
  return { env, teacher };
}

describe("versions publiées", () => {
  it("la version 1 est figée : la modifier ferait perdre des données aux élèves", () => {
    expect(MIGRATIONS.map((m) => m.version)).toEqual([1, 2]);
    expect(V1_STORES).toEqual({
      meta: "key",
      settings: "key",
      profile: "id, updatedAt",
      years: "id, updatedAt",
      periods: "id, yearId, [yearId+order], updatedAt",
      holidays: "id, start, updatedAt",
      teachers: "id, updatedAt",
      subjects: "id, catalogKey, updatedAt",
      courses: "id, yearId, subjectId, weekday, updatedAt",
      courseExceptions: "id, courseId, [courseId+date], updatedAt",
      homework: "id, subjectId, courseId, dueDate, updatedAt",
      assessments: "id, subjectId, date, updatedAt",
      grades: "id, subjectId, assessmentId, periodId, [subjectId+periodId], updatedAt",
      goals: "id, yearId, subjectId, updatedAt",
      lessonSlotSets: "id, schoolKey, updatedAt",
      deletionLog: "id, batchId, at, [collection+recordId]",
      quarantine: "id, table, at",
      snapshots: "id, createdAt",
    });
  });
  it("suite des versions : 1, 2, 3… sans trou ni doublon", () => {
    expect(() => assertMigrationChain([...MIGRATIONS, upper(3), upper(4)])).not.toThrow();
    expect(() => assertMigrationChain([...MIGRATIONS, upper(4)])).toThrow(/version 3 attendue, 4 trouvée/);
    expect(() => assertMigrationChain([...MIGRATIONS, upper(2)])).toThrow();
  });
});

describe("migration d'une base existante", () => {
  it("transforme les données, crée les nouveaux index et garde une copie de sécurité", async () => {
    const { env, teacher } = await currentWithTeacher();
    env.clock.advance(1000);
    const app = await openReady(env, { migrations: [...MIGRATIONS, upper(3)] });
    expect(app.ctx.db.verno).toBe(3);
    expect((await app.repositories.teachers.get(teacher.id))?.displayName).toBe("M. Rossi!");
    expect(await app.ctx.db.teachers.where("displayName").equals("M. Rossi!").count()).toBe(1);
    const [snapshot] = await app.ctx.db.snapshots.toArray();
    expect(snapshot).toMatchObject({ fromVersion: 2, toVersion: 3, createdAt: "2026-09-01T08:00:01.000Z" });
    expect(snapshot?.tables["teachers"]).toEqual([teacher]); // données d'AVANT la migration
    expect(snapshot?.tables).not.toHaveProperty("snapshots");
    expect(app.quarantined).toEqual([]);
  });
  it("installation neuve : pas de migration à exécuter, pas de copie", async () => {
    const app = await openReady(testEnv(), { migrations: [...MIGRATIONS, upper(3)] });
    expect(app.ctx.db.verno).toBe(3);
    expect(await app.ctx.db.snapshots.count()).toBe(0);
  });
  it(`seules les ${String(MAX_SNAPSHOTS)} dernières copies sont gardées`, async () => {
    const { env } = await currentWithTeacher();
    let migrations: Migration[] = [...MIGRATIONS];
    for (const version of [3, 4, 5, 6]) {
      env.clock.advance(60_000);
      migrations = [...migrations, upper(version, { stores: {} })];
      (await openReady(env, { migrations })).close();
    }
    const app = await openReady(env, { migrations });
    const kept = await app.ctx.db.snapshots.orderBy("createdAt").toArray();
    expect(kept.map((s) => s.toVersion)).toEqual([4, 5, 6]);
  });
  it("une migration sans transformation (nouvel index seulement)", async () => {
    const { env, teacher } = await currentWithTeacher();
    const app = await openReady(env, { migrations: [...MIGRATIONS, { version: 3, description: "index", stores: { teachers: "id, updatedAt, displayName" } }] });
    expect(await app.repositories.teachers.get(teacher.id)).toEqual(teacher);
    expect(await app.ctx.db.snapshots.count()).toBe(1);
  });
});

describe("échec de migration : aucune perte", () => {
  it("une erreur pendant la migration annule tout : la base reste dans sa version, intacte", async () => {
    const { env, teacher } = await currentWithTeacher();
    const failing = upper(3, {
      upgrade: async (tx) => {
        await tx.table("teachers").clear(); // commence à tout effacer…
        throw new Error("bug de migration"); // …puis échoue
      },
    });
    const rescue = await openRescue(env, { migrations: [...MIGRATIONS, failing] });
    expect(rescue.reason).toBe("migrationFailed");
    expect(rescue.message).toContain("bug de migration");
    const app = await openReady(env);
    expect(app.ctx.db.verno).toBe(2);
    expect(await app.repositories.teachers.list()).toEqual([teacher]);
    expect(await app.ctx.db.snapshots.count()).toBe(0); // la copie aussi a été annulée
  });
  it("une donnée migrée invalide pour la nouvelle version fait échouer (et annuler) la migration", async () => {
    const { env, teacher } = await currentWithTeacher();
    const invalid = upper(3, { upgrade: (tx) => migrateRecords(tx, "teachers", TeacherSchema, (r) => ({ ...r, displayName: "" })) });
    const rescue = await openRescue(env, { migrations: [...MIGRATIONS, invalid] });
    expect(rescue.reason).toBe("migrationFailed");
    expect(rescue.message).toContain("MigrationError");
    expect(await (await openReady(env)).repositories.teachers.get(teacher.id)).toEqual(teacher);
  });
  it("base écrite par une version PLUS RÉCENTE de l'app : mode secours, rien n'est touché", async () => {
    const { env, teacher } = await currentWithTeacher();
    (await openReady(env, { migrations: [...MIGRATIONS, upper(3)] })).close();
    const rescue = await openRescue(env); // app actuelle : versions 1 et 2 seulement
    expect(rescue.reason).toBe("newerVersion");
    const raw = await rescue.exportRawData();
    expect(raw?.idbVersion).toBe(30); // Dexie : version 3 × 10
    const app = await openReady(env, { migrations: [...MIGRATIONS, upper(3)] });
    expect((await app.repositories.teachers.get(teacher.id))?.displayName).toBe("M. Rossi!");
  });
});

describe("version 2 publiée (étape 3.3) : aucune donnée transformée", () => {
  it("base existante en version 1 → version 2 : données identiques, copie prise avant, et cette copie reste restaurable", async () => {
    const env = testEnv();
    const v1 = await openReady(env, { migrations: MIGRATIONS.slice(0, 1) });
    expect(v1.ctx.db.verno).toBe(1);
    const teacher = await v1.repositories.teachers.create(draftOf(make.teacher()));
    const before = await v1.readDataset();
    v1.close();
    env.clock.advance(1000);
    const app = await openReady(env);
    expect(app.ctx.db.verno).toBe(2);
    expect(await app.readDataset()).toEqual(before);
    expect(app.quarantined).toEqual([]);
    const [summary] = await app.listSnapshots();
    expect(summary).toMatchObject({ reason: "migration", fromVersion: 1, toVersion: 2, restorable: true });
    await app.repositories.teachers.remove(teacher.id);
    await app.restoreSnapshot(must(summary).id);
    expect(await app.repositories.teachers.get(teacher.id)).toEqual(teacher);
  });

  it("copie restaurable seulement si aucune version intermédiaire ne transforme les données ni la structure", () => {
    const published = [...MIGRATIONS];
    expect(MIGRATIONS[1]).toMatchObject({ stores: V1_STORES });
    expect(MIGRATIONS[1]?.upgrade).toBeUndefined();
    expect(snapshotRestorable(2, 2, published)).toBe(true);
    expect(snapshotRestorable(1, 2, published)).toBe(true);
    expect(snapshotRestorable(3, 2, published)).toBe(false);
    expect(snapshotRestorable(0, 2, published)).toBe(false);
    expect(snapshotRestorable(1, 3, [...published, upper(3)])).toBe(false); // transformation
    expect(snapshotRestorable(1, 3, [...published, { version: 3, description: "index", stores: { teachers: "id, updatedAt, displayName" } }])).toBe(false);
    expect(snapshotRestorable(1, 3, [...published, { version: 3, description: "rien", stores: {} }])).toBe(true);
    expect(snapshotRestorable(1, 2, [...published, upper(3)])).toBe(true); // versions au-delà de la base : ignorées
  });
});
