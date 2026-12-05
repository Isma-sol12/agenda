/* Tests de l'horaire d'un jour et du « prochain cours » */
import { describe, expect, it } from "vitest";
import { emptyDataset, type Dataset } from "../../domain/dataset";
import type { Id, LocalDate, LocalTime } from "../../domain/schemas/common";
import { deleted, make } from "../../../tests/fixtures/domain";
import { daySchedule, isAbsent, nextCourse, NEXT_COURSE_HORIZON_DAYS, sessionOn, type DaySchedule } from "./schedule";

const d = (s: string) => s as LocalDate;
const t = (s: string) => s as LocalTime;

/**
 * Année 2026-2027 ; la semaine du lundi 24 août 2026 est une semaine A.
 * Lundi : maths (A et B) 08:15, français (A, matière archivée) 09:00,
 * maths (B) 10:10, atelier limité du 7 septembre au 30 octobre 13:00.
 * Mardi : maths 08:15. Vacances du 21 décembre au 1er janvier.
 */
function scheduleData() {
  const year = make.year({ start: "2026-08-24", end: "2027-06-25" });
  const oldYear = make.year({ label: "2025-2026", start: "2025-08-25", end: "2026-06-26" });
  const maths = make.subject();
  const french = make.subject({ catalogKey: "francais", archivedAt: "2026-08-21T08:00:00.000Z" });
  const gone = deleted(make.subject({ catalogKey: "histoire" }));
  const c = (o: Record<string, unknown>) => make.course({ yearId: year.id, subjectId: maths.id, weekday: 1, ...o });
  const mathsAB = c({ start: "08:15", end: "09:00", week: "AB", room: "B12" });
  const frenchA = c({ subjectId: french.id, start: "09:00", end: "09:45", week: "A" });
  const mathsB = c({ start: "10:10", end: "10:55", week: "B" });
  const workshop = c({ start: "13:00", end: "13:45", validFrom: "2026-09-07", validTo: "2026-10-30" });
  const tuesday = c({ weekday: 2, start: "08:15", end: "09:00" });
  const oldCourse = make.course({ yearId: oldYear.id, subjectId: maths.id, weekday: 1, start: "07:00", end: "07:45", week: "AB" });
  const deletedCourse = deleted(c({ start: "11:00", end: "11:45" }));
  const historyCourse = c({ subjectId: gone.id, start: "14:00", end: "14:45" });
  // Lundi 31 août (semaine B) : maths A/B annulé, maths B déplacé avant 08:00 dans une autre salle
  const cancelled = make.courseException({ courseId: mathsAB.id, date: "2026-08-31", kind: "cancelled" });
  const moved = make.courseException({ courseId: mathsB.id, date: "2026-08-31", kind: "moved", newStart: "07:30", newEnd: "08:10", newRoom: "C1" });
  const deletedException = deleted(make.courseException({ courseId: tuesday.id, date: "2026-09-01", kind: "cancelled" }));
  const data: Dataset = {
    ...emptyDataset(),
    years: [oldYear, year],
    holidays: [make.holiday({ start: "2026-12-21", end: "2027-01-01" })],
    subjects: [maths, french, gone],
    courses: [mathsAB, frenchA, mathsB, workshop, tuesday, oldCourse, deletedCourse, historyCourse],
    courseExceptions: [cancelled, moved, deletedException],
    settings: make.settings({ weekAReference: "2026-08-26" }),
  };
  return { data, year, maths, french, mathsAB, frenchA, mathsB, workshop, tuesday, cancelled, moved };
}

const ids = (day: DaySchedule) => (day.kind === "school" ? day.courses.map((c) => c.course.id) : []);

describe("daySchedule", () => {
  const s = scheduleData();
  it("hors de toute année scolaire", () => {
    expect(daySchedule(s.data, d("2026-08-01"))).toEqual({ kind: "outsideYear", date: "2026-08-01" });
  });
  it("vacances : aucun cours, les vacances sont indiquées", () => {
    const day = daySchedule(s.data, d("2026-12-21"));
    expect(day).toMatchObject({ kind: "holiday", year: { id: s.year.id }, weekLetter: "B" });
    expect(day.kind === "holiday" && day.holidays).toHaveLength(1);
  });
  it("lundi de semaine A : cours A/B et A, dans l'ordre ; matière archivée gardée", () => {
    const day = daySchedule(s.data, d("2026-08-24"));
    expect(day).toMatchObject({ kind: "school", weekLetter: "A" });
    expect(ids(day)).toEqual([s.mathsAB.id, s.frenchA.id]);
    if (day.kind !== "school") return;
    expect(day.courses[0]).toMatchObject({ start: "08:15", end: "09:00", room: "B12", status: "scheduled", weekUncertain: false });
    expect(day.courses[0]).not.toHaveProperty("exception");
    expect(day.courses[1]?.subject.id).toBe(s.french.id);
    expect(day.courses[1]).not.toHaveProperty("room");
  });
  it("lundi de semaine B : cours déplacé (nouvel horaire et salle) et cours annulé gardé et marqué", () => {
    const day = daySchedule(s.data, d("2026-08-31"));
    expect(day).toMatchObject({ kind: "school", weekLetter: "B" });
    expect(ids(day)).toEqual([s.mathsB.id, s.mathsAB.id]);
    if (day.kind !== "school") return;
    expect(day.courses[0]).toMatchObject({ start: "07:30", end: "08:10", room: "C1", status: "moved", exception: { id: s.moved.id } });
    expect(day.courses[1]).toMatchObject({ start: "08:15", status: "cancelled", exception: { id: s.cancelled.id } });
  });
  it("période de validité d'un cours (bornes incluses)", () => {
    expect(ids(daySchedule(s.data, d("2026-08-31")))).not.toContain(s.workshop.id);
    expect(ids(daySchedule(s.data, d("2026-09-07")))).toContain(s.workshop.id);
    expect(ids(daySchedule(s.data, d("2026-10-26")))).toContain(s.workshop.id);
    expect(ids(daySchedule(s.data, d("2026-11-02")))).not.toContain(s.workshop.id);
  });
  it("cours d'une autre année, supprimés, d'une matière supprimée ou d'un autre jour : jamais affichés", () => {
    expect(ids(daySchedule(s.data, d("2026-09-01")))).toEqual([s.tuesday.id]); // mardi, exception supprimée ignorée
    const monday = ids(daySchedule(s.data, d("2026-09-07")));
    expect(monday).toHaveLength(3);
  });
  it("week-end : jour d'école sans cours", () => {
    expect(daySchedule(s.data, d("2026-09-05"))).toMatchObject({ kind: "school", courses: [] });
  });
  it("semaine A/B inconnue : cours A et B gardés et marqués incertains, jamais devinés", () => {
    const data = { ...s.data, settings: make.settings() };
    const day = daySchedule(data, d("2026-08-24"));
    expect(day).toMatchObject({ kind: "school", weekLetter: null });
    if (day.kind !== "school") return;
    expect(day.courses.map((c) => [c.course.id, c.weekUncertain])).toEqual([
      [s.mathsAB.id, false],
      [s.frenchA.id, true],
      [s.mathsB.id, true],
    ]);
    // Sans aucun réglage, même résultat
    expect(ids(daySchedule({ ...s.data, settings: undefined } as unknown as Dataset, d("2026-08-24")))).toHaveLength(3);
  });
  it("déplacement de salle seulement : horaire inchangé ; tri stable (début, fin, identifiant)", () => {
    const year = make.year();
    const subject = make.subject();
    const a = make.course({ yearId: year.id, subjectId: subject.id, start: "08:00", end: "09:00" });
    const b = make.course({ yearId: year.id, subjectId: subject.id, start: "08:00", end: "08:45" });
    const c1 = make.course({ id: "00000000-0000-4000-8000-0000000000b2", yearId: year.id, subjectId: subject.id, start: "10:00", end: "10:45" });
    const c2 = make.course({ id: "00000000-0000-4000-8000-0000000000b1", yearId: year.id, subjectId: subject.id, start: "10:00", end: "10:45" });
    const room = make.courseException({ courseId: a.id, date: "2026-11-30", kind: "moved", newRoom: "Gym" });
    const data: Dataset = { ...emptyDataset(), years: [year], subjects: [subject], courses: [a, c1, b, c2], courseExceptions: [room] };
    const day = daySchedule(data, d("2026-11-30"));
    expect(ids(day)).toEqual([b.id, a.id, c2.id, c1.id]);
    expect(day.kind === "school" && day.courses[1]).toMatchObject({ start: "08:00", end: "09:00", room: "Gym", status: "moved" });
  });
});

describe("nextCourse", () => {
  const s = scheduleData();
  const next = (subjectId: Id, date: string, time: string, horizon?: number) => nextCourse(s.data, subjectId, { date: d(date), time: t(time) }, horizon);
  it("un cours déjà commencé n'est pas le « prochain » : celui du lendemain", () => {
    expect(next(s.maths.id, "2026-08-24", "08:30")).toMatchObject({ date: "2026-08-25", scheduled: { course: { id: s.tuesday.id } } });
  });
  it("un cours qui commence exactement maintenant est déjà commencé", () => {
    expect(next(s.maths.id, "2026-08-24", "08:15")?.date).toBe("2026-08-25");
    expect(next(s.maths.id, "2026-08-24", "08:14")).toMatchObject({ date: "2026-08-24", scheduled: { course: { id: s.mathsAB.id } } });
  });
  it("un cours annulé est sauté ; un cours déplacé compte, à son nouvel horaire", () => {
    expect(next(s.maths.id, "2026-08-30", "12:00")).toMatchObject({ date: "2026-08-31", scheduled: { start: "07:30", status: "moved" } });
    expect(next(s.maths.id, "2026-08-31", "09:00")).toMatchObject({ date: "2026-09-01" }); // le 08:15 est annulé
  });
  it("les vacances sont sautées", () => {
    expect(next(s.maths.id, "2026-12-19", "12:00")).toMatchObject({ date: "2027-01-04", scheduled: { course: { id: s.mathsAB.id } } });
  });
  it("aucun cours dans l'horizon, fin d'année ou matière sans cours : undefined", () => {
    expect(next(s.maths.id, "2026-12-19", "12:00", 7)).toBeUndefined();
    expect(next(s.maths.id, "2027-06-25", "12:00")).toBeUndefined();
    expect(next("00000000-0000-4000-8000-00000000ffff" as Id, "2026-09-01", "07:00")).toBeUndefined();
    expect(NEXT_COURSE_HORIZON_DAYS).toBe(120);
  });
});

describe("cours déplacé vers un autre jour (cette date seulement)", () => {
  const base = scheduleData();
  /** Ajoute des exceptions (et éventuellement d'autres réglages) au jeu de base. */
  const withMoves = (exceptions: ReturnType<typeof make.courseException>[], settings = base.data.settings) => ({
    ...base.data,
    courseExceptions: [...base.data.courseExceptions, ...exceptions],
    ...(settings === undefined ? {} : { settings }),
  });
  // Mardi 1er septembre → jeudi 3 septembre, 14:00–14:45 en salle D2
  const toThursday = make.courseException({ courseId: base.tuesday.id, date: "2026-09-01", kind: "moved", newDate: "2026-09-03", newStart: "14:00", newEnd: "14:45", newRoom: "D2" });
  const data = withMoves([toThursday]);

  it("jour d'origine : le cours reste à sa place habituelle, marqué « parti »", () => {
    const day = daySchedule(data, d("2026-09-01"));
    expect(day.kind === "school" && day.courses).toEqual([
      expect.objectContaining({ course: base.tuesday, start: "08:15", end: "09:00", status: "movedAway", exception: toThursday }),
    ]);
    expect(day.kind === "school" && day.courses[0]).not.toHaveProperty("room");
  });
  it("nouveau jour : le cours arrive, avec le nouvel horaire et la nouvelle salle", () => {
    const day = daySchedule(data, d("2026-09-03"));
    expect(day.kind === "school" && day.courses).toEqual([
      { course: base.tuesday, subject: base.maths, start: "14:00", end: "14:45", room: "D2", status: "movedHere", exception: toThursday, weekUncertain: false },
    ]);
  });
  it("sans nouvel horaire ni salle : horaire et salle habituels ; trié avec les cours du jour", () => {
    const keep = make.courseException({ courseId: base.mathsAB.id, date: "2026-09-07", kind: "moved", newDate: "2026-09-08" });
    const day = daySchedule(withMoves([keep]), d("2026-09-08"));
    expect(day.kind === "school" && day.courses.map((c) => [c.course.id, c.status, c.start, c.room])).toEqual([
      [base.mathsAB.id, "movedHere", "08:15", "B12"],
      [base.tuesday.id, "scheduled", "08:15", undefined],
    ]);
  });
  it("même cours deux fois le même jour (habituel et déplacé ici, même horaire) : ordre stable, déplacés ici d'abord", () => {
    const sameTime = make.courseException({ courseId: base.tuesday.id, date: "2026-09-01", kind: "moved", newDate: "2026-09-08" });
    const again = make.courseException({ courseId: base.tuesday.id, date: "2026-09-15", kind: "moved", newDate: "2026-09-08" });
    const day = daySchedule(withMoves([sameTime, again]), d("2026-09-08"));
    expect(day.kind === "school" && day.courses.map((c) => [c.status, c.exception?.date])).toEqual([
      ["movedHere", "2026-09-01"],
      ["movedHere", "2026-09-15"],
      ["scheduled", undefined],
    ]);
  });
  it("les autres semaines et le cours habituel ne changent pas", () => {
    expect(ids(daySchedule(data, d("2026-09-08")))).toEqual([base.tuesday.id]);
    expect(daySchedule(data, d("2026-09-08"))).toEqual(daySchedule(base.data, d("2026-09-08")));
    expect(ids(daySchedule(data, d("2026-09-10")))).toEqual([]);
  });
  it("samedi, dimanche et vacances : le cours déplacé y apparaît", () => {
    const saturday = make.courseException({ courseId: base.tuesday.id, date: "2026-09-15", kind: "moved", newDate: "2026-09-19" });
    const holiday = make.courseException({ courseId: base.tuesday.id, date: "2026-12-15", kind: "moved", newDate: "2026-12-22", newStart: "10:00", newEnd: "11:00" });
    const moved = withMoves([saturday, holiday]);
    expect(daySchedule(moved, d("2026-09-19"))).toMatchObject({ kind: "school", courses: [{ status: "movedHere", course: { id: base.tuesday.id } }] });
    const day = daySchedule(moved, d("2026-12-22"));
    expect(day).toMatchObject({ kind: "holiday", courses: [{ status: "movedHere", start: "10:00" }] });
    expect(daySchedule(base.data, d("2026-12-22"))).toMatchObject({ kind: "holiday", courses: [] });
  });
  it("une séance d'origine qui n'a pas lieu ne crée jamais de cours ailleurs", () => {
    const cases = [
      make.courseException({ courseId: base.tuesday.id, date: "2026-09-02", kind: "moved", newDate: "2026-09-04" }), // mauvais jour
      make.courseException({ courseId: base.mathsB.id, date: "2026-08-24", kind: "moved", newDate: "2026-09-04" }), // semaine A : pas de cours B
      make.courseException({ courseId: base.workshop.id, date: "2026-11-02", kind: "moved", newDate: "2026-09-04" }), // hors validité
      make.courseException({ courseId: base.tuesday.id, date: "2026-12-22", kind: "moved", newDate: "2026-09-04" }), // vacances
      make.courseException({ courseId: base.tuesday.id, date: "2027-08-31", kind: "moved", newDate: "2026-09-04" }), // hors de l'année
      make.courseException({ courseId: base.tuesday.id, date: "2026-09-29", kind: "cancelled" }),
      deleted(make.courseException({ courseId: base.tuesday.id, date: "2026-09-22", kind: "moved", newDate: "2026-09-04" })),
      make.courseException({ courseId: "00000000-0000-4000-8000-00000000ffff", date: "2026-09-22", kind: "moved", newDate: "2026-09-04" }),
    ];
    expect(ids(daySchedule(withMoves(cases), d("2026-09-04")))).toEqual([]);
  });
  it("cours d'une matière supprimée : jamais affiché au nouveau jour", () => {
    const history = make.courseException({ courseId: base.data.courses[7]?.id, date: "2026-09-07", kind: "moved", newDate: "2026-09-04" });
    expect(ids(daySchedule(withMoves([history]), d("2026-09-04")))).toEqual([]);
  });
  it("semaine A/B inconnue au jour d'origine : le cours déplacé est marqué incertain", () => {
    const move = make.courseException({ courseId: base.mathsB.id, date: "2026-08-31", kind: "moved", newDate: "2026-09-02" });
    const unknown = { ...base.data, courseExceptions: [move], settings: make.settings() };
    expect(daySchedule(unknown, d("2026-09-02"))).toMatchObject({ kind: "school", courses: [{ status: "movedHere", weekUncertain: true }] });
  });
  it("corrections A/B : la semaine d'origine suit la correction", () => {
    // La semaine du 7 septembre est A ; corrigée en B, le cours B de ce lundi a lieu et peut être déplacé
    const move = make.courseException({ courseId: base.mathsB.id, date: "2026-09-07", kind: "moved", newDate: "2026-09-09" });
    const corrected = make.settings({ weekAReference: "2026-08-26", weekLetterCorrections: [{ from: "2026-09-07", letter: "B" }] });
    expect(ids(daySchedule(withMoves([move]), d("2026-09-09")))).toEqual([]);
    expect(ids(daySchedule(withMoves([move], corrected), d("2026-09-09")))).toEqual([base.mathsB.id]);
  });
  it("prochain cours : le jour d'origine est sauté, le nouveau jour compte", () => {
    const next = nextCourse(data, base.maths.id, { date: d("2026-08-31"), time: t("09:00") });
    expect(next).toMatchObject({ date: "2026-09-03", scheduled: { status: "movedHere", start: "14:00" } });
    const holiday = make.courseException({ courseId: base.mathsAB.id, date: "2027-01-04", kind: "moved", newDate: "2026-12-23" });
    expect(nextCourse(withMoves([holiday]), base.maths.id, { date: d("2026-12-19"), time: t("12:00") })).toMatchObject({ date: "2026-12-23" });
  });
  it("sessionOn : la séance habituelle a-t-elle lieu ce jour-là ?", () => {
    expect(sessionOn(base.data, base.tuesday, d("2026-09-01"))).toBe("yes");
    expect(sessionOn(base.data, base.mathsB, d("2026-08-31"))).toBe("yes");
    expect(sessionOn(base.data, base.mathsB, d("2026-08-24"))).toBeUndefined();
    expect(sessionOn({ ...base.data, settings: make.settings() }, base.mathsB, d("2026-08-24"))).toBe("unknown");
    expect(sessionOn(base.data, base.workshop, d("2026-09-01"))).toBeUndefined();
    expect(sessionOn(base.data, base.workshop, d("2026-08-31"))).toBeUndefined();
    expect(sessionOn(base.data, base.workshop, d("2026-11-02"))).toBeUndefined();
    expect(sessionOn(base.data, base.workshop, d("2026-09-07"))).toBe("yes");
  });
});

it("isAbsent : annulé ou parti un autre jour", () => {
  expect((["scheduled", "moved", "cancelled", "movedAway", "movedHere"] as const).map((status) => isAbsent({ status }))).toEqual([false, false, true, true, false]);
});
