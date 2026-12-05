/* =========================================================
   Écritures des devoirs avec la VRAIE base (fake-indexeddb) :
   persistance (fermer et rouvrir l'app), annulations exactes, conflits
   entre onglets, stockage plein, relations avec les matières et les
   cours ; compatibilité avec la base et les sauvegardes existantes
   (aucune nouvelle version de la base ni du format de sauvegarde).
   ========================================================= */
import { describe, expect, it, vi } from "vitest";
import { must } from "../../../tests/fixtures/domain";
import { openReady, testEnv } from "../../../tests/fixtures/db";
import { fillSchoolYear } from "../../../tests/fixtures/school-year";
import { RepositoryError } from "../../db/errors";
import { MIGRATIONS, latestVersion } from "../../db/migrations";
import type { ReadyDatabase } from "../../db/open";
import { checkIntegrity } from "../../domain/relations";
import { BACKUP_FORMAT_VERSION } from "../../domain/schemas/backup";
import type { LocalDate } from "../../domain/schemas/common";
import { parseBackupText, serializeBackup } from "../../services/backup/format";
import { addHomework, deleteHomework, restoreHomework, setHomeworkDone, undoDone, updateHomework } from "./actions";
import { badgeCount, homeworkSections } from "./homework";
import type { HomeworkInput } from "./homework-form";

const d = (s: string) => s as LocalDate;

async function device() {
  const env = testEnv();
  const db = await openReady(env);
  const ids = await fillSchoolYear(db);
  return { env, db, ids };
}

const quota = () => new DOMException("plein", "QuotaExceededError");

/** Tout le contenu de la base (pour vérifier que rien n'a changé). */
async function snapshot(db: ReadyDatabase) {
  return JSON.stringify(await db.readDataset());
}

const input = (o: Partial<HomeworkInput> & Pick<HomeworkInput, "subjectId">): HomeworkInput => ({ text: "Série 3, ex. 1 à 8", dueDate: d("2026-12-07"), priority: 2, ...o });

describe("ajouter, modifier", () => {
  it("ajout : enregistré, retrouvé après fermeture et réouverture de l'app (hors ligne : tout est sur l'appareil)", async () => {
    const { env, db, ids } = await device();
    const saved = await addHomework(db, input({ subjectId: ids.maths.id, text: "Lire\nle chapitre 3", priority: 3 }));
    expect(saved).toMatchObject({ subjectId: ids.maths.id, text: "Lire\nle chapitre 3", dueDate: "2026-12-07", priority: 3, rev: 1 });
    expect(saved).not.toHaveProperty("doneAt");
    expect(saved).not.toHaveProperty("courseId");
    db.close();
    const reopened = await openReady(env);
    expect(await reopened.repositories.homework.get(saved.id)).toEqual(saved);
  });
  it("ajout depuis un cours : lié au cours ; un cours d'une autre matière est refusé et rien n'est écrit", async () => {
    const { db, ids } = await device();
    const linked = await addHomework(db, input({ subjectId: ids.maths.id }), ids.mathsCourse.id);
    expect(linked.courseId).toBe(ids.mathsCourse.id);
    const before = await snapshot(db);
    const error = await addHomework(db, input({ subjectId: ids.maths.id }), ids.frenchCourse.id).catch((e: unknown) => e);
    expect((error as RepositoryError).code).toBe("integrity");
    expect(await snapshot(db)).toBe(before);
  });
  it("matière inconnue : refusé, rien n'est écrit", async () => {
    const { db, ids } = await device();
    const before = await snapshot(db);
    const error = await addHomework(db, input({ subjectId: ids.trashedHomework.id })).catch((e: unknown) => e);
    expect((error as RepositoryError).code).toBe("integrity");
    expect(await snapshot(db)).toBe(before);
  });
  it("modification : champs changés, état « fait » gardé, lien au cours gardé si la matière ne change pas", async () => {
    const { db, ids } = await device();
    const { saved: done } = await setHomeworkDone(db, ids.linkedHomework, true);
    const edited = await updateHomework(db, done, input({ subjectId: ids.maths.id, text: "Ex. 4 à 9", dueDate: d("2026-12-14"), priority: 1 }));
    expect(edited).toMatchObject({ text: "Ex. 4 à 9", dueDate: "2026-12-14", priority: 1, courseId: ids.mathsCourse.id, doneAt: done.doneAt, rev: done.rev + 1 });
  });
  it("changement de matière : le lien au cours (autre matière) est retiré, l'écriture passe, la base reste cohérente", async () => {
    const { db, ids } = await device();
    const edited = await updateHomework(db, ids.linkedHomework, input({ subjectId: ids.french.id }));
    expect(edited.subjectId).toBe(ids.french.id);
    expect(edited).not.toHaveProperty("courseId");
    expect(checkIntegrity(await db.readDataset())).toEqual([]);
  });
  it("devoir modifié entre-temps (autre onglet) : conflit, rien n'est écrasé", async () => {
    const { db, ids } = await device();
    const other = await updateHomework(db, ids.frenchHomework, input({ subjectId: ids.french.id, text: "Version de l'autre onglet" }));
    const before = await snapshot(db);
    const error = await updateHomework(db, ids.frenchHomework, input({ subjectId: ids.french.id, text: "Version périmée" })).catch((e: unknown) => e);
    expect((error as RepositoryError).code).toBe("conflict");
    expect(await snapshot(db)).toBe(before);
    expect((await db.repositories.homework.get(other.id))?.text).toBe("Version de l'autre onglet");
  });
  it("stockage plein : ni ajout ni modification écrits", async () => {
    const { db, ids } = await device();
    const before = await snapshot(db);
    const add = vi.spyOn(db.ctx.db.table("homework"), "add").mockRejectedValueOnce(quota());
    expect(((await addHomework(db, input({ subjectId: ids.maths.id })).catch((e: unknown) => e)) as RepositoryError).code).toBe("storageFull");
    add.mockRestore();
    const put = vi.spyOn(db.ctx.db.table("homework"), "put").mockRejectedValueOnce(quota());
    expect(((await updateHomework(db, ids.frenchHomework, input({ subjectId: ids.french.id })).catch((e: unknown) => e)) as RepositoryError).code).toBe("storageFull");
    put.mockRestore();
    expect(await snapshot(db)).toBe(before);
  });
});

describe("fait / à faire, et « Annuler »", () => {
  it("marquer fait : date prise à l'horloge ; « Annuler » le remet exactement à faire", async () => {
    const { env, db, ids } = await device();
    env.clock.set("2026-12-03T16:45:00.000Z");
    const change = await setHomeworkDone(db, ids.frenchHomework, true);
    expect(change.previousDoneAt).toBeUndefined();
    expect(change.saved.doneAt).toBe("2026-12-03T16:45:00.000Z");
    await undoDone(db, change);
    const back = must(await db.repositories.homework.get(ids.frenchHomework.id));
    expect(back).not.toHaveProperty("doneAt");
    const { rev, updatedAt, ...content } = back;
    const { rev: r0, updatedAt: u0, ...original } = ids.frenchHomework;
    expect(content).toEqual(original);
    expect([rev, r0]).toEqual([3, 1]);
    expect(updatedAt >= u0).toBe(true);
  });
  it("remettre à faire un devoir fait : « Annuler » rend la MÊME date qu'avant (pas l'heure de l'annulation)", async () => {
    const { env, db, ids } = await device();
    env.clock.set("2026-12-01T18:00:00.000Z");
    const { saved: done } = await setHomeworkDone(db, ids.frenchHomework, true);
    env.clock.set("2026-12-03T09:00:00.000Z");
    const change = await setHomeworkDone(db, done, false);
    expect(change).toMatchObject({ previousDoneAt: "2026-12-01T18:00:00.000Z" });
    expect(change.saved).not.toHaveProperty("doneAt");
    await undoDone(db, change);
    expect((await db.repositories.homework.get(done.id))?.doneAt).toBe("2026-12-01T18:00:00.000Z");
  });
  it("déjà dans l'état demandé (double toucher) : rien n'est écrit, « Annuler » ne fait rien", async () => {
    const { db, ids } = await device();
    const before = await snapshot(db);
    const change = await setHomeworkDone(db, ids.frenchHomework, false);
    expect(change).toEqual({ saved: ids.frenchHomework, previousDoneAt: undefined });
    await undoDone(db, change);
    expect(await snapshot(db)).toBe(before);
  });
  it("devoir modifié entre-temps : ni « fait » ni « Annuler » n'écrasent l'autre onglet", async () => {
    const { db, ids } = await device();
    const change = await setHomeworkDone(db, ids.frenchHomework, true);
    await updateHomework(db, change.saved, input({ subjectId: ids.french.id, text: "Autre onglet" }));
    expect(((await undoDone(db, change).catch((e: unknown) => e)) as RepositoryError).code).toBe("conflict");
    expect(((await setHomeworkDone(db, ids.frenchHomework, true).catch((e: unknown) => e)) as RepositoryError).code).toBe("conflict");
  });
  it("les groupes et la pastille suivent : fait → section « Faits », plus compté ; annulé → de retour", async () => {
    const { db, ids } = await device();
    const today = d("2026-12-08"); // devoir de français à rendre ce jour-là
    const count = async () => badgeCount(await db.readDataset(), today);
    expect(await count()).toBe(2); // maths (07.12, en retard) + français (08.12)
    const change = await setHomeworkDone(db, ids.frenchHomework, true);
    expect(await count()).toBe(1);
    expect(homeworkSections(await db.readDataset(), today, { status: "done" }).flatMap((s) => s.items.map((i) => i.homework.id))).toEqual([ids.frenchHomework.id]);
    await undoDone(db, change);
    expect(await count()).toBe(2);
  });
});

describe("supprimer et « Annuler »", () => {
  it("suppression : à la corbeille, plus listé ni compté ; « Annuler » le rend tel qu'il était (après réouverture aussi)", async () => {
    const { env, db, ids } = await device();
    const today = d("2026-12-07");
    await deleteHomework(db, ids.linkedHomework.id);
    const data = await db.readDataset();
    expect(homeworkSections(data, today, { status: "all" }).flatMap((s) => s.items.map((i) => i.homework.id))).not.toContain(ids.linkedHomework.id);
    expect(badgeCount(data, today)).toBe(0);
    db.close();
    const reopened = await openReady(env);
    await restoreHomework(reopened, ids.linkedHomework.id);
    const back = must(await reopened.repositories.homework.get(ids.linkedHomework.id));
    expect(back).not.toHaveProperty("deletedAt");
    expect({ ...back, rev: 0, updatedAt: "" }).toEqual({ ...ids.linkedHomework, rev: 0, updatedAt: "" });
    expect(badgeCount(await reopened.readDataset(), today)).toBe(1);
  });
  it("stockage plein : la suppression n'est pas écrite", async () => {
    const { db, ids } = await device();
    const before = await snapshot(db);
    const spy = vi.spyOn(db.ctx.db.table("homework"), "put").mockRejectedValueOnce(quota());
    expect(((await deleteHomework(db, ids.frenchHomework.id).catch((e: unknown) => e)) as RepositoryError).code).toBe("storageFull");
    spy.mockRestore();
    expect(await snapshot(db)).toBe(before);
  });
  it("matière archivée : ses devoirs restent, modifiables ; une matière qui a des devoirs ne peut pas être supprimée", async () => {
    const { db, ids } = await device();
    const archived = await db.repositories.subjects.archive(ids.french.id);
    const kept = await updateHomework(db, ids.frenchHomework, input({ subjectId: archived.id, text: "Toujours là" }));
    expect(kept.subjectId).toBe(ids.french.id);
    const before = await snapshot(db);
    expect(await db.repositories.subjects.remove(ids.french.id)).toMatchObject({ kind: "blocked", canArchive: true, dependants: expect.arrayContaining([{ collection: "homework", id: ids.frenchHomework.id }]) as unknown });
    expect(await snapshot(db)).toBe(before);
  });
});

describe("compatibilité : base et sauvegardes existantes", () => {
  it("aucune nouvelle version : base en version 2, format de sauvegarde 2 (les devoirs existaient déjà dans le schéma)", () => {
    expect(latestVersion(MIGRATIONS)).toBe(2);
    expect(BACKUP_FORMAT_VERSION).toBe(2);
  });
  it("une base existante (devoirs créés avant 3.4) s'ouvre sans changement de version et ses devoirs sont listés", async () => {
    const { env, db, ids } = await device();
    db.close();
    const reopened = await openReady(env);
    expect(reopened.ctx.db.verno).toBe(2);
    expect(reopened.quarantined).toEqual([]);
    expect(homeworkSections(await reopened.readDataset(), d("2026-12-03"), { status: "todo" })).toMatchObject([
      { kind: "later", items: [{ homework: { id: ids.linkedHomework.id } }, { homework: { id: ids.frenchHomework.id } }] },
    ]);
  });
  it("devoirs créés en 3.4 (fait, lié à un cours, à la corbeille) : sauvegarde puis restauration sur un autre appareil, à l'identique", async () => {
    const { db, ids } = await device();
    await addHomework(db, input({ subjectId: ids.maths.id, text: "Nouveau\navec retour", priority: 3 }), ids.mathsCourse.id);
    await setHomeworkDone(db, ids.frenchHomework, true);
    const text = serializeBackup((await db.exportBackup()).backup).text;
    const parsed = parseBackupText(text);
    if (!parsed.ok) throw new Error("sauvegarde illisible");
    const other = await openReady(testEnv());
    await other.importBackup(parsed.backup.content);
    expect((await other.readDataset()).homework).toEqual((await db.readDataset()).homework);
  });
  it("une sauvegarde au format 1 avec des devoirs est toujours restaurable", async () => {
    const { db } = await device();
    const file = (await db.exportBackup()).backup;
    const parsed = parseBackupText(JSON.stringify({ ...file, formatVersion: 1 }));
    expect(parsed).toMatchObject({ ok: true, sourceFormatVersion: 1 });
    if (!parsed.ok) return;
    const other = await openReady(testEnv());
    await other.importBackup(parsed.backup.content);
    expect((await other.readDataset()).homework).toEqual((await db.readDataset()).homework);
  });
});
