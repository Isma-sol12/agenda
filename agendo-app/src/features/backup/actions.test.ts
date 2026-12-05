/* =========================================================
   Sauvegarde et restauration avec une année scolaire RÉALISTE (étape 3.2)

   Données créées par les vrais dépôts (tests/fixtures/school-year.ts) :
   matières, périodes, cours, cours annulé, devoirs (dont un rattaché à
   un cours, un dans la corbeille), évaluation, notes, vacances, objectif.
   On vérifie : export complet et versionné, restauration à l'identique
   (relations comprises), copie de sécurité, annulation sans perte,
   refus des fichiers invalides SANS rien modifier, et tout-ou-rien.
   ========================================================= */
import { describe, expect, it, vi } from "vitest";
import { openReady, testEnv } from "../../../tests/fixtures/db";
import { fillSchoolYear } from "../../../tests/fixtures/school-year";
import type { ReadyDatabase } from "../../db/open";
import type { Id } from "../../domain/schemas/common";
import { RepositoryError } from "../../db/errors";
import { BACKUP_FORMAT, BACKUP_FORMAT_VERSION } from "../../domain/schemas/backup";
import { MAX_BACKUP_BYTES } from "../../services/backup";
import { exportData, markExported, prepareRestore, restoreCopy, restoreFromFile, type PreparedRestore } from "./actions";

/** État complet observable : données (corbeille comprise), journal, réglages, copies. */
async function stateOf(db: ReadyDatabase) {
  return {
    data: await db.readDataset(),
    log: await db.ctx.db.deletionLog.toArray(),
    snapshots: await db.ctx.db.snapshots.count(),
  };
}

const fileOf = (text: string, name = "agendo-2026-12-03.json") => new File([text], name, { type: "application/json" });

/** Appareil d'origine rempli, et son fichier exporté. */
async function source() {
  const env = testEnv();
  env.clock.set("2026-09-01T08:00:00.000Z");
  const db = await openReady(env);
  const ids = await fillSchoolYear(db);
  env.clock.set("2026-12-03T09:05:00.000Z");
  const exported = await exportData(db);
  return { db, env, ids, exported };
}

async function prepared(db: ReadyDatabase, text: string): Promise<PreparedRestore> {
  const result = await prepareRestore(db, fileOf(text));
  if (!result.ok) throw new Error(result.message);
  return result.prepared;
}

describe("export : toutes les données, avec une version du format", () => {
  it("fichier versionné, nom daté, toutes les collections et la corbeille ; la base n'est pas modifiée", async () => {
    const { db, ids, exported } = await source();
    const before = await stateOf(db);
    const file = JSON.parse(exported.text) as { format: string; formatVersion: number; exportedAt: string; content: Record<string, Array<{ id: string; deletedAt?: string }>> };
    expect(file.format).toBe(BACKUP_FORMAT);
    expect(file.formatVersion).toBe(BACKUP_FORMAT_VERSION);
    expect(file.exportedAt).toBe("2026-12-03T09:05:00.000Z");
    expect(exported.fileName).toMatch(/^agendo-2026-12-0[34]\.json$/);
    const ids_ = (name: string) => (file.content[name] ?? []).map((r) => r.id);
    expect(ids_("subjects")).toEqual(expect.arrayContaining([ids.maths.id, ids.french.id, ids.english.id]));
    expect(ids_("periods").sort()).toEqual([ids.p1.id, ids.p2.id].sort());
    expect(ids_("courses")).toHaveLength(2);
    expect(ids_("courseExceptions")).toEqual([ids.cancelled.id]);
    expect(ids_("homework")).toHaveLength(3);
    expect(file.content["homework"]?.find((h) => h.id === ids.trashedHomework.id)?.deletedAt).toBeDefined();
    expect(ids_("grades")).toHaveLength(3);
    expect(ids_("assessments")).toEqual([ids.test.id]);
    expect(ids_("teachers")).toEqual([ids.teacher.id]);
    expect(ids_("holidays")).toEqual([ids.holiday.id]);
    expect(ids_("goals")).toEqual([ids.goal.id]);
    expect(ids_("profile")).toHaveLength(1);
    expect(file.content["deletionLog"]).toHaveLength(1);
    // Le fichier se dit sauvegarde de cet instant ; la base, elle, n'est notée qu'après le téléchargement
    expect((file.content as unknown as { settings: { lastBackupAt: string } }).settings.lastBackupAt).toBe("2026-12-03T09:05:00.000Z");
    expect(exported.warnings).toEqual([{ code: "plainText" }]);
    expect(await stateOf(db)).toEqual(before);
  });

  it("markExported note la date du dernier export et garde les autres réglages", async () => {
    const { db, exported } = await source();
    const before = await db.repositories.settings.get();
    await markExported(db, exported.exportedAt);
    const after = await db.repositories.settings.get();
    expect(after).toMatchObject({ ...before, lastBackupAt: "2026-12-03T09:05:00.000Z", updatedAt: expect.any(String) as string });
  });

  it("sans réglages enregistrés : réglages par défaut, plus la date", async () => {
    const db = await openReady(testEnv());
    await markExported(db, "2026-12-03T09:05:00.000Z" as never);
    expect(await db.repositories.settings.get()).toMatchObject({ language: "fr", theme: "auto", lastBackupAt: "2026-12-03T09:05:00.000Z" });
    const exported = await exportData(db);
    expect(JSON.parse(exported.text)).toMatchObject({ content: { settings: { lastBackupAt: exported.exportedAt } } });
  });

  it("base sans réglages : fichier sans réglages (rien n'est inventé)", async () => {
    const db = await openReady(testEnv());
    const exported = await exportData(db);
    expect((JSON.parse(exported.text) as { content: object }).content).not.toHaveProperty("settings");
  });
});

describe("restauration sur un nouvel appareil : tout revient, relations comprises", () => {
  it("matières ↔ cours ↔ devoirs, périodes ↔ notes, évaluation ↔ note, corbeille et journal identiques", async () => {
    const origin = await source();
    const target = await openReady(testEnv());
    const ready = await prepared(target, origin.exported.text);
    expect(ready.preview.replacesData).toBe(false);
    expect(ready.profile?.firstName).toBe("Léa");
    expect(ready.preview.incoming.grades).toEqual({ live: 3, deleted: 0 });
    expect(ready.preview.incoming.homework).toEqual({ live: 2, deleted: 1 });

    await restoreFromFile(target, ready, false);
    const restored = await target.readDataset();
    const original = await origin.db.readDataset();
    expect(restored).toEqual({ ...original, settings: { ...original.settings, lastBackupAt: "2026-12-03T09:05:00.000Z", deviceId: target.ctx.deviceId } });
    expect(await target.ctx.db.deletionLog.toArray()).toEqual(await origin.db.ctx.db.deletionLog.toArray());

    // Relations vérifiées une à une
    const { ids } = origin;
    const homework = await target.repositories.homework.get(ids.linkedHomework.id);
    const course = await target.repositories.courses.get(homework?.courseId as Id);
    expect(course?.subjectId).toBe(ids.maths.id);
    expect(course).toMatchObject({ teacherId: ids.teacher.id, room: "B204", week: "A" });
    const grades = await target.repositories.grades.list();
    expect(grades.map((g) => [g.subjectId, g.periodId, g.assessmentId, g.value]).sort()).toEqual(
      [
        [ids.maths.id, ids.p1.id, ids.test.id, 525],
        [ids.maths.id, ids.p2.id, undefined, 450],
        [ids.french.id, ids.p1.id, undefined, 500],
      ].sort(),
    );
    const periods = await target.repositories.periods.listByYear(ids.year.id);
    expect(periods.map((p) => p.id)).toEqual([ids.p1.id, ids.p2.id]);
    expect((await target.repositories.courseExceptions.get(ids.cancelled.id))?.courseId).toBe(ids.mathsCourse.id);
    expect(await target.readDataset().then((data) => data.settings?.currentYearId)).toBe(ids.year.id);

    // La corbeille reste restaurable
    await target.repositories.homework.restore(ids.trashedHomework.id);
    expect((await target.repositories.homework.get(ids.trashedHomework.id))?.deletedAt).toBeUndefined();

    // Aucune incohérence après réouverture
    target.close();
  });
});

describe("restauration sur un appareil qui a déjà des données : copie de sécurité et annulation sans perte", () => {
  it("aperçu exact, remplacement, copie automatique, puis « Annuler » rend exactement l'état d'avant", async () => {
    const origin = await source();
    // Appareil de destination : sa propre année, modifiée ensuite
    const env = testEnv();
    const target = await openReady(env);
    const mine = await fillSchoolYear(target);
    await target.repositories.grades.remove(mine.grades[2]?.id as Id);
    const before = await stateOf(target);

    const ready = await prepared(target, origin.exported.text);
    expect(ready.preview.replacesData).toBe(true);
    expect(ready.preview.current.grades).toEqual({ live: 2, deleted: 1 });
    expect(ready.warnings).toEqual([{ code: "replacesData" }]);
    // L'aperçu ne modifie rien
    expect(await stateOf(target)).toEqual(before);

    const snapshotId = await restoreFromFile(target, ready, false);
    const afterRestore = await stateOf(target);
    expect(afterRestore.data.subjects.map((s) => s.id).sort()).toEqual([origin.ids.maths.id, origin.ids.french.id, origin.ids.english.id].sort());
    expect(afterRestore.snapshots).toBe(1);
    const [copy] = await target.listSnapshots();
    expect(copy).toMatchObject({ id: snapshotId, reason: "beforeImport", restorable: true });
    expect(copy?.counts.grades).toEqual({ live: 2, deleted: 1 });

    // Annuler : on retrouve exactement les données d'avant (corbeille et journal compris)
    const redoId = await restoreCopy(target, snapshotId);
    const undone = await stateOf(target);
    expect(undone.data).toEqual(before.data);
    expect(undone.log).toEqual(before.log);
    // … et les données restaurées ne sont pas perdues non plus : elles sont dans une copie
    await restoreCopy(target, redoId);
    expect((await stateOf(target)).data).toEqual(afterRestore.data);

    // Après réouverture : tout est toujours là, sans incohérence
    target.close();
    const reopened = await openReady(env);
    expect(reopened.integrityIssues).toEqual([]);
    expect((await reopened.readDataset()).grades).toHaveLength(3);
  });
});

describe("fichiers invalides, incomplets ou incompatibles : refusés, RIEN n'est modifié", () => {
  async function refused(text: string, expected: RegExp, size?: number) {
    const target = await openReady(testEnv());
    await fillSchoolYear(target);
    const before = await stateOf(target);
    const file = fileOf(text);
    if (size !== undefined) Object.defineProperty(file, "size", { value: size });
    const result = await prepareRestore(target, file);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).toMatch(expected);
    expect(result.message).toContain("Rien n'a été modifié.");
    expect(await stateOf(target)).toEqual(before);
  }

  it("fichier abîmé (JSON coupé), vide, ou qui n'est pas une sauvegarde", async () => {
    const { exported } = await source();
    await refused(exported.text.slice(0, exported.text.length / 2), /abîmé/);
    await refused("", /vide/);
    await refused(JSON.stringify({ hello: "world" }), /n'est pas une sauvegarde Agendo/);
    await refused("[1,2,3]", /n'est pas une sauvegarde Agendo/);
  });

  it("fichier incomplet : une collection manque, un champ obligatoire manque, une note sans valeur", async () => {
    const { exported } = await source();
    const file = JSON.parse(exported.text) as { content: Record<string, unknown> };
    const withoutGrades = structuredClone(file);
    delete withoutGrades.content["grades"];
    await refused(JSON.stringify(withoutGrades), /données invalides/);
    const noVersion = structuredClone(file) as Record<string, unknown>;
    delete noVersion["formatVersion"];
    await refused(JSON.stringify(noVersion), /Version de sauvegarde non reconnue/);
    const badGrade = structuredClone(file);
    const grades = badGrade.content["grades"] as Array<Record<string, unknown>>;
    delete (grades[0] as Record<string, unknown>)["value"];
    await refused(JSON.stringify(badGrade), /données invalides/);
    const unknownField = structuredClone(file);
    ((unknownField.content["subjects"] as Array<Record<string, unknown>>)[0] as Record<string, unknown>)["piege"] = "<script>";
    await refused(JSON.stringify(unknownField), /données invalides/);
  });

  it("fichiers incompatibles : version plus récente, ancienne application, export brut, doublons, trop gros", async () => {
    const { exported } = await source();
    const file = JSON.parse(exported.text) as { formatVersion: number; content: Record<string, unknown[]> };
    await refused(JSON.stringify({ ...file, formatVersion: BACKUP_FORMAT_VERSION + 1 }), /version plus récente/);
    await refused(JSON.stringify({ application: "agenda-chavanne", exporteLe: "2026-01-01", donnees: {} }), /ancienne application/);
    await refused(JSON.stringify({ format: "agendo-raw-export", tables: {} }), /export brut/);
    const twice = structuredClone(file);
    twice.content["subjects"]?.push(twice.content["subjects"][0]);
    await refused(JSON.stringify(twice), /en double/);
    await refused(exported.text, /trop volumineux/, MAX_BACKUP_BYTES + 1);
  });
});

describe("tout ou rien : aucune restauration partielle", () => {
  it("incohérences : refusées sans accord (rien ne change) ; acceptées avec l'accord, pour le nombre affiché", async () => {
    const { exported } = await source();
    const file = JSON.parse(exported.text) as { content: { grades: Array<{ periodId: string }> } };
    // Note rattachée à une période qui n'existe pas
    (file.content.grades[0] as { periodId: string }).periodId = "00000000-0000-4000-8000-0000000fffff";
    const target = await openReady(testEnv());
    await fillSchoolYear(target);
    const before = await stateOf(target);
    const ready = await prepared(target, JSON.stringify(file));
    expect(ready.preview.integrityIssues).toHaveLength(1);
    expect(ready.warnings.map((w) => w.code)).toEqual(["replacesData", "integrityIssues"]);

    const error = await restoreFromFile(target, ready, false).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RepositoryError);
    expect((error as RepositoryError).code).toBe("integrity");
    expect(await stateOf(target)).toEqual(before);

    await restoreFromFile(target, ready, true);
    expect((await target.readDataset()).grades).toHaveLength(3);
  });

  it("panne au milieu du remplacement (notes déjà effacées, place pleine) : tout est annulé, aucune copie gardée", async () => {
    const { exported } = await source();
    const target = await openReady(testEnv());
    await fillSchoolYear(target);
    const before = await stateOf(target);
    const ready = await prepared(target, exported.text);
    const grades = target.ctx.db.table("grades");
    const spy = vi.spyOn(grades, "bulkAdd").mockRejectedValueOnce(new DOMException("plein", "QuotaExceededError"));
    const error = await restoreFromFile(target, ready, false).catch((e: unknown) => e);
    spy.mockRestore();
    expect((error as RepositoryError).code).toBe("storageFull");
    expect(await stateOf(target)).toEqual(before);
    expect(await target.listSnapshots()).toEqual([]);
  });

  it("annulation impossible (copie disparue) : refus, rien ne change", async () => {
    const target = await openReady(testEnv());
    await fillSchoolYear(target);
    const before = await stateOf(target);
    const error = await restoreCopy(target, "00000000-0000-4000-8000-0000000ccccc").catch((e: unknown) => e);
    expect((error as RepositoryError).code).toBe("notFound");
    expect(await stateOf(target)).toEqual(before);
  });
});

describe("place disponible", () => {
  it("estimation du navigateur : suffisante, insuffisante ou inconnue", async () => {
    const { exported } = await source();
    const target = await openReady(testEnv());
    const text = exported.text;
    const ok = await prepareRestore(target, fileOf(text), { estimate: () => Promise.resolve({ usage: 0, quota: 10 ** 9 }) });
    const tight = await prepareRestore(target, fileOf(text), { estimate: () => Promise.resolve({ usage: 999, quota: 1000 }) });
    const unknown = await prepareRestore(target, fileOf(text), {});
    expect([ok, tight, unknown].map((r) => (r.ok ? r.prepared.room : r.message))).toEqual(["ok", "insufficient", "unknown"]);
  });
});
