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
import type { Homework } from "../../domain/schemas/homework";
import { daySchedule } from "../../services/queries/schedule";
import { weekLetterOf } from "../../domain/dates";
import { checkIntegrity } from "../../domain/relations";
import { addHoliday, clearException, deleteCourse, exceptionsOffDay, removeHoliday, resetSlots, resolveTeacher, removeWeekCorrection, restoreCourse, restoreHoliday, restoreWeekLetters, saveCourse, saveCourseChangingDay, saveSlots, setException, setWeekLetter, undoCourseChange, editCourse, isUndoable, type CourseChange } from "./actions";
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
    // Le devoir, resté intact, retrouve son cours (D14)
    expect((await db.repositories.homework.get(ids.linkedHomework.id))?.courseId).toBe(ids.mathsCourse.id);
  });
  it("changer la MATIÈRE d'un cours (D13) : devoirs liés gardés, avec leur matière, sans lien ; tout en une transaction", async () => {
    const { db, ids } = await device();
    const linkedDone = await db.repositories.homework.create({ subjectId: ids.maths.id, courseId: ids.mathsCourse.id, text: "Déjà fait", dueDate: d("2026-12-01"), priority: 2, doneAt: "2026-11-30T18:00:00.000Z" as never });
    const before = must(await db.repositories.homework.get(ids.linkedHomework.id));
    const course = must(await db.repositories.courses.get(ids.mathsCourse.id));
    const input: CourseInput = { subjectId: ids.french.id, weekday: course.weekday, start: course.start, end: course.end, week: course.week, room: "B204" };
    const saved = await saveCourse(db, input, { course });
    expect(saved.subjectId).toBe(ids.french.id);
    for (const [id, original] of [[ids.linkedHomework.id, before], [linkedDone.id, linkedDone]] as const) {
      const h = must(await db.repositories.homework.get(id));
      expect(h.courseId).toBeUndefined();
      expect({ ...h, courseId: original.courseId, rev: original.rev, updatedAt: original.updatedAt, updatedBy: original.updatedBy }).toEqual(original);
    }
    expect(checkIntegrity(await db.readDataset())).toEqual([]);
  });
  it("même matière (heure, semaine, salle changées) : le lien est gardé", async () => {
    const { db, ids } = await device();
    const course = must(await db.repositories.courses.get(ids.mathsCourse.id));
    await saveCourse(db, { subjectId: ids.maths.id, weekday: course.weekday, start: tm("13:30"), end: tm("14:15"), week: "AB", room: "C101" }, { course });
    expect((await db.repositories.homework.get(ids.linkedHomework.id))?.courseId).toBe(ids.mathsCourse.id);
  });
  it("changement de matière refusé (cours modifié entre-temps) ou échec d'écriture : les liens des devoirs restent intacts", async () => {
    const { db, ids } = await device();
    const course = must(await db.repositories.courses.get(ids.mathsCourse.id));
    const input: CourseInput = { subjectId: ids.french.id, weekday: course.weekday, start: course.start, end: course.end, week: course.week };
    await db.repositories.courses.update(course.id, { room: "Ailleurs" }, { expectedRev: course.rev });
    const before = await snapshot(db);
    await expect(saveCourse(db, input, { course })).rejects.toMatchObject({ code: "conflict" });
    expect(await snapshot(db)).toBe(before);
    const fresh = must(await db.repositories.courses.get(ids.mathsCourse.id));
    vi.spyOn(db.ctx.db.table("courses"), "put").mockRejectedValueOnce(quota());
    await expect(saveCourse(db, input, { course: fresh })).rejects.toBeInstanceOf(RepositoryError);
    expect(await snapshot(db)).toBe(before);
    vi.restoreAllMocks();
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
    expect(settingsA).toEqual({}); // réglages A/B d'avant : rien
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
  it("première fois : référence = un lundi de semaine A ; « je ne sais pas » efface tout ; le reste des réglages est gardé", async () => {
    const { db, ids } = await device();
    expect(await setWeekLetter(db, d("2026-12-03"), "B")).toEqual({});
    const settings = await db.repositories.settings.get();
    expect(settings?.weekAReference).toBe("2026-11-23");
    expect(settings?.weekLetterCorrections).toBeUndefined();
    expect(settings?.currentYearId).toBe(ids.year.id);
    // Lundi 30 novembre est une semaine B : le cours de maths (semaine A) n'a pas lieu
    const day = daySchedule(await db.readDataset(), d("2026-11-30"));
    expect(day.kind === "school" && day.courses).toEqual([]);
    expect(await setWeekLetter(db, d("2026-12-03"), undefined)).toEqual({ weekAReference: "2026-11-23" });
    const cleared = await db.repositories.settings.get();
    expect(cleared?.weekAReference).toBeUndefined();
    expect(cleared?.currentYearId).toBe(ids.year.id);
    const unknown = daySchedule(await db.readDataset(), d("2026-11-30"));
    expect(unknown.kind === "school" && unknown.courses.map((c) => c.weekUncertain)).toEqual([true]);
  });

  it("« à partir de cette semaine » (par défaut) : correction datée, les semaines d'avant ne changent pas ; « Annuler » rend l'état exact", async () => {
    const { db } = await device();
    await setWeekLetter(db, d("2026-12-03"), "A"); // référence : 30 novembre = A
    const before = await db.repositories.settings.get();
    const letters = async (dates: string[]) => {
      const data = await db.readDataset();
      return dates.map((x) => weekLetterOf(d(x), { reference: data.settings?.weekAReference, corrections: data.settings?.weekLetterCorrections }));
    };
    expect(await letters(["2026-12-14", "2027-01-04", "2027-01-11"])).toEqual(["A", "B", "A"]);
    // Reprise après Noël : le 4 janvier est en fait une semaine A
    const previous = await setWeekLetter(db, d("2027-01-06"), "A");
    expect(previous).toEqual({ weekAReference: "2026-11-30" });
    expect((await db.repositories.settings.get())?.weekLetterCorrections).toEqual([{ from: "2027-01-04", letter: "A" }]);
    expect(await letters(["2026-11-30", "2026-12-14", "2027-01-04", "2027-01-11"])).toEqual(["A", "A", "A", "B"]);
    // Même semaine corrigée une seconde fois : la correction est remplacée, pas doublée
    await setWeekLetter(db, d("2027-01-04"), "B");
    expect((await db.repositories.settings.get())?.weekLetterCorrections).toEqual([{ from: "2027-01-04", letter: "B" }]);
    await setWeekLetter(db, d("2026-10-26"), "B");
    expect((await db.repositories.settings.get())?.weekLetterCorrections?.map((c) => c.from)).toEqual(["2026-10-26", "2027-01-04"]);
    // Annuler : exactement l'état d'avant
    await restoreWeekLetters(db, previous);
    const after = await db.repositories.settings.get();
    expect({ ...after, updatedAt: undefined }).toEqual({ ...before, updatedAt: undefined });
  });

  it("« pour toute l'année » : nouvelle référence, corrections retirées ; retirer une correction", async () => {
    const { db } = await device();
    await setWeekLetter(db, d("2026-12-03"), "A");
    await setWeekLetter(db, d("2027-01-04"), "A");
    await setWeekLetter(db, d("2027-02-22"), "B");
    expect(await removeWeekCorrection(db, d("2027-01-04"))).toEqual({
      weekAReference: "2026-11-30",
      weekLetterCorrections: [{ from: "2027-01-04", letter: "A" }, { from: "2027-02-22", letter: "B" }],
    });
    expect((await db.repositories.settings.get())?.weekLetterCorrections).toEqual([{ from: "2027-02-22", letter: "B" }]);
    await removeWeekCorrection(db, d("2027-02-22"));
    expect((await db.repositories.settings.get())?.weekLetterCorrections).toBeUndefined();
    await setWeekLetter(db, d("2027-01-04"), "A");
    await setWeekLetter(db, d("2027-03-03"), "B", "wholeYear");
    const settings = await db.repositories.settings.get();
    expect(settings?.weekAReference).toBe("2027-02-22");
    expect(settings?.weekLetterCorrections).toBeUndefined();
  });

  it("stockage plein : rien n'est écrit", async () => {
    const { db } = await device();
    const before = await snapshot(db);
    const spy = vi.spyOn(db.ctx.db.settings, "put").mockRejectedValueOnce(quota());
    const error = await setWeekLetter(db, d("2026-12-03"), "A").catch((e: unknown) => e);
    spy.mockRestore();
    expect((error as RepositoryError).code).toBe("storageFull");
    expect(await snapshot(db)).toBe(before);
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

describe("changement du jour habituel d'un cours qui a des exceptions", () => {
  /** Contenu métier : sans les champs de suivi qui avancent à chaque écriture (rev, updatedAt, updatedBy) ni le journal. */
  async function business(db: ReadyDatabase) {
    const data = await db.readDataset();
    const strip = (r: object) => Object.fromEntries(Object.entries(r).filter(([k]) => !["rev", "updatedAt", "updatedBy"].includes(k)));
    return JSON.stringify(Object.fromEntries(Object.entries(data).filter(([k]) => k !== "deletionLog").map(([k, v]) => [k, Array.isArray(v) ? v.map(strip) : v && strip(v as object)])));
  }
  async function withExceptions() {
    const { db, ids } = await device();
    // Lundi (maths) : annulé le 30 novembre (jeu d'essai) ; déplacé le 7 décembre au mercredi 9, salle B104
    const moved = await setException(db, ids.mathsCourse, d("2026-12-07"), { kind: "moved", newDate: d("2026-12-09"), newRoom: "B104" });
    const input: CourseInput = { subjectId: ids.maths.id, weekday: 4, start: tm("08:00"), end: tm("08:45"), week: "A", room: "B204", teacherName: "Mme Keller" };
    return { db, ids, moved, input };
  }

  it("exceptions concernées : celles qui ne tombent plus le jour habituel, du cours, actives, par date", async () => {
    const { db, ids, moved } = await withExceptions();
    const all = (await db.readDataset()).courseExceptions;
    expect(exceptionsOffDay(all, ids.mathsCourse, 4).map((e) => e.id)).toEqual([ids.cancelled.id, moved.id]);
    expect(exceptionsOffDay(all, ids.mathsCourse, 1)).toEqual([]);
    expect(exceptionsOffDay(all, ids.frenchCourse, 4)).toEqual([]);
    expect(exceptionsOffDay([{ ...moved, deletedAt: moved.updatedAt }, moved], ids.mathsCourse, 4)).toEqual([moved]);
  });

  it("confirmé : en une transaction, exceptions à la corbeille et cours modifié ; « Annuler » rend exactement les données d'avant", async () => {
    const { db, ids, moved, input } = await withExceptions();
    const before = await business(db);
    const confirmed = exceptionsOffDay((await db.readDataset()).courseExceptions, ids.mathsCourse, 4);
    const change = await saveCourseChangingDay(db, input, ids.mathsCourse, confirmed);
    expect(change.course.weekday).toBe(4);
    expect(change.removed.map((e) => e.id)).toEqual([ids.cancelled.id, moved.id]);
    expect(change).not.toHaveProperty("createdTeacherId");
    expect(await db.repositories.courseExceptions.listByCourse(ids.mathsCourse.id)).toEqual([]);
    expect(checkIntegrity(await db.readDataset())).toEqual([]);
    await undoCourseChange(db, change);
    expect(await business(db)).toBe(before);
    expect(checkIntegrity(await db.readDataset())).toEqual([]);
    const course = must(await db.repositories.courses.get(ids.mathsCourse.id));
    expect(course.rev).toBeGreaterThan(ids.mathsCourse.rev); // seuls les champs de suivi avancent
  });

  it("nouvel enseignant saisi en même temps : remis à la corbeille par « Annuler »", async () => {
    const { db, ids, input } = await withExceptions();
    const before = await business(db);
    const confirmed = exceptionsOffDay((await db.readDataset()).courseExceptions, ids.mathsCourse, 4);
    const change = await saveCourseChangingDay(db, { ...input, teacherName: "M. Nouveau", room: undefined as never }, ids.mathsCourse, confirmed);
    expect(change.createdTeacherId).toBeDefined();
    expect(change.course.room).toBeUndefined();
    await undoCourseChange(db, change);
    expect(must(await db.repositories.courses.get(ids.mathsCourse.id)).room).toBe("B204");
    expect((await db.repositories.teachers.list()).map((x) => x.displayName)).toEqual(["Mme Keller"]);
    // Le seul écart : l'enseignant créé puis retiré reste dans la corbeille
    expect((await db.readDataset()).teachers.filter((x) => x.deletedAt !== undefined).map((x) => x.displayName)).toEqual(["M. Nouveau"]);
    expect(before).not.toBe(await business(db));
  });

  it("exceptions modifiées entre l'affichage et la confirmation : rien n'est fait (conflit)", async () => {
    const { db, ids, input } = await withExceptions();
    const shown = exceptionsOffDay((await db.readDataset()).courseExceptions, ids.mathsCourse, 4);
    await setException(db, ids.mathsCourse, d("2026-12-14"), { kind: "cancelled" });
    const before = await snapshot(db);
    const error = await saveCourseChangingDay(db, input, ids.mathsCourse, shown).catch((e: unknown) => e);
    expect((error as RepositoryError).code).toBe("conflict");
    expect(await snapshot(db)).toBe(before);
    const edited = must(shown[0]);
    await db.repositories.courseExceptions.update(edited.id, { note: "modifiée" });
    const error2 = await saveCourseChangingDay(db, input, ids.mathsCourse, [...shown, ...exceptionsOffDay((await db.readDataset()).courseExceptions, ids.mathsCourse, 4).slice(2)]).catch((e: unknown) => e);
    expect((error2 as RepositoryError).code).toBe("conflict");
  });

  it("stockage plein pendant l'écriture : tout ou rien (les exceptions restent)", async () => {
    const { db, ids, input } = await withExceptions();
    const before = await snapshot(db);
    const confirmed = exceptionsOffDay((await db.readDataset()).courseExceptions, ids.mathsCourse, 4);
    const spy = vi.spyOn(db.ctx.db.table("courses"), "put").mockRejectedValueOnce(quota());
    const error = await saveCourseChangingDay(db, input, ids.mathsCourse, confirmed).catch((e: unknown) => e);
    spy.mockRestore();
    expect((error as RepositoryError).code).toBe("storageFull");
    expect(await snapshot(db)).toBe(before);
  });
});

describe("« Annuler » une modification de cours : matière, exceptions et liens des devoirs (CourseChange)", () => {
  /** Contenu métier, sans les champs de suivi (rev, updatedAt, updatedBy) ni le journal. */
  async function business(db: ReadyDatabase) {
    const data = await db.readDataset();
    const strip = (r: object) => Object.fromEntries(Object.entries(r).filter(([k]) => !["rev", "updatedAt", "updatedBy"].includes(k)));
    return JSON.stringify(Object.fromEntries(Object.entries(data).filter(([k]) => k !== "deletionLog").map(([k, v]) => [k, Array.isArray(v) ? v.map(strip) : v && strip(v as object)])));
  }
  /** Maths (lundi) avec DEUX devoirs liés ; passage en français demandé. */
  async function linked() {
    const { env, db, ids } = await device();
    const second = await db.repositories.homework.create({ subjectId: ids.maths.id, courseId: ids.mathsCourse.id, text: "Deuxième devoir lié", dueDate: d("2026-12-14"), priority: 2 });
    const course = must(await db.repositories.courses.get(ids.mathsCourse.id));
    const input: CourseInput = { subjectId: ids.french.id, weekday: course.weekday, start: course.start, end: course.end, week: course.week, room: "B204", teacherName: "Mme Keller" };
    return { env, db, ids, second, course, input };
  }
  const courseIdOf = async (db: ReadyDatabase, id: string) => (await db.repositories.homework.getIncludingDeleted(id as never))?.courseId;

  it("matière seule : liens retirés (devoirs gardés tels quels) ; « Annuler » rend la matière ET les liens, en une opération", async () => {
    const { db, ids, second, course, input } = await linked();
    const before = await business(db);
    const change = await editCourse(db, input, course);
    expect(isUndoable(change)).toBe(true);
    expect(change.removed).toEqual([]);
    expect(change.unlinked.map((h) => h.id).sort()).toEqual([ids.linkedHomework.id, second.id].sort());
    for (const h of change.unlinked) expect(h).not.toHaveProperty("courseId");
    expect(change.course.subjectId).toBe(ids.french.id);
    expect(checkIntegrity(await db.readDataset())).toEqual([]);
    const undone = await undoCourseChange(db, change);
    expect(undone.relinked.sort()).toEqual([ids.linkedHomework.id, second.id].sort());
    expect(undone.skipped).toEqual([]);
    expect(await business(db)).toBe(before);
    expect(checkIntegrity(await db.readDataset())).toEqual([]);
  });

  it("aucune matière changée, ou aucun devoir lié : rien à annuler côté liens ; pas de « Annuler » si rien n'a été retiré", async () => {
    const { db, ids, course, input } = await linked();
    const same = await editCourse(db, { ...input, subjectId: ids.maths.id, room: "C101" }, course);
    expect(same.unlinked).toEqual([]);
    expect(isUndoable(same)).toBe(false);
    const french = must(await db.repositories.courses.get(ids.frenchCourse.id));
    const other = await editCourse(db, { subjectId: ids.maths.id, weekday: french.weekday, start: french.start, end: french.end, week: french.week }, french);
    expect(isUndoable(other)).toBe(false);
    expect((await db.repositories.homework.get(ids.linkedHomework.id))?.courseId).toBe(ids.mathsCourse.id);
  });

  it("jour ET matière ensemble : « Annuler » rend le jour, la matière, les exceptions et les liens ; enseignant créé remis à la corbeille", async () => {
    const { db, ids, second } = await linked();
    await setException(db, ids.mathsCourse, d("2026-12-07"), { kind: "moved", newDate: d("2026-12-09"), newRoom: "B104" });
    const before = await business(db);
    const course = must(await db.repositories.courses.get(ids.mathsCourse.id));
    const confirmed = exceptionsOffDay((await db.readDataset()).courseExceptions, course, 4);
    const change = await saveCourseChangingDay(db, { subjectId: ids.french.id, weekday: 4, start: tm("08:00"), end: tm("08:45"), week: "A", room: "B204", teacherName: "M. Nouveau" }, course, confirmed);
    expect(change.removed).toHaveLength(2);
    expect(change.unlinked).toHaveLength(2);
    expect(change.createdTeacherId).toBeDefined();
    expect(checkIntegrity(await db.readDataset())).toEqual([]);
    const undone = await undoCourseChange(db, change);
    expect(undone).toEqual({ relinked: expect.arrayContaining([ids.linkedHomework.id, second.id]) as never, skipped: [] });
    const after = must(await db.repositories.courses.get(ids.mathsCourse.id));
    expect([after.weekday, after.subjectId]).toEqual([1, ids.maths.id]);
    expect(await db.repositories.courseExceptions.listByCourse(ids.mathsCourse.id)).toHaveLength(2);
    expect((await db.repositories.teachers.list()).map((x) => x.displayName)).toEqual(["Mme Keller"]);
    // Seul écart : l'enseignant créé puis retiré reste dans la corbeille
    const strip = JSON.parse(await business(db)) as { teachers: Array<{ deletedAt?: string }> };
    expect(JSON.stringify({ ...strip, teachers: strip.teachers.filter((x) => x.deletedAt === undefined) })).toBe(before);
  });

  it("devoirs modifiés entre-temps (texte, « fait », supprimé, supprimé puis restauré) : jamais écrasés ni reliés ; le devoir intact est relié", async () => {
    const { db, ids, second, course, input } = await linked();
    const third = await db.repositories.homework.create({ subjectId: ids.maths.id, courseId: ids.mathsCourse.id, text: "Troisième", dueDate: d("2026-12-15"), priority: 2 });
    const fourth = await db.repositories.homework.create({ subjectId: ids.maths.id, courseId: ids.mathsCourse.id, text: "Quatrième", dueDate: d("2026-12-16"), priority: 2 });
    const fifth = await db.repositories.homework.create({ subjectId: ids.maths.id, courseId: ids.mathsCourse.id, text: "Cinquième", dueDate: d("2026-12-17"), priority: 2 });
    const change = await editCourse(db, input, course);
    const at = (id: string) => must(change.unlinked.find((h) => h.id === id));
    const edited = await db.repositories.homework.update(second.id, { text: "Modifié" }, { expectedRev: at(second.id).rev });
    const done = await db.repositories.homework.update(third.id, { doneAt: "2026-12-01T10:00:00.000Z" as never }, { expectedRev: at(third.id).rev });
    await db.repositories.homework.remove(fourth.id);
    await db.repositories.homework.remove(fifth.id);
    await db.repositories.homework.restore(fifth.id);
    const fourthDeleted = await db.repositories.homework.getIncludingDeleted(fourth.id);
    const fifthBack = await db.repositories.homework.get(fifth.id);
    const undone = await undoCourseChange(db, change);
    expect(undone.relinked).toEqual([ids.linkedHomework.id]);
    expect(undone.skipped.sort()).toEqual([second.id, third.id, fourth.id, fifth.id].sort());
    expect(await db.repositories.homework.get(second.id)).toEqual(edited);
    expect(await db.repositories.homework.get(third.id)).toEqual(done);
    expect(await db.repositories.homework.getIncludingDeleted(fourth.id)).toEqual(fourthDeleted);
    expect(await db.repositories.homework.get(fifth.id)).toEqual(fifthBack);
    expect(must(await db.repositories.courses.get(ids.mathsCourse.id)).subjectId).toBe(ids.maths.id);
    expect(await courseIdOf(db, ids.linkedHomework.id)).toBe(ids.mathsCourse.id);
    expect(checkIntegrity(await db.readDataset())).toEqual([]);
  });

  it("modification venue d'un AUTRE onglet : jamais écrasée", async () => {
    const { env, db, ids, second, course, input } = await linked();
    const other = await openReady(env);
    const change = await editCourse(db, input, course);
    const seen = must(await other.repositories.homework.get(second.id));
    const edited = await other.repositories.homework.update(second.id, { priority: 3 }, { expectedRev: seen.rev });
    const undone = await undoCourseChange(db, change);
    expect(undone).toEqual({ relinked: [ids.linkedHomework.id], skipped: [second.id] });
    expect(await db.repositories.homework.get(second.id)).toEqual(edited);
    other.close();
  });

  it("MÊME MILLISECONDE (horloge figée) : la version (rev) suffit à détecter la modification ; une réécriture à la même date aussi", async () => {
    const { env, db, ids, second, course, input } = await linked();
    const frozen = env.clock.now().toISOString();
    const change = await editCourse(db, input, course);
    const edited = await db.repositories.homework.update(ids.linkedHomework.id, { text: "Même milliseconde" }, { expectedRev: must(change.unlinked.find((h) => h.id === ids.linkedHomework.id)).rev });
    // Écriture arrivée d'ailleurs avec EXACTEMENT la même date que le retrait du lien : seule la version a changé
    const left = must(change.unlinked.find((h) => h.id === second.id));
    const sameStamp = { ...left, rev: left.rev + 1, text: "Même date, autre version" };
    await db.ctx.db.homework.put(sameStamp as never);
    expect(env.clock.now().toISOString()).toBe(frozen);
    const undone = await undoCourseChange(db, change);
    expect(undone).toEqual({ relinked: [], skipped: change.unlinked.map((h) => h.id) });
    expect(undone.skipped.sort()).toEqual([ids.linkedHomework.id, second.id].sort());
    expect(await db.repositories.homework.get(ids.linkedHomework.id)).toEqual(edited);
    expect(await db.ctx.db.homework.get(second.id)).toEqual(sameStamp);
    expect(must(await db.repositories.courses.get(ids.mathsCourse.id)).subjectId).toBe(ids.maths.id);
  });

  it("cours modifié ou supprimé entre-temps : « Annuler » refusé, RIEN n'est écrit", async () => {
    const { db, ids, course, input } = await linked();
    const change = await editCourse(db, input, course);
    await db.repositories.courses.update(ids.mathsCourse.id, { room: "Ailleurs" }, { expectedRev: change.course.rev });
    let before = await snapshot(db);
    expect(((await undoCourseChange(db, change).catch((e: unknown) => e)) as RepositoryError).code).toBe("conflict");
    expect(await snapshot(db)).toBe(before);
    await db.repositories.courses.remove(ids.mathsCourse.id);
    before = await snapshot(db);
    await expect(undoCourseChange(db, change)).rejects.toBeInstanceOf(RepositoryError);
    expect(await snapshot(db)).toBe(before);
  });

  it("échec d'écriture du cours, ou en plein milieu des liens (un devoir déjà relié) : AUCUNE modification partielle", async () => {
    const { db, course, input } = await linked();
    const change: CourseChange = await editCourse(db, input, course);
    const before = await snapshot(db);
    vi.spyOn(db.ctx.db.table("courses"), "put").mockRejectedValueOnce(quota());
    await expect(undoCourseChange(db, change)).rejects.toBeInstanceOf(RepositoryError);
    expect(await snapshot(db)).toBe(before);
    vi.restoreAllMocks();
    // Deuxième lien : refusé APRÈS que le cours et le premier lien ont été écrits dans la transaction
    const table = db.ctx.db.table("homework");
    const put = table.put.bind(table);
    let calls = 0;
    vi.spyOn(table, "put").mockImplementation(((record: Homework) => {
      calls += 1;
      return calls === 2 ? Promise.reject(quota()) : put(record);
    }) as typeof table.put);
    const coursePut = vi.spyOn(db.ctx.db.table("courses"), "put");
    await expect(undoCourseChange(db, change)).rejects.toBeInstanceOf(RepositoryError);
    expect(coursePut).toHaveBeenCalledTimes(1);
    expect(calls).toBe(2);
    expect(await snapshot(db)).toBe(before);
    vi.restoreAllMocks();
    // Puis réussi : tout est rétabli
    expect((await undoCourseChange(db, change)).relinked).toHaveLength(2);
  });

  it("échec en remettant une exception (journal) pendant l'annulation d'un changement de jour et de matière : rien n'est écrit", async () => {
    const { db, ids } = await linked();
    const course = must(await db.repositories.courses.get(ids.mathsCourse.id));
    const confirmed = exceptionsOffDay((await db.readDataset()).courseExceptions, course, 4);
    const change = await saveCourseChangingDay(db, { subjectId: ids.french.id, weekday: 4, start: tm("08:00"), end: tm("08:45"), week: "A" }, course, confirmed);
    const before = await snapshot(db);
    vi.spyOn(db.ctx.db.table("courseExceptions"), "put").mockRejectedValueOnce(quota());
    await expect(undoCourseChange(db, change)).rejects.toBeInstanceOf(RepositoryError);
    expect(await snapshot(db)).toBe(before);
  });
});
