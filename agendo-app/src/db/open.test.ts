/* Tests de l'ouverture : quarantaine, incohérences signalées, identifiant d'appareil, mode secours */
import { IDBFactory, IDBObjectStore } from "fake-indexeddb";
import { describe, expect, it, vi } from "vitest";
import { openReady, openRescue, seed, testEnv } from "../../tests/fixtures/db";
import { make, sampleDataset, uuid } from "../../tests/fixtures/domain";
import { openAgendoDatabase } from "./open";
import { deleteDatabase, exportRawDatabase } from "./rescue";

describe("ouverture normale", () => {
  it("crée un identifiant d'appareil et la date d'installation, gardés aux ouvertures suivantes", async () => {
    const env = testEnv();
    const first = await openReady(env);
    expect(await first.ctx.db.meta.get("installedAt")).toEqual({ key: "installedAt", value: "2026-09-01T08:00:00.000Z" });
    first.close();
    expect((await openReady(env)).ctx.deviceId).toBe(first.ctx.deviceId);
  });
  it("identifiant d'appareil abîmé : remplacé", async () => {
    const env = testEnv();
    const first = await openReady(env);
    await first.ctx.db.meta.put({ key: "deviceId", value: "pas-un-uuid" });
    first.close();
    const second = await openReady(env);
    expect(second.ctx.deviceId).not.toBe("pas-un-uuid");
    expect(second.ctx.deviceId).toMatch(/^[0-9a-f-]{36}$/);
  });
  it("données illisibles : mises en quarantaine telles quelles, jamais effacées, l'app démarre", async () => {
    const env = testEnv();
    const first = await openReady(env);
    const good = make.year();
    const bad = { ...make.teacher(), displayName: "<script>alert(1)</script>".padEnd(300, "x") };
    await first.ctx.db.years.put(good as never);
    await first.ctx.db.teachers.put(bad as never);
    await first.ctx.db.settings.put({ key: "current", value: { language: "klingon" } });
    first.close();

    const app = await openReady(env);
    expect(app.quarantined.map((q) => q.table).sort()).toEqual(["settings", "teachers"]);
    const teacher = app.quarantined.find((q) => q.table === "teachers");
    expect(teacher?.raw).toEqual(bad);
    expect(teacher?.reason).toMatch(/displayName/);
    expect(app.quarantined.find((q) => q.table === "settings")?.reason).toMatch(/language/);
    expect(await app.ctx.db.quarantine.count()).toBe(2);
    expect(await app.ctx.db.teachers.count()).toBe(0);
    expect(await app.repositories.years.list()).toEqual([good]);
    expect(await app.repositories.settings.get()).toBeUndefined();
    app.close();
    // Rien de plus à l'ouverture suivante, et la quarantaine est conservée
    const again = await openReady(env);
    expect(again.quarantined).toEqual([]);
    expect(await again.ctx.db.quarantine.count()).toBe(2);
  });
  it("raison d'une donnée invalide à la racine", async () => {
    const env = testEnv();
    const first = await openReady(env);
    await first.ctx.db.settings.put({ key: "current", value: "texte" });
    first.close();
    expect((await openReady(env)).quarantined[0]?.reason).toMatch(/^\(racine\) :/);
  });
  it("incohérences existantes : signalées, jamais corrigées en silence", async () => {
    const env = testEnv();
    const first = await openReady(env);
    const { data } = sampleDataset();
    const orphan = make.homework({ subjectId: uuid(4040) });
    data.homework.push(orphan);
    await seed(first.ctx.db, data);
    first.close();
    const app = await openReady(env);
    expect(app.integrityIssues).toEqual([{ code: "missingReference", collection: "homework", id: orphan.id, field: "subjectId", relatedId: uuid(4040) }]);
    expect(await app.repositories.homework.get(orphan.id)).toEqual(orphan);
  });
});

describe("mode secours", () => {
  it("IndexedDB indisponible (navigation privée, réglage du navigateur)", async () => {
    const rescue = await openAgendoDatabase({ name: "x" }); // jsdom : pas d'IndexedDB
    expect(rescue).toMatchObject({ status: "rescue", reason: "unavailable" });
    if (rescue.status !== "rescue") return;
    expect(await rescue.exportRawData()).toBeUndefined();
    await expect(rescue.reset({ format: "agendo-raw-export", databaseName: "x", idbVersion: 0, exportedAt: "", stores: {} })).rejects.toThrow(
      "IndexedDB indisponible",
    );
  });
  it("base impossible à ouvrir : mode secours", async () => {
    const real = new IDBFactory();
    const broken = {
      open: () => {
        throw Object.assign(new Error("fichier abîmé"), { name: "UnknownError" });
      },
      deleteDatabase: (name: string) => real.deleteDatabase(name),
      cmp: (a: unknown, b: unknown) => real.cmp(a, b),
      databases: () => real.databases(),
    } as unknown as IDBFactory;
    const rescue = await openRescue(testEnv({ indexedDB: broken }));
    expect(rescue.reason).toBe("openFailed");
    expect(rescue.message).toContain("fichier abîmé");
    await expect(rescue.exportRawData()).rejects.toThrow("fichier abîmé");
  });
  it("erreur après l'ouverture (lecture impossible) : mode secours", async () => {
    const rescue = await openRescue(
      testEnv({
        now: () => {
          throw new Error("lecture impossible");
        },
      }),
    );
    expect(rescue.reason).toBe("openFailed");
  });
  it("les données brutes contiennent tous les magasins, clés et valeurs", async () => {
    const env = testEnv();
    const app = await openReady(env);
    const { data } = sampleDataset();
    await seed(app.ctx.db, data);
    app.close();
    const raw = await exportRawDatabase(env.factory, "agendo-test", env.clock.now);
    expect(raw?.format).toBe("agendo-raw-export");
    expect(raw?.stores["years"]).toMatchObject({ values: data.years, keys: data.years.map((y) => y.id) });
    expect(Object.keys(raw?.stores ?? {})).toHaveLength(18);
  });
  it("réinitialisation : refusée sans export de CETTE base, puis efface tout", async () => {
    const env = testEnv();
    const app = await openReady(env);
    await seed(app.ctx.db, sampleDataset().data);
    app.close();
    const { factory } = env;
    // Base v2 (plus récente) : mode secours
    const { MIGRATIONS } = await import("./migrations");
    (await openReady(env, { migrations: [...MIGRATIONS, { version: 2, description: "x", stores: {} }] })).close();
    const rescue = await openRescue(env);
    const other = { format: "agendo-raw-export" as const, databaseName: "autre", idbVersion: 20, exportedAt: "", stores: {} };
    await expect(rescue.reset(other)).rejects.toThrow(/exporter d'abord/);
    await expect(rescue.reset({ ...other, format: "x" } as never)).rejects.toThrow(/exporter d'abord/);
    const proof = await rescue.exportRawData();
    if (proof === undefined) throw new Error("export attendu");
    await rescue.reset(proof);
    expect((await factory.databases()).map((d) => d.name)).not.toContain("agendo-test");
    const fresh = await openReady(env);
    expect(await fresh.repositories.years.list()).toEqual([]);
  });
});

describe("lecture brute et effacement (sans Dexie)", () => {
  it("base inexistante : rien n'est lu, et rien n'est créé", async () => {
    const factory = new IDBFactory();
    expect(await exportRawDatabase(factory, "absente")).toBeUndefined();
    expect(await factory.databases()).toEqual([]);
  });
  it("un magasin illisible n'empêche pas de sauver les autres", async () => {
    const env = testEnv();
    const app = await openReady(env);
    await app.repositories.settings.save({ language: "fr", theme: "auto" });
    app.close();
    const spy = vi.spyOn(IDBObjectStore.prototype, "getAll").mockImplementationOnce(() => {
      throw new Error("magasin abîmé");
    });
    const raw = await exportRawDatabase(env.factory, "agendo-test");
    spy.mockRestore();
    const stores = Object.values(raw?.stores ?? {});
    expect(stores.filter((s) => "error" in s)).toEqual([{ error: "magasin abîmé" }]);
    expect(stores.filter((s) => "values" in s)).toHaveLength(17);
    const textError = vi.spyOn(IDBObjectStore.prototype, "getAll").mockImplementationOnce(() => {
      throw "texte"; // erreur non standard, volontaire
    });
    const raw2 = await exportRawDatabase(env.factory, "agendo-test");
    textError.mockRestore();
    expect(Object.values(raw2?.stores ?? {})).toContainEqual({ error: "texte" });
  });
  it("effacement bloqué tant qu'une autre fenêtre garde la base ouverte", async () => {
    const env = testEnv();
    (await openReady(env)).close();
    const other = await new Promise<IDBDatabase>((resolve) => {
      const req = env.factory.open("agendo-test");
      req.onsuccess = () => resolve(req.result);
    });
    await expect(deleteDatabase(env.factory, "agendo-test")).rejects.toThrow(/autre fenêtre/);
    other.close();
  });
});
