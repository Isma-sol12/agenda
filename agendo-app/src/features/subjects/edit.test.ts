/* =========================================================
   Modifier et archiver une matière, avec la VRAIE base (fake-indexeddb) :
   nom du catalogue gardé traduit, salle et enseignant, tout ou rien,
   archivage sans perte (les cours restent liés), réactivation.
   ========================================================= */
import { describe, expect, it, vi } from "vitest";
import { openReady, seed, testEnv } from "../../../tests/fixtures/db";
import { make, must } from "../../../tests/fixtures/domain";
import { RepositoryError } from "../../db/errors";
import { emptyDataset } from "../../domain/dataset";
import type { Color, Icon } from "../../domain/schemas/common";
import { archiveSubject, checkSubjectEdit, editValuesOf, unarchiveSubject, updateSubject, type SubjectEditValues } from "./edit";

const rossi = make.teacher({ displayName: "M. Rossi" });
const maths = make.subject({ catalogKey: "maths", room: "D305", teacherId: rossi.id });
const base: SubjectEditValues = { name: "Mathématiques", color: maths.color, icon: maths.icon, room: "", teacher: "" };

describe("valeurs et contrôle", () => {
  it("valeurs de départ : nom affiché, salle, enseignant ; vides si inconnus", () => {
    expect(editValuesOf(maths, [rossi])).toEqual({ name: "Mathématiques", color: maths.color, icon: maths.icon, room: "D305", teacher: "M. Rossi" });
    const own = make.subject({ catalogKey: undefined, customName: "Robotique" });
    expect(editValuesOf(own, [])).toMatchObject({ name: "Robotique", room: "", teacher: "" });
  });

  it("nom du catalogue inchangé : reste traduit (pas de nom personnalisé) ; autre nom : personnalisé", () => {
    expect(checkSubjectEdit(maths, base)).toEqual({ ok: true, change: { customName: undefined, color: maths.color, icon: maths.icon, room: undefined, teacherName: undefined } });
    expect(checkSubjectEdit(maths, { ...base, name: " Maths   fortes ", room: " B1 ", teacher: " Mme  Costa " })).toMatchObject({ ok: true, change: { customName: "Maths fortes", room: "B1", teacherName: "Mme Costa" } });
    const own = make.subject({ catalogKey: undefined, customName: "Robotique" });
    expect(checkSubjectEdit(own, { ...base, name: "Robotique" })).toMatchObject({ ok: true, change: { customName: "Robotique" } });
  });

  it("refus : nom vide, salle ou nom d'enseignant trop longs", () => {
    expect(checkSubjectEdit(maths, { ...base, name: "  " })).toEqual({ ok: false, error: "Donne un nom à la matière." });
    expect(checkSubjectEdit(maths, { ...base, room: "x".repeat(21) })).toMatchObject({ ok: false, error: expect.stringContaining("20 caractères") });
    expect(checkSubjectEdit(maths, { ...base, teacher: "y".repeat(41) })).toMatchObject({ ok: false, error: expect.stringContaining("40 caractères") });
  });
});

async function device() {
  const env = testEnv();
  const db = await openReady(env);
  const subject = make.subject({ catalogKey: "maths", room: "D305" });
  const course = make.course({ subjectId: subject.id });
  await seed(db.ctx.db, { ...emptyDataset(), teachers: [rossi], subjects: [subject], courses: [course] });
  const stored = await db.repositories.subjects.get(subject.id);
  return { env, db, subject: must(stored), course };
}

describe("écritures", () => {
  it("modification : enregistrée, enseignant existant retrouvé (casse et accents), salle effacée ; persistante", async () => {
    const { env, db, subject } = await device();
    const updated = await updateSubject(db, subject, { customName: "Maths fortes", color: "#22D3EE" as Color, icon: "🧮" as Icon, room: undefined, teacherName: "m. rossi" });
    expect(updated).toMatchObject({ customName: "Maths fortes", color: "#22D3EE", icon: "🧮", teacherId: rossi.id, rev: subject.rev + 1 });
    expect(updated.room).toBeUndefined();
    expect(await db.repositories.teachers.list()).toHaveLength(1);
    db.close();
    const reopened = await openReady(env);
    expect(await reopened.repositories.subjects.get(subject.id)).toMatchObject({ customName: "Maths fortes", teacherId: rossi.id });
  });

  it("nouvel enseignant créé dans la même transaction ; stockage plein : ni matière ni enseignant écrits", async () => {
    const { db, subject } = await device();
    const spy = vi.spyOn(db.ctx.db.table("subjects"), "put").mockRejectedValueOnce(new DOMException("plein", "QuotaExceededError"));
    const error = await updateSubject(db, subject, { customName: undefined, color: subject.color, icon: subject.icon, room: "B1", teacherName: "Mme Costa" }).catch((e: unknown) => e);
    spy.mockRestore();
    expect((error as RepositoryError).code).toBe("storageFull");
    expect(await db.repositories.teachers.list()).toHaveLength(1);
    expect(await db.repositories.subjects.get(subject.id)).toMatchObject({ rev: subject.rev, room: "D305" });
    const ok = await updateSubject(db, subject, { customName: undefined, color: subject.color, icon: subject.icon, room: "B1", teacherName: "Mme Costa" });
    const costa = (await db.repositories.teachers.list()).find((x) => x.displayName === "Mme Costa");
    expect(ok.teacherId).toBe(costa?.id);
  });

  it("archiver puis réactiver : rien n'est supprimé, le cours reste lié ; révision vérifiée", async () => {
    const { db, subject, course } = await device();
    const archived = await archiveSubject(db, subject);
    expect(archived.archivedAt).toBeDefined();
    expect(await db.repositories.courses.get(course.id)).toMatchObject({ subjectId: subject.id });
    expect(((await unarchiveSubject(db, subject).catch((e: unknown) => e)) as RepositoryError).code).toBe("conflict");
    const back = await unarchiveSubject(db, archived);
    expect(back.archivedAt).toBeUndefined();
  });
});
