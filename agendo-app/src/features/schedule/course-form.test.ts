/* Formulaires de l'horaire : cours (plages ou heures libres), déplacement d'un jour, messages d'erreur */
import { describe, expect, it } from "vitest";
import { make } from "../../../tests/fixtures/domain";
import { RepositoryError } from "../../db/errors";
import type { Id, LocalTime } from "../../domain/schemas/common";
import type { LessonSlot } from "../../domain/schemas/student";
import { checkCourse, checkMove, initialCourseValues, overlappingCourses, scheduleErrorMessage, subjectDefaults, teacherName, type CourseFormValues } from "./course-form";

const tm = (s: string) => s as LocalTime;
const slots: LessonSlot[] = [
  { name: "H1", start: tm("08:15"), end: tm("09:00") },
  { name: "H2", start: tm("09:05"), end: tm("09:50") },
];
const rossi = make.teacher({ displayName: "M. Rossi" });
const valid: CourseFormValues = { subjectId: "s", weekday: 2, timeMode: "slots", firstSlot: "H1", lastSlot: "H2", start: "", end: "", week: "AB", room: "", teacher: "" };

describe("valeurs de départ", () => {
  it("nouveau cours : jour proposé, plages si connues, sinon heures libres", () => {
    expect(initialCourseValues({ weekday: 3, slots, teachers: [] })).toMatchObject({ weekday: 3, timeMode: "slots", firstSlot: "H1", lastSlot: "H1", week: "AB" });
    expect(initialCourseValues({ slots: [], teachers: [] })).toMatchObject({ weekday: undefined, timeMode: "free", firstSlot: "" });
  });

  it("cours existant sur des plages : plages retrouvées ; sinon heures libres", () => {
    const onSlots = make.course({ start: "09:05", end: "09:50", week: "B", room: "D305", teacherId: rossi.id, weekday: 4 });
    expect(initialCourseValues({ course: onSlots, slots, teachers: [rossi] })).toEqual({
      subjectId: onSlots.subjectId, weekday: 4, timeMode: "slots", firstSlot: "H2", lastSlot: "H2", start: "09:05", end: "09:50", week: "B", room: "D305", teacher: "M. Rossi",
    });
    const free = make.course({ start: "13:00", end: "14:00" });
    expect(initialCourseValues({ course: free, slots, teachers: [] })).toMatchObject({ timeMode: "free", firstSlot: "H1", lastSlot: "H1", start: "13:00", room: "", teacher: "" });
    expect(initialCourseValues({ course: free, slots: [], teachers: [] })).toMatchObject({ firstSlot: "", lastSlot: "" });
  });

  it("matière choisie : sa salle et son enseignant remplissent les champs encore vides", () => {
    const subject = make.subject({ room: "D305", teacherId: rossi.id });
    expect(subjectDefaults(valid, subject, [rossi])).toMatchObject({ room: "D305", teacher: "M. Rossi" });
    expect(subjectDefaults({ ...valid, room: "B1", teacher: "Mme X" }, subject, [rossi])).toMatchObject({ room: "B1", teacher: "Mme X" });
    expect(subjectDefaults(valid, make.subject(), [])).toMatchObject({ room: "", teacher: "" });
    expect(subjectDefaults(valid, undefined, [])).toBe(valid);
    expect(teacherName([rossi], undefined)).toBeUndefined();
  });
});

describe("contrôle d'un cours", () => {
  it("plages H1 à H2 : horaire et noms de plages ; salle et enseignant nettoyés", () => {
    expect(checkCourse({ ...valid, room: "  D305 ", teacher: " M.  Rossi " }, slots)).toEqual({
      ok: true,
      input: { subjectId: "s", weekday: 2, start: "08:15", end: "09:50", slotNames: ["H1", "H2"], week: "AB", room: "D305", teacherName: "M. Rossi" },
    });
  });

  it("heures libres sur 24 heures ; salle et enseignant facultatifs", () => {
    expect(checkCourse({ ...valid, timeMode: "free", start: "13h30", end: "15h05", week: "A" }, [])).toEqual({
      ok: true,
      input: { subjectId: "s", weekday: 2, start: "13:30", end: "15:05", week: "A" },
    });
  });

  it("chaque champ manquant ou invalide a son message", () => {
    const result = checkCourse({ ...valid, subjectId: "", weekday: undefined, firstSlot: "H2", lastSlot: "H1", room: "x".repeat(21), teacher: "y".repeat(41) }, slots);
    expect(result).toEqual({
      ok: false,
      errors: {
        subjectId: "Choisis la matière.",
        weekday: "Choisis le jour.",
        time: "Choisis des plages dans l'ordre (la première avant la dernière).",
        room: "La salle est trop longue (20 caractères maximum).",
        teacher: "Le nom est trop long (40 caractères maximum).",
      },
    });
    expect(checkCourse({ ...valid, timeMode: "free", start: "8h", end: "" }, [])).toMatchObject({ ok: false, errors: { time: expect.stringContaining("24 heures") } });
    expect(checkCourse({ ...valid, timeMode: "free", start: "9h", end: "8h" }, [])).toMatchObject({ ok: false, errors: { time: "La fin doit être après le début." } });
  });
});

describe("cours au même moment (avertissement seulement)", () => {
  const year = "00000000-0000-4000-8000-0000000000aa" as Id;
  const input = { subjectId: "s" as Id, weekday: 2, start: tm("08:15"), end: tm("09:50"), week: "A" as const };
  it("même jour, semaines compatibles, même année, horaires qui se chevauchent", () => {
    const same = make.course({ yearId: year, weekday: 2, start: "09:00", end: "10:00", week: "AB" });
    const otherWeek = make.course({ yearId: year, weekday: 2, start: "09:00", end: "10:00", week: "B" });
    const sameWeek = make.course({ yearId: year, weekday: 2, start: "09:00", end: "10:00", week: "A" });
    const otherDay = make.course({ yearId: year, weekday: 3, start: "09:00", end: "10:00" });
    const otherYear = make.course({ weekday: 2, start: "09:00", end: "10:00" });
    const after = make.course({ yearId: year, weekday: 2, start: "09:50", end: "10:30" });
    const removed = { ...make.course({ yearId: year, weekday: 2, start: "09:00", end: "10:00" }), deletedAt: "2026-12-01T10:00:00.000Z" } as never;
    const all = [same, otherWeek, sameWeek, otherDay, otherYear, after, removed];
    expect(overlappingCourses(all, input, year).map((c) => c.id)).toEqual([same.id, sameWeek.id]);
    expect(overlappingCourses(all, { ...input, week: "AB" }, year, same.id).map((c) => c.id)).toEqual([otherWeek.id, sameWeek.id]);
  });
});

describe("cours déplacé un jour précis", () => {
  const course = { start: tm("10:10"), end: tm("11:45"), room: "D305" };
  it("nouvel horaire, nouvelle salle, ou les deux", () => {
    expect(checkMove({ start: "13h30", end: "15h05", room: "" }, course)).toEqual({ ok: true, change: { newStart: "13:30", newEnd: "15:05" } });
    expect(checkMove({ start: "", end: "", room: " B104 " }, course)).toEqual({ ok: true, change: { newRoom: "B104" } });
    expect(checkMove({ start: "13h30", end: "15h05", room: "B104" }, course)).toEqual({ ok: true, change: { newStart: "13:30", newEnd: "15:05", newRoom: "B104" } });
  });

  it("refus : rien de changé, heure seule, ordre, salle trop longue", () => {
    expect(checkMove({ start: "", end: "", room: "" }, course)).toEqual({ ok: false, error: "Indique un nouvel horaire ou une nouvelle salle." });
    expect(checkMove({ start: "10h10", end: "11h45", room: "D305" }, course)).toEqual({ ok: false, error: "Indique un nouvel horaire ou une nouvelle salle." });
    expect(checkMove({ start: "13h30", end: "", room: "" }, course)).toMatchObject({ ok: false, error: expect.stringContaining("24 heures") });
    expect(checkMove({ start: "15h", end: "13h", room: "" }, course)).toEqual({ ok: false, error: "La fin doit être après le début." });
    expect(checkMove({ start: "", end: "", room: "x".repeat(21) }, course)).toMatchObject({ ok: false, error: expect.stringContaining("20 caractères") });
  });
});

describe("messages d'échec : toujours « rien n'a été enregistré »", () => {
  it("un message par cas", () => {
    const cases = ["storageFull", "conflict", "notFound", "deleted", "validation", "integrity", "storageError"].map((code) => scheduleErrorMessage(new RepositoryError(code as never, "x")));
    expect(cases[0]).toContain("L'espace de stockage est plein");
    expect(cases[1]).toContain("modifié entre-temps");
    expect(cases[2]).toContain("n'existe plus");
    expect(cases[3]).toBe(cases[2]);
    expect(cases[4]).toContain("pas valides");
    expect(cases[5]).toBe(cases[4]);
    expect(cases[6]).toBe(scheduleErrorMessage(new Error("x")));
    for (const m of cases) expect(m).toContain("rien n'a été enregistré");
  });
});
