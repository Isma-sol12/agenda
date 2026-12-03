/* Tests de persistance (fermer puis rouvrir) et de fiabilité des transactions */
import { describe, expect, it, vi } from "vitest";
import { draftOf, openReady, testEnv } from "../../tests/fixtures/db";
import { make, sampleDataset } from "../../tests/fixtures/domain";
import { RepositoryError, toRepositoryError } from "./errors";
import { canonical, stripUndefined } from "./repositories/base";

describe("persistance", () => {
  it("les données écrites sont relues à l'identique après fermeture et réouverture", async () => {
    const env = testEnv();
    const first = await openReady(env);
    const { years, periods, subjects, grades } = first.repositories;
    const year = await years.create(draftOf(make.year()));
    const period = await periods.create(draftOf(make.period({ yearId: year.id })));
    const subject = await subjects.create(draftOf(make.subject()));
    const grade = await grades.create(draftOf(make.grade({ subjectId: subject.id, periodId: period.id })));
    await first.repositories.profile.save(draftOf(make.profile()));
    const settings = await first.repositories.settings.save({ language: "de", theme: "light", currentYearId: year.id });
    const deviceId = first.ctx.deviceId;
    first.close();

    const second = await openReady(env);
    expect(second.ctx.deviceId).toBe(deviceId); // même appareil
    expect(second.quarantined).toEqual([]);
    expect(second.integrityIssues).toEqual([]);
    expect(await second.repositories.years.get(year.id)).toEqual(year);
    expect(await second.repositories.grades.listBySubjectAndPeriod(subject.id, period.id)).toEqual([grade]);
    expect(await second.repositories.settings.get()).toEqual(settings);
    expect((await second.repositories.profile.get())?.firstName).toBe("Bao");
    // L'horloge monotone continue après la réouverture
    second.ctx.now = () => new Date("2020-01-01T00:00:00.000Z");
    const later = await second.repositories.teachers.create(draftOf(make.teacher()));
    expect(later.updatedAt > settings.updatedAt).toBe(true);
    second.close();
  });
  it("une seconde base (autre nom) est totalement séparée", async () => {
    const env = testEnv();
    const a = await openReady(env);
    await a.repositories.years.create(draftOf(make.year()));
    const b = await openReady(env, { name: "autre" });
    expect(await b.repositories.years.list()).toEqual([]);
  });
});

describe("transactions : tout ou rien", () => {
  it("plusieurs opérations groupées : une erreur à la fin annule tout", async () => {
    const app = await openReady(testEnv());
    const { years, periods } = app.repositories;
    const error = await app
      .transaction(async () => {
        const year = await years.create(draftOf(make.year()));
        await periods.create(draftOf(make.period({ yearId: year.id })));
        await periods.create(draftOf(make.period({ yearId: year.id, order: 2 }))); // chevauche la première : refusé
      })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RepositoryError);
    expect((error as RepositoryError).code).toBe("integrity");
    expect(await years.listIncludingDeleted()).toEqual([]);
    expect(await periods.listIncludingDeleted()).toEqual([]);
    expect(await app.ctx.db.meta.get("clock")).toBeUndefined(); // même l'horloge est annulée
  });
  it("plusieurs opérations groupées réussies sont toutes écrites", async () => {
    const app = await openReady(testEnv());
    const { years, periods } = app.repositories;
    const year = await app.transaction(async () => {
      const y = await years.create(draftOf(make.year()));
      await periods.create(draftOf(make.period({ yearId: y.id })));
      return y;
    });
    expect(await periods.listByYear(year.id)).toHaveLength(1);
  });
  it("deux modifications concurrentes de la même révision : une seule passe", async () => {
    const app = await openReady(testEnv());
    const { years } = app.repositories;
    const year = await years.create(draftOf(make.year()));
    const results = await Promise.allSettled([
      years.update(year.id, { label: "Écran A" }, { expectedRev: 1 }),
      years.update(year.id, { label: "Écran B" }, { expectedRev: 1 }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect((await years.get(year.id))?.rev).toBe(2);
  });
  it("espace de stockage plein : erreur claire, rien n'est écrit", async () => {
    const app = await openReady(testEnv());
    const quota = Object.assign(new Error("quota"), { name: "QuotaExceededError" });
    // Toutes les tables partagent le même prototype Dexie : seul le prochain add() échoue
    const tableProto = Object.getPrototypeOf(app.ctx.db.years) as { add: (...args: unknown[]) => Promise<unknown> };
    const spy = vi.spyOn(tableProto, "add").mockRejectedValueOnce(Object.assign(new Error("Dexie"), { name: "AbortError", inner: quota }));
    const error = await app.repositories.years.create(draftOf(make.year())).catch((e: unknown) => e);
    spy.mockRestore();
    expect(error).toMatchObject({ code: "storageFull" });
    expect(await app.repositories.years.list()).toEqual([]);
  });
});

describe("outils", () => {
  it("toRepositoryError : erreurs connues et inconnues", () => {
    const known = new RepositoryError("conflict", "x");
    expect(toRepositoryError(known)).toBe(known);
    expect(toRepositoryError(new Error("disque"))).toMatchObject({ code: "storageError", details: "disque" });
    expect(toRepositoryError("texte")).toMatchObject({ code: "storageError", details: "texte" });
    expect(toRepositoryError({ name: "QuotaExceededError", message: "plein" })).toMatchObject({ code: "storageFull" });
  });
  it("canonical ignore l'ordre des clés ; stripUndefined retire les champs vides", () => {
    expect(canonical({ b: 1, a: { d: [1, { y: 2, x: 1 }], c: null } })).toBe(canonical({ a: { c: null, d: [1, { x: 1, y: 2 }] }, b: 1 }));
    expect(stripUndefined({ a: 1, b: undefined })).toEqual({ a: 1 });
  });
  it("le jeu de données d'exemple est accepté tel quel par les dépôts (intégrité)", async () => {
    const app = await openReady(testEnv());
    const { data } = sampleDataset();
    await app.transaction(async () => {
      for (const y of data.years) await app.repositories.years.create(draftOf(y), { id: y.id });
    });
    expect(await app.repositories.years.list()).toHaveLength(2);
  });
});
