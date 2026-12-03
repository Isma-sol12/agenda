/* =========================================================
   Écritures de l'horaire avec la VRAIE base (fake-indexeddb) :
   persistance (fermer et rouvrir), relations avec les matières,
   enseignants retrouvés ou créés, tout ou rien, stockage plein.
   ========================================================= */
import { describe, expect, it, vi } from "vitest";
import { must } from "../../../tests/fixtures/domain";
import { openReady, testEnv } from "../../../tests/fixtures/db";
import { fillSchoolYear } from "../../../tests/fixtures/school-year";
import { RepositoryError } from "../../db/errors";
import type { ReadyDatabase } from "../../db/open";
import type { LocalDate, LocalTime } from "../../domain/schemas/common";
import { daySchedule } from "../../services/queries/schedule";
import { addHoliday, clearException, deleteCourse, removeHoliday, resetSlots, resolveTeacher, restoreCourse, restoreHoliday, saveCourse, saveSlots, setException, setWeekLetter } from "./actions";
import type { CourseInput } from "./course-form";
import { scheduleDataOf } from "./useSchedule";

const d = (s: string) => s as LocalDate;
const tm = (s: string) => s as LocalTime;

async function device() {
  const env = testEnv();
  const db = await openReady(env);
  const ids = await fillSchoolYear(db);
  return { env, db, ids };
}

const quota = () => new DOMException("plein", "QuotaExceededError");

async function snapshot(db: ReadyDatabase) {
  const data = await db.readDataset();
  return JSON.stringify({ ...data, settings: data.settings && { ...data.settings, updatedAt: "" } });
}

describe("cours : ajouter, modifier, supprimer", () => {
  it("ajout : enregistré dans l'année affichée, retrouvé après fermeture et réouverture de l'app", async () => {
    const { env, db, ids } = await device();
    const input: CourseInput = { subjectId: ids.maths.id, weekday: 3, start: tm("10:10"), end: tm("11:45"), slotNames: ["H3", "H4"], week: "AB", room: "D305", teacherName: "M. Rossi" };
    const course = await saveCourse(db, input, { yearId: ids.year.id });
    db.close();
    const reopened = await openReady(env);
    const stored = await reopened.repositories.courses.get(course.id);
    expect(stored).toMatchObject({ yearId: ids.year.id, subjectId: ids.maths.id, weekday: 3, start: "10:10", end: "11:45", slotNames: ["H3", "H4"], room: "D305", source: "manual" });
    const teacher = await reopened.repositories.teachers.get(must(must(stored).teacherId));
    expect(teacher?.displayName).toBe("M. Rossi");
    // Mercredi 2 décembre 2026 : le cours apparaît, avec sa matière
    const day = daySchedule(await reopened.readDataset(), d("2026-12-02"));
    expect(day.kind === "school" && day.courses.map((c) => [c.subject.id, c.start])).toEqual([[ids.maths.id, "10:10"]]);
  });

  it("enseignant : retrouvé par son nom (majuscules et accents ignorés), jamais en double ; aucun nom : aucun", async () => {
    const { db, ids } = await device();
    expect(await db.transaction(async () => await resolveTeacher(db, "mme keller"))).toBe(ids.teacher.id);
    expect(await resolveTeacher(db, undefined)).toBeUndefined();
    const created = await db.transaction(async () => await resolveTeacher(db, "M. Duval"));
    expect(await db.transaction(async () => await resolveTeacher(db, "m. duval"))).toBe(created);
    expect((await db.repositories.teachers.list()).map((x) => x.displayName).sort()).toEqual(["M. Duval", "Mme Keller"]);
  });

  it("modification : champs effacés vraiment (salle, enseignant, plages), révision vérifiée", async () => {
    const { db, ids } = await device();
    const updated = await saveCourse(db, { subjectId: ids.maths.id, weekday: 1, start: tm("13:30"), end: tm("14:15"), week: "B" }, { course: ids.mathsCourse });
    expect(updated).toMatchObject({ weekday: 1, start: "13:30", week: "B", rev: ids.mathsCourse.rev + 1 });
    expect(updated.room).toBeUndefined();
    expect(updated.teacherId).toBeUndefined();
    // Deuxième modification avec l'ancienne révision (autre onglet) : refusée, rien n'est écrit
    const error = await saveCourse(db, { subjectId: ids.maths.id, weekday: 2, start: tm("08:00"), end: tm("09:00"), week: "AB" }, { course: ids.mathsCourse }).catch((e: unknown) => e);
    expect((error as RepositoryError).code).toBe("conflict");
    expect((await db.repositories.courses.get(ids.mathsCourse.id))?.weekday).toBe(1);
  });

  it("suppression : ses exceptions partent avec lui, le devoir lié reste (détaché) ; « Annuler » ramène le cours et ses exceptions", async () => {
    const { db, ids } = await device();
    await deleteCourse(db, ids.mathsCourse);
    expect(await db.repositories.courses.get(ids.mathsCourse.id)).toBeUndefined();
    expect(await db.repositories.courseExceptions.get(ids.cancelled.id)).toBeUndefined();
    const homework = await db.repositories.homework.get(ids.linkedHomework.id);
    expect(homework?.subjectId).toBe(ids.maths.id);
    expect(homework?.courseId).toBeUndefined();
    await restoreCourse(db, ids.mathsCourse.id);
    expect(await db.repositories.courses.get(ids.mathsCourse.id)).toBeDefined();
    expect(await db.repositories.courseExceptions.get(ids.cancelled.id)).toBeDefined();
  });

  it("matière supprimée entre-temps : le cours est refusé, rien n'est écrit (relation garantie)", async () => {
    const { db, ids } = await device();
    const before = await snapshot(db);
    const error = await saveCourse(db, { subjectId: "00000000-0000-4000-8000-00000000ffff" as never, weekday: 1, start: tm("08:00"), end: tm("09:00"), week: "AB", teacherName: "Nouveau prof" }, { yearId: ids.year.id }).catch((e: unknown) => e);
    expect((error as RepositoryError).code).toBe("integrity");
    // L'enseignant créé dans la même transaction n'est PAS resté
    expect(await snapshot(db)).toBe(before);
  });

  it("stockage plein : refus « storageFull », ni cours ni enseignant écrits", async () => {
    const { db, ids } = await device();
    const before = await snapshot(db);
    const spy = vi.spyOn(db.ctx.db.table("courses"), "add").mockRejectedValueOnce(quota());
    const error = await saveCourse(db, { subjectId: ids.french.id, weekday: 4, start: tm("08:00"), end: tm("09:00"), week: "AB", teacherName: "Mme Costa" }, { yearId: ids.year.id }).catch((e: unknown) => e);
    spy.mockRestore();
    expect((error as RepositoryError).code).toBe("storageFull");
    expect(await snapshot(db)).toBe(before);
  });
});

describe("cours annulé ou déplacé une date précise", () => {
  it("annulé le 7 décembre seulement ; puis déplacé (exception remplacée) ; puis rétabli", async () => {
    const { db, ids } = await device();
    const settingsA = await setWeekLetter(db, d("2026-12-07"), "A");
    expect(settingsA).toBeUndefined();
    const cancelled = await setException(db, ids.mathsCourse, d("2026-12-07"), { kind: "cancelled" });
    let data = await db.readDataset();
    const status = (date: string) => {
      const day = daySchedule(data, d(date));
      return day.kind === "school" ? day.courses.find((c) => c.course.id === ids.mathsCourse.id) : undefined;
    };
    expect(status("2026-12-07")?.status).toBe("cancelled");
    expect(status("2026-12-21")).toBeUndefined(); // vacances de Noël saisies
    expect(status("2027-01-04")?.status).toBe("scheduled"); // une autre semaine A : normal

    const moved = await setException(db, ids.mathsCourse, d("2026-12-07"), { kind: "moved", newStart: tm("13:30"), newEnd: tm("14:15"), newRoom: "B104" }, cancelled);
    expect(moved.id).toBe(cancelled.id);
    data = await db.readDataset();
    expect(status("2026-12-07")).toMatchObject({ status: "moved", start: "13:30", end: "14:15", room: "B104" });
    expect(data.courseExceptions.filter((e) => e.deletedAt === undefined)).toHaveLength(2);

    const back = await setException(db, ids.mathsCourse, d("2026-12-07"), { kind: "cancelled" }, moved);
    expect(back.newStart).toBeUndefined();
    expect(back.newRoom).toBeUndefined();

    await clearException(db, back);
    data = await db.readDataset();
    expect(status("2026-12-07")?.status).toBe("scheduled");
  });

  it("stockage plein : l'annulation n'est pas écrite", async () => {
    const { db, ids } = await device();
    const before = await snapshot(db);
    const spy = vi.spyOn(db.ctx.db.table("courseExceptions"), "add").mockRejectedValueOnce(quota());
    const error = await setException(db, ids.mathsCourse, d("2026-12-14"), { kind: "cancelled" }).catch((e: unknown) => e);
    spy.mockRestore();
    expect((error as RepositoryError).code).toBe("storageFull");
    expect(await snapshot(db)).toBe(before);
  });
});

describe("semaine A/B", () => {
  it("« cette semaine est A » ou « B » : référence = un lundi de semaine A ; « je ne sais pas » l'efface ; le reste des réglages est gardé", async () => {
    const { db, ids } = await device();
    await setWeekLetter(db, d("2026-12-03"), "A");
    expect((await db.repositories.settings.get())?.weekAReference).toBe("2026-11-30");
    await setWeekLetter(db, d("2026-12-03"), "B");
    const settings = await db.repositories.settings.get();
    expect(settings?.weekAReference).toBe("2026-11-23");
    expect(settings?.currentYearId).toBe(ids.year.id);
    const data = await db.readDataset();
    // Lundi 30 novembre est une semaine B : le cours de maths (semaine A) n'a pas lieu
    const day = daySchedule(data, d("2026-11-30"));
    expect(day.kind === "school" && day.courses).toEqual([]);
    await setWeekLetter(db, d("2026-12-03"), undefined);
    expect((await db.repositories.settings.get())?.weekAReference).toBeUndefined();
    const unknown = daySchedule(await db.readDataset(), d("2026-11-30"));
    expect(unknown.kind === "school" && unknown.courses.map((c) => c.weekUncertain)).toEqual([true]);
  });
});

describe("plages horaires et vacances", () => {
  it("confirmer les plages du profil, les modifier, puis revenir au profil", async () => {
    const { db } = await device();
    const before = scheduleDataOf(await db.readDataset());
    expect(before.slots.kind).toBe("verified");
    const saved = await saveSlots(db, before.slotKey, before.slots.slots);
    expect(saved).toMatchObject({ schoolKey: "andre-chavanne", confirmedByUser: true });
    const edited = await saveSlots(db, before.slotKey, [{ name: "H1", start: tm("07:50"), end: tm("08:35") }], saved);
    expect(edited.id).toBe(saved.id);
    const after = scheduleDataOf(await db.readDataset());
    expect(after.slots).toMatchObject({ kind: "saved", slots: [{ start: "07:50" }] });
    await resetSlots(db, edited);
    expect(scheduleDataOf(await db.readDataset()).slots.kind).toBe("verified");
  });

  it("vacances saisies : ajoutées (source « manual »), supprimées, rétablies", async () => {
    const { db } = await device();
    const holiday = await addHoliday(db, { label: "Vacances d'automne", start: d("2026-10-19"), end: d("2026-10-23") });
    expect(holiday.source).toBe("manual");
    expect(daySchedule(await db.readDataset(), d("2026-10-20")).kind).toBe("holiday");
    await removeHoliday(db, holiday.id);
    expect(daySchedule(await db.readDataset(), d("2026-10-20")).kind).toBe("school");
    await restoreHoliday(db, holiday.id);
    expect(daySchedule(await db.readDataset(), d("2026-10-20")).kind).toBe("holiday");
  });
});

describe("données de l'onglet", () => {
  it("année des réglages, sinon la plus récente ; matières visibles ; enseignants proposés et affichés", async () => {
    const { db, ids } = await device();
    await db.repositories.subjects.archive(ids.english.id);
    await db.repositories.teachers.archive(ids.teacher.id);
    const data = scheduleDataOf(await db.readDataset());
    expect(data.year?.id).toBe(ids.year.id);
    expect(data.subjects.map((s) => s.id)).not.toContain(ids.english.id);
    expect(data.teachers).toEqual([]);
    expect(data.allTeachers.map((x) => x.id)).toEqual([ids.teacher.id]);
    const withoutSettings = await db.readDataset();
    delete withoutSettings.settings;
    const noSettings = scheduleDataOf(withoutSettings);
    expect(noSettings.year?.id).toBe(ids.year.id);
  });
});

describe("année affichée", () => {
  it("année choisie dans les réglages, sinon la plus récente (triées par début)", async () => {
    const { db, ids } = await device();
    const next = await db.repositories.years.create({ label: "2027-2028", start: "2027-08-23" as LocalDate, end: "2028-06-23" as LocalDate });
    const data = await db.readDataset();
    expect(scheduleDataOf(data).year?.id).toBe(ids.year.id);
    delete data.settings;
    expect(scheduleDataOf(data).year?.id).toBe(next.id);
  });
});
