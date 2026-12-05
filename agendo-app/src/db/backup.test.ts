/* Tests de la sauvegarde dans la base : export, import tout-ou-rien, copies de sécurité, stockage plein */
import { describe, expect, it, vi } from "vitest";
import { contentOf, sampleBackup } from "../../tests/fixtures/backup";
import { draftOf, openReady, openRescue, seed, testEnv } from "../../tests/fixtures/db";
import { DEVICE, deleted, make, uuid } from "../../tests/fixtures/domain";
import { emptyDataset } from "../domain/dataset";
import type { BackupContent } from "../domain/schemas/backup";
import type { LocalDate } from "../domain/schemas/common";
import { parseBackupText, serializeBackup } from "../services/backup/format";
import { MAX_SNAPSHOTS } from "./migrations";
import type { ReadyDatabase } from "./open";

/** Erreur levée par une promesse (ou undefined). */
const errorOf = (promise: Promise<unknown>) => promise.then(() => undefined, (e: unknown) => e);

/** État complet observable : données, journal, réglages bruts, copies. */
async function stateOf(app: ReadyDatabase) {
  const db = app.ctx.db;
  return {
    data: await app.readDataset(),
    log: await db.deletionLog.toArray(),
    settings: await db.settings.toArray(),
    snapshots: await db.snapshots.count(),
  };
}

/** Une base avec le jeu d'exemple, un élément supprimé (cascade) et son journal. */
async function filledApp() {
  const env = testEnv();
  const app = await openReady(env);
  const sample = sampleBackup();
  await seed(app.ctx.db, sample.data);
  await app.repositories.courses.remove(sample.course.id); // détache le devoir, supprime l'exception
  return { env, app, ...sample };
}

describe("exportBackup", () => {
  it("tout est exporté : supprimés, journal, réglages ; rien n'est modifié", async () => {
    const { app, env, course, exception } = await filledApp();
    env.clock.set("2026-12-03T10:00:00.000Z");
    const before = await stateOf(app);
    const { backup, integrityIssues, quarantinedCount } = await app.exportBackup();
    expect(backup).toMatchObject({ format: "agendo-backup", formatVersion: 2, exportedAt: "2026-12-03T10:00:00.000Z" });
    expect(backup.content.courses.find((c) => c.id === course.id)?.deletedAt).toBeDefined();
    expect(backup.content.courseExceptions.find((e) => e.id === exception.id)?.deletedAt).toBeDefined();
    expect(backup.content.deletionLog).toHaveLength(before.log.length);
    expect(backup.content.settings).toEqual(before.data.settings);
    expect(backup.content.profile).toHaveLength(1);
    expect(integrityIssues).toEqual([]);
    expect(quarantinedCount).toBe(0);
    expect(await stateOf(app)).toEqual(before);
  });
  it("base vide : sauvegarde vide mais valide", async () => {
    const app = await openReady(testEnv());
    const { backup } = await app.exportBackup();
    expect(backup.content).toEqual({ ...contentOf(emptyDataset()), deletionLog: [] });
    expect(parseBackupText(serializeBackup(backup).text).ok).toBe(true);
  });
  it("incohérences et éléments en quarantaine : signalés, jamais cachés", async () => {
    const env = testEnv();
    const first = await openReady(env);
    const orphan = make.homework({ subjectId: uuid(404) });
    await seed(first.ctx.db, { ...emptyDataset(), homework: [orphan] });
    await first.ctx.db.subjects.put({ id: uuid(77), broken: true });
    first.close();
    const app = await openReady(env);
    const result = await app.exportBackup();
    expect(result.quarantinedCount).toBe(1);
    expect(result.integrityIssues).toMatchObject([{ code: "missingReference", id: orphan.id }]);
    expect(result.backup.content.homework).toEqual([orphan]);
  });
});

describe("importBackup : aller-retour vers un autre appareil", () => {
  it("données identiques, corbeille restaurable, identifiant d'appareil conservé, persistance", async () => {
    const source = await filledApp();
    const exported = await source.app.exportBackup();
    const parsed = parseBackupText(serializeBackup(exported.backup).text);
    if (!parsed.ok) throw new Error(parsed.error.code);

    const env = testEnv();
    const target = await openReady(env);
    const result = await target.importBackup(parsed.backup.content);
    expect(result.integrityIssues).toEqual([]);
    const sourceState = await stateOf(source.app);
    const targetState = await stateOf(target);
    expect(targetState.data).toEqual({ ...sourceState.data, settings: { ...sourceState.data.settings, deviceId: target.ctx.deviceId } });
    expect(targetState.log).toEqual(sourceState.log);
    expect(targetState.data.settings?.deviceId).not.toBe(DEVICE);

    // Le cours supprimé revient avec son exception, comme sur l'appareil d'origine ; le journal, venu avec la
    // sauvegarde, permet aussi de rétablir le lien du devoir resté intact (étape 3.4.4, D14)
    const restored = await target.repositories.courses.restore(source.course.id);
    expect(restored.map((r) => r.id)).toEqual([source.course.id, source.exception.id, source.homework.id]);
    expect((await target.repositories.homework.get(source.homework.id))?.courseId).toBe(source.course.id);
    expect((await target.repositories.courseExceptions.get(source.exception.id))?.deletedAt).toBeUndefined();

    const reloaded = await stateOf(target);
    target.close();
    const reopened = await openReady(env);
    expect(await stateOf(reopened)).toEqual(reloaded);
    expect(reopened.integrityIssues).toEqual([]);
  });
});

describe("importBackup : remplacement et copie de sécurité", () => {
  it("les anciennes données sont remplacées, copiées avant, et récupérables", async () => {
    const env = testEnv();
    const app = await openReady(env);
    const mine = await app.repositories.years.create(draftOf(make.year({ label: "Mon année" })));
    await app.repositories.settings.save({ language: "de", theme: "dark", currentYearId: mine.id });
    const before = await stateOf(app);

    const { content, year } = sampleBackup();
    const { snapshotId } = await app.importBackup(content);
    const after = await app.readDataset();
    expect(after.years.map((y) => y.id)).not.toContain(mine.id);
    expect(after.settings).toMatchObject({ language: "fr", currentYearId: year.id, deviceId: app.ctx.deviceId });

    const [snapshot] = await app.listSnapshots();
    expect(snapshot).toMatchObject({ id: snapshotId, reason: "beforeImport", fromVersion: 2, toVersion: 2, restorable: true });
    expect(snapshot?.counts.years).toEqual({ live: 1, deleted: 0 });

    // Annuler l'import : on retrouve exactement l'état d'avant
    const undo = await app.restoreSnapshot(snapshotId);
    expect((await stateOf(app)).data).toEqual(before.data);
    expect((await stateOf(app)).log).toEqual(before.log);
    expect((await app.listSnapshots()).map((s) => s.reason)).toEqual(["beforeRestore", "beforeImport"]);
    // … et l'annulation elle-même peut être annulée
    await app.restoreSnapshot(undo.snapshotId);
    expect((await app.readDataset()).years.map((y) => y.id)).toEqual(after.years.map((y) => y.id));
  });
  it(`seules les ${String(MAX_SNAPSHOTS)} copies les plus récentes sont gardées`, async () => {
    const app = await openReady(testEnv());
    const ids: string[] = [];
    for (let i = 0; i < MAX_SNAPSHOTS + 1; i++) ids.push((await app.importBackup(sampleBackup().content)).snapshotId);
    expect((await app.listSnapshots()).map((s) => s.id)).toEqual(ids.slice(1).reverse());
  });
  it("horloge : les écritures suivantes restent postérieures aux données importées", async () => {
    const env = testEnv(); // horloge de l'appareil : 1er septembre 2026
    const app = await openReady(env);
    const future = make.subject({ createdAt: "2027-03-01T08:00:00.000Z", updatedAt: "2027-03-01T08:00:00.000Z" });
    await app.importBackup({ ...contentOf(emptyDataset()), subjects: [future] });
    const updated = await app.repositories.subjects.update(future.id, { room: "B12" });
    expect(updated.updatedAt > future.updatedAt).toBe(true);
    // Contenu plus ancien que l'horloge : elle ne recule pas
    await app.importBackup(contentOf(emptyDataset()));
    const year = await app.repositories.years.create(draftOf(make.year()));
    expect(year.updatedAt > updated.updatedAt).toBe(true);
  });
});

describe("importBackup : réglages", () => {
  it("fichier sans réglages : ceux de l'appareil sont gardés ; l'année affichée absente du fichier est retirée", async () => {
    const app = await openReady(testEnv());
    const year = await app.repositories.years.create(draftOf(make.year()));
    await app.repositories.settings.save({ language: "it", theme: "light", currentYearId: year.id, weekAReference: "2026-08-24" as LocalDate });
    const content = contentOf(emptyDataset());
    await app.importBackup(content);
    const settings = (await app.readDataset()).settings;
    expect(settings).toMatchObject({ language: "it", weekAReference: "2026-08-24" as LocalDate });
    expect(settings).not.toHaveProperty("currentYearId");
  });
  it("fichier sans réglages : année affichée présente (gardée) ou aucune", async () => {
    const app = await openReady(testEnv());
    const { content, year } = sampleBackup();
    const withoutSettings = { ...content };
    Reflect.deleteProperty(withoutSettings, "settings");
    await app.repositories.settings.save({ language: "fr", theme: "auto" });
    await app.importBackup(withoutSettings);
    expect((await app.readDataset()).settings).not.toHaveProperty("currentYearId");
    await app.importBackup(content);
    await app.importBackup(withoutSettings);
    expect((await app.readDataset()).settings?.currentYearId).toBe(year.id);
    // Année affichée supprimée dans le fichier : retirée
    await app.importBackup({ ...withoutSettings, years: withoutSettings.years.map((y) => (y.id === year.id ? deleted(y) : y)), periods: [], grades: [], goals: [], courses: [], courseExceptions: [], homework: withoutSettings.homework.map((h) => { const c = { ...h }; Reflect.deleteProperty(c, "courseId"); return c; }) });
    expect((await app.readDataset()).settings).not.toHaveProperty("currentYearId");
  });
  it("ni fichier ni appareil n'ont de réglages : aucun réglage", async () => {
    const app = await openReady(testEnv());
    await app.importBackup(contentOf(emptyDataset()));
    expect(await app.ctx.db.settings.count()).toBe(0);
    await app.repositories.settings.save({ language: "fr", theme: "auto" });
    const empty = contentOf(emptyDataset());
    await app.importBackup(empty);
    expect(await app.ctx.db.settings.count()).toBe(1);
  });
});

describe("importBackup : refus et erreurs — rien ne change, aucune copie", () => {
  async function expectUnchanged(app: ReadyDatabase, action: () => Promise<unknown>, code: string) {
    const before = await stateOf(app);
    const error = await errorOf(action());
    expect(error).toMatchObject({ code });
    expect(await stateOf(app)).toEqual(before);
    return error;
  }
  it("incohérences : refusées par défaut ; acceptées seulement avec un accord explicite qui correspond à l'avertissement", async () => {
    const { app } = await filledApp();
    const orphan = make.homework({ subjectId: uuid(404) });
    const content = { ...contentOf(emptyDataset()), homework: [orphan] };
    const error = await expectUnchanged(app, () => app.importBackup(content), "integrity");
    expect(error).toMatchObject({ message: expect.stringContaining("accord explicite") as unknown, details: { count: 1, issues: [{ code: "missingReference" }] } });
    expect(await expectUnchanged(app, () => app.importBackup(content, {}), "integrity")).toMatchObject({ details: { count: 1 } });
    // Accord donné pour un autre nombre (fichier changé depuis l'aperçu) : refus
    const mismatch = await expectUnchanged(app, () => app.importBackup(content, { allowIntegrityIssues: { acknowledgedCount: 0 } }), "integrity");
    expect(mismatch).toMatchObject({ details: { count: 1, acknowledged: 0 } });
    const result = await app.importBackup(content, { allowIntegrityIssues: { acknowledgedCount: 1 } });
    expect(result.integrityIssues).toMatchObject([{ code: "missingReference", id: orphan.id }]);
    expect((await app.readDataset()).homework).toEqual([orphan]);
  });
  it("contenu cohérent : un accord inutile ne change rien", async () => {
    const app = await openReady(testEnv());
    expect((await app.importBackup(sampleBackup().content, { allowIntegrityIssues: { acknowledgedCount: 3 } })).integrityIssues).toEqual([]);
  });
  it("doublons : toujours refusés, même avec accord", async () => {
    const { app } = await filledApp();
    const subject = make.subject();
    await expectUnchanged(app, () => app.importBackup({ ...contentOf(emptyDataset()), subjects: [subject, subject] }, { allowIntegrityIssues: { acknowledgedCount: 1 } }), "integrity");
  });
  it("contenu invalide passé directement à la base : revalidé, refusé", async () => {
    const { app } = await filledApp();
    const bad = { ...contentOf(emptyDataset()), subjects: [{ ...make.subject(), color: "red" }] } as unknown as BackupContent;
    await expectUnchanged(app, () => app.importBackup(bad), "validation");
    await expectUnchanged(app, () => app.importBackup({ ...contentOf(emptyDataset()), extra: 1 } as unknown as BackupContent), "validation");
  });
  it("stockage saturé pendant l'écriture : erreur claire, anciennes données intactes", async () => {
    const { app } = await filledApp();
    const quota = Object.assign(new Error("quota"), { name: "QuotaExceededError" });
    const tableProto = Object.getPrototypeOf(app.ctx.db.years) as { bulkAdd: (...args: unknown[]) => Promise<unknown> };
    // Échec au 5e remplissage de table : les premières tables sont déjà vidées et réécrites
    const original = tableProto.bulkAdd;
    let calls = 0;
    const spy = vi.spyOn(tableProto, "bulkAdd").mockImplementation(function (this: unknown, ...args: unknown[]) {
      calls += 1;
      if (calls === 5) return Promise.reject(Object.assign(new Error("Dexie"), { name: "AbortError", inner: quota }));
      return original.apply(this, args);
    });
    try {
      await expectUnchanged(app, () => app.importBackup(sampleBackup().content), "storageFull");
    } finally {
      spy.mockRestore();
    }
    expect(calls).toBe(5);
  });
  it("stockage saturé dès la copie de sécurité : rien n'est écrit", async () => {
    const { app } = await filledApp();
    const spy = vi.spyOn(app.ctx.db.snapshots, "add").mockRejectedValueOnce(Object.assign(new Error("quota"), { name: "QuotaExceededError" }));
    try {
      await expectUnchanged(app, () => app.importBackup(sampleBackup().content), "storageFull");
    } finally {
      spy.mockRestore();
    }
  });
  it("erreur inattendue au milieu du remplacement : tout est annulé", async () => {
    const { app } = await filledApp();
    const spy = vi.spyOn(app.ctx.db.deletionLog, "clear").mockRejectedValueOnce(new Error("panne"));
    try {
      await expectUnchanged(app, () => app.importBackup(sampleBackup().content), "storageError");
    } finally {
      spy.mockRestore();
    }
  });
});

describe("restoreSnapshot et listSnapshots : cas limites", () => {
  it("copie introuvable, ou d'une ancienne structure (prise avant migration) : refus, rien ne change", async () => {
    const { app } = await filledApp();
    const before = await stateOf(app);
    expect(await errorOf(app.restoreSnapshot(uuid(404)))).toMatchObject({ code: "notFound" });
    // Copie prise avant une migration (sans « reason », ancienne version) : listée, non restaurable
    await app.ctx.db.snapshots.add({ id: "old", createdAt: "2026-01-01T00:00:00.000Z", fromVersion: 0, toVersion: 1, tables: { years: [{}, { deletedAt: "x" }] } });
    expect(await app.listSnapshots()).toMatchObject([{ id: "old", reason: "migration", restorable: false, counts: { years: { live: 1, deleted: 1 }, subjects: { live: 0, deleted: 0 } } }]);
    expect(await errorOf(app.restoreSnapshot("old"))).toMatchObject({ code: "incompatible" });
    expect(await stateOf(app)).toEqual({ ...before, snapshots: 1 });
  });
  it("copie de même structure mais contenu invalide : refus, rien ne change", async () => {
    const { app } = await filledApp();
    await app.ctx.db.snapshots.add({ id: "bad", createdAt: "2026-01-01T00:00:00.000Z", reason: "beforeImport", fromVersion: 1, toVersion: 1, tables: { subjects: [{ id: "x" }] } });
    const before = await stateOf(app);
    expect(await errorOf(app.restoreSnapshot("bad"))).toMatchObject({ code: "validation" });
    expect(await stateOf(app)).toEqual(before);
  });
  it("copie partielle (tables absentes) : tables vides ; réglages de l'appareil gardés", async () => {
    const { app } = await filledApp();
    const settings = { ...(await app.readDataset()).settings };
    Reflect.deleteProperty(settings, "currentYearId"); // l'année affichée n'existe plus
    await app.ctx.db.snapshots.add({ id: "partial", createdAt: "2026-01-01T00:00:00.000Z", reason: "beforeImport", fromVersion: 1, toVersion: 1, tables: {} });
    await app.restoreSnapshot("partial");
    const data = await app.readDataset();
    expect(data).toEqual({ ...emptyDataset(), settings });
  });
  it("une copie aux données incohérentes reste restaurable (état que l'app avait déjà)", async () => {
    const env = testEnv();
    const app = await openReady(env);
    const orphan = make.homework({ subjectId: uuid(404) });
    await seed(app.ctx.db, { ...emptyDataset(), homework: [orphan] });
    const { snapshotId } = await app.importBackup(sampleBackup().content);
    const result = await app.restoreSnapshot(snapshotId);
    expect(result.integrityIssues).toMatchObject([{ code: "missingReference" }]);
    expect((await app.readDataset()).homework).toEqual([orphan]);
  });
});

describe("règles officielles : jamais dans une sauvegarde", () => {
  it("un élève de l'ECG : le fichier ne contient que ses données, aucune règle ni statut (« à confirmer » reste dans le profil)", async () => {
    const app = await openReady(testEnv());
    const { content } = sampleBackup();
    await app.importBackup({ ...content, profile: [make.profile({ schoolTypeKey: "geneve-ecg" })] });
    const text = serializeBackup((await app.exportBackup()).backup).text;
    for (const marker of ["toConfirm", "verified", "notImposed", "legalSource", "subjectWeighting", "rounding"]) expect(text).not.toContain(marker);
    // Un fichier qui tenterait d'y glisser des règles « vérifiées » est refusé
    const forged = JSON.parse(text) as { content: { settings: Record<string, unknown> } };
    forged.content.settings["officialRules"] = { status: "verified" };
    expect(parseBackupText(JSON.stringify(forged))).toMatchObject({ ok: false, error: { code: "invalidContent" } });
  });
});

describe("mode secours", () => {
  it("l'export brut contient les copies de sécurité ; il est reconnu (et refusé) par l'import", async () => {
    const env = testEnv();
    const app = await openReady(env);
    await app.importBackup(sampleBackup().content);
    app.close();
    const rescue = await openRescue(env, { migrations: [] });
    const rawExport = await rescue.exportRawData();
    const snapshots = rawExport?.stores["snapshots"];
    expect(snapshots && "values" in snapshots && snapshots.values).toHaveLength(1);
    expect(parseBackupText(JSON.stringify(rawExport))).toEqual({ ok: false, error: { code: "rawExport" } });
  });
});
