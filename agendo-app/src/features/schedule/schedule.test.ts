/* Logique de l'onglet Horaire : semaine, jour, placement, pauses, minuit, heure d'été/hiver */
import { afterEach, describe, expect, it, vi } from "vitest";
import { make, must } from "../../../tests/fixtures/domain";
import { emptyDataset, type Dataset } from "../../domain/dataset";
import type { LocalDate, LocalTime } from "../../domain/schemas/common";
import { localDateOf } from "../../domain/dates";
import { localTimeOf } from "../../domain/times";
import { daySchedule, type ScheduledCourse } from "../../services/queries/schedule";
import { statusClass } from "./status-class";
import {
  courseBadges,
  blockLabel,
  courseLabel,
  courseLine,
  coursesOf,
  dayEntries,
  dayInWeek,
  dayLabelOf,
  exceptionSummary,
  itemKey,
  moveWarnings,
  sessionDateOf,
  DAY_MIN_WIDTH,
  gridBounds,
  gridMarks,
  HOURS_COLUMN,
  COLUMN_GAP,
  LANE_MIN_WIDTH,
  weekColumns,
  isoWeekNumber,
  nowPosition,
  patternLabel,
  placeCourses,
  roomOf,
  shortDate,
  teacherOf,
  timingOf,
  weekdayLabel,
  weekdayOf,
  weekRangeLabel,
  weekView,
} from "./schedule";

const d = (s: string) => s as LocalDate;
const tm = (s: string) => s as LocalTime;

function dataset(extra: Partial<Dataset> = {}) {
  const year = make.year();
  const rossi = make.teacher({ displayName: "M. Rossi" });
  const keller = make.teacher({ displayName: "Mme Keller" });
  const maths = make.subject({ catalogKey: "maths", room: "D305", teacherId: rossi.id });
  const geo = make.subject({ catalogKey: "geographie", icon: "🌍" });
  const courses = {
    maths: make.course({ yearId: year.id, subjectId: maths.id, weekday: 2, start: "10:10", end: "11:45" }),
    geo: make.course({ yearId: year.id, subjectId: geo.id, weekday: 2, start: "08:15", end: "09:50", room: "CE02", teacherId: keller.id }),
    french: make.course({ yearId: year.id, subjectId: geo.id, weekday: 1, start: "08:15", end: "09:00", week: "A" }),
  };
  const data: Dataset = { ...emptyDataset(), years: [year], teachers: [rossi, keller], subjects: [maths, geo], courses: Object.values(courses), settings: make.settings({ currentYearId: year.id }), ...extra };
  return { data, year, maths, geo, rossi, keller, courses };
}

describe("textes", () => {
  it("jours, dates courtes, semaines", () => {
    expect(weekdayLabel(1)).toBe("Lu");
    expect(weekdayLabel(7, "long")).toBe("dimanche");
    expect(shortDate(d("2026-11-30"))).toBe("30 nov.");
    expect(shortDate(d("2027-01-04"))).toBe("4 janv.");
    expect(patternLabel("AB")).toBe("Toutes les semaines");
    expect(patternLabel("B")).toBe("Semaine B");
    expect(weekdayOf(d("2026-12-06"))).toBe(7);
  });

  it("numéro de semaine ISO, y compris autour du Nouvel An", () => {
    expect(isoWeekNumber(d("2026-11-30"))).toBe(49);
    expect(isoWeekNumber(d("2026-12-31"))).toBe(53); // 2026 a 53 semaines
    expect(isoWeekNumber(d("2027-01-03"))).toBe(53);
    expect(isoWeekNumber(d("2027-01-04"))).toBe(1);
    expect(isoWeekNumber(d("2025-12-29"))).toBe(1); // semaine 1 de 2026
  });
});

describe("semaine", () => {
  it("lundi à vendredi, numéro, période affichée, lettre inconnue", () => {
    const { data } = dataset();
    const week = weekView(data, d("2026-12-03"));
    expect(week.monday).toBe("2026-11-30");
    expect(week.days.map((x) => x.date)).toEqual(["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"]);
    expect(week.weekNumber).toBe(49);
    expect(week.weekLetter).toBeNull();
    expect(weekRangeLabel(week)).toBe("30 nov. – 4 déc.");
    expect(coursesOf(must(week.days[1]).schedule).map((c) => c.start)).toEqual(["08:15", "10:10"]);
  });

  it("semaine A/B inconnue : le cours A est gardé et la semaine signalée incertaine", () => {
    const { data } = dataset();
    const week = weekView(data, d("2026-12-01"));
    expect(week.uncertain).toBe(true);
    expect(coursesOf(must(week.days[0]).schedule)[0]?.weekUncertain).toBe(true);
  });

  it("semaine B connue : le cours A disparaît, plus d'incertitude", () => {
    const { data } = dataset();
    const week = weekView({ ...data, settings: make.settings({ weekAReference: "2026-11-23" }) }, d("2026-12-01"));
    expect(week.weekLetter).toBe("B");
    expect(week.uncertain).toBe(false);
    expect(coursesOf(must(week.days[0]).schedule)).toEqual([]);
  });

  it("samedi et dimanche seulement s'ils ont des cours", () => {
    const { data, year, maths } = dataset();
    const saturday = make.course({ yearId: year.id, subjectId: maths.id, weekday: 6, start: "09:00", end: "10:00" });
    const week = weekView({ ...data, courses: [...data.courses, saturday] }, d("2026-12-01"));
    expect(week.days.map((x) => x.weekday)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(weekRangeLabel(week)).toBe("30 nov. – 5 déc.");
  });

  it("jour montré : le jour demandé s'il est dans la semaine, sinon lundi", () => {
    const { data } = dataset();
    const week = weekView(data, d("2026-12-06"));
    expect(dayInWeek(week, d("2026-12-02"))).toBe("2026-12-02");
    expect(dayInWeek(week, d("2026-12-06"))).toBe("2026-11-30");
  });

  it("vacances saisies : aucun cours ; hors année : rien", () => {
    const { data } = dataset({});
    const holiday = make.holiday({ label: "Noël", start: "2026-12-21", end: "2027-01-01" });
    const week = weekView({ ...data, holidays: [holiday] }, d("2026-12-22"));
    expect(week.days.every((x) => x.schedule.kind === "holiday")).toBe(true);
    expect(weekView(data, d("2027-07-06")).days.every((x) => x.schedule.kind === "outsideYear")).toBe(true);
  });
});

describe("moment d'un cours (fini, en cours, à venir)", () => {
  const course = { start: tm("10:10"), end: tm("11:45") };
  it.each([
    ["2026-12-01", "10:09", "upcoming"],
    ["2026-12-01", "10:10", "current"],
    ["2026-12-01", "11:44", "current"],
    ["2026-12-01", "11:45", "past"],
    ["2026-12-02", "08:00", "past"],
    ["2026-11-30", "23:59", "upcoming"],
  ] as const)("le %s à %s → %s", (date, time, expected) => {
    expect(timingOf(d("2026-12-01"), course, { date: d(date), time: tm(time) })).toBe(expected);
  });

  it("minuit : à 23:59 le cours de demain est « à venir », à 00:00 c'est aujourd'hui", () => {
    const tomorrow = d("2026-12-02");
    const early = { start: tm("00:00"), end: tm("00:45") };
    expect(timingOf(tomorrow, early, { date: d("2026-12-01"), time: tm("23:59") })).toBe("upcoming");
    expect(timingOf(tomorrow, early, { date: tomorrow, time: tm("00:00") })).toBe("current");
  });
});

describe("vue jour : pauses", () => {
  it("pause affichée à partir de 10 minutes, pas pour un simple changement de salle", () => {
    const { data } = dataset();
    const courses = coursesOf(must(weekView(data, d("2026-12-01")).days[1]).schedule);
    const entries = dayEntries(courses);
    expect(entries.map((e) => e.kind)).toEqual(["course", "break", "course"]);
    expect(entries[1]).toEqual({ kind: "break", start: "09:50", end: "10:10", minutes: 20 });
    const close = [{ ...must(courses[0]), start: tm("08:00"), end: tm("08:45") }, { ...must(courses[1]), start: tm("08:50"), end: tm("09:35") }];
    expect(dayEntries(close).map((e) => e.kind)).toEqual(["course", "course"]);
  });

  it("cours qui se chevauchent : la pause part de la fin la plus tardive", () => {
    const { data } = dataset();
    const [a, b] = coursesOf(must(weekView(data, d("2026-12-01")).days[1]).schedule) as [ScheduledCourse, ScheduledCourse];
    const long = { ...a, start: tm("08:00"), end: tm("12:00") };
    const inside = { ...b, start: tm("09:00"), end: tm("10:00") };
    const after = { ...b, start: tm("12:30"), end: tm("13:00") };
    expect(dayEntries([long, inside, after]).filter((e) => e.kind === "break")).toEqual([{ kind: "break", start: "12:00", end: "12:30", minutes: 30 }]);
  });
});

describe("vue semaine : placement", () => {
  it("bornes à l'heure pleine ; cadre par défaut sans cours", () => {
    const { data } = dataset();
    const week = weekView(data, d("2026-12-01"));
    expect(gridBounds(week.days)).toEqual({ start: 480, end: 720 });
    expect(gridBounds(weekView(emptyDataset(), d("2026-12-01")).days)).toEqual({ start: 480, end: 1020 });
  });

  it("hauteur proportionnelle à la durée ; repères aux débuts des cours", () => {
    const { data } = dataset();
    const week = weekView(data, d("2026-12-01"));
    const bounds = gridBounds(week.days);
    const placed = placeCourses(coursesOf(must(week.days[1]).schedule), bounds);
    expect(placed[0]).toMatchObject({ top: 15 / 240, height: 95 / 240, lane: 0, lanes: 1 });
    expect(gridMarks(week.days, bounds)).toEqual([
      { label: "8h15", top: 15 / 240 },
      { label: "10h10", top: 130 / 240 },
    ]);
  });

  it("cours qui se chevauchent : côte à côte ; colonne libérée ensuite", () => {
    const { data } = dataset();
    const [a, b] = coursesOf(must(weekView(data, d("2026-12-01")).days[1]).schedule) as [ScheduledCourse, ScheduledCourse];
    const list = [
      { ...a, start: tm("08:00"), end: tm("10:00") },
      { ...b, start: tm("08:30"), end: tm("09:00") },
      { ...b, start: tm("09:15"), end: tm("09:45") },
      { ...a, start: tm("11:00"), end: tm("12:00") },
    ];
    const placed = placeCourses(list, { start: 480, end: 720 });
    expect(placed.map((p) => [p.lane, p.lanes])).toEqual([[0, 2], [1, 2], [1, 2], [0, 1]]);
  });

  it("durée minimale dessinée : un cours court garde 30 minutes, les voisins passent à côté, l'horaire réel est gardé", () => {
    const { data } = dataset();
    const [a, b] = coursesOf(must(weekView(data, d("2026-12-01")).days[1]).schedule) as [ScheduledCourse, ScheduledCourse];
    const list = [
      { ...a, start: tm("10:00"), end: tm("10:10") }, // 10 min, dessiné 30 min (jusqu'à 10h30)
      { ...b, start: tm("10:20"), end: tm("10:35") }, // commence pendant la part dessinée : à côté
      { ...a, start: tm("10:50"), end: tm("11:20") }, // commence quand les deux autres sont finis : seul, pleine largeur
    ];
    const bounds = { start: 480, end: 720 };
    const placed = placeCourses(list, bounds, 30);
    expect(placed.map((p) => [p.lane, p.lanes])).toEqual([[0, 2], [1, 2], [0, 1]]);
    expect(placed[0]?.height).toBe(30 / 240); // 10 min réelles, 30 min dessinées
    expect(placed[0]?.item.end).toBe("10:10"); // l'horaire réel n'est pas touché
    expect(placed[1]?.height).toBe(30 / 240);
    expect(placed[2]?.height).toBe(30 / 240); // 30 min : inchangé
    // sans durée minimale : comportement d'avant (aucun chevauchement)
    expect(placeCourses(list, bounds).map((p) => p.lanes)).toEqual([1, 1, 1]);
    expect(placeCourses(list, bounds)[0]?.height).toBe(10 / 240);
  });

  it("bornes de la grille : un cours très court en fin de journée ne sort pas du cadre", () => {
    const { data, year, maths } = dataset();
    const late = make.course({ yearId: year.id, subjectId: maths.id, weekday: 3, start: "15:50", end: "16:00" });
    const week = weekView({ ...data, courses: [...data.courses, late] }, d("2026-12-01"));
    expect(gridBounds(week.days)).toEqual({ start: 480, end: 960 });
    // dessiné 30 minutes (jusqu'à 16h20) : la grille va jusqu'à 17h00
    expect(gridBounds(week.days, 30)).toEqual({ start: 480, end: 1020 });
  });

  it("colonnes : cinq jours égaux, un jour à plusieurs cours côte à côte plus large, au-delà de cinq jours défilement", () => {
    // cinq jours sans cours simultanés : largeur égale, pas de défilement forcé
    const five = weekColumns([1, 1, 1, 1, 1]);
    expect(five.template).toBe(`${HOURS_COLUMN}px ${Array(5).fill(`minmax(${DAY_MIN_WIDTH}px, 1fr)`).join(" ")}`);
    expect(five.minWidth).toBe(HOURS_COLUMN + 5 * DAY_MIN_WIDTH + 5 * COLUMN_GAP);
    expect(five.minWidth).toBeLessThanOrEqual(300); // tient dans un iPhone SE sans défiler
    // trois cours côte à côte un jour : ce jour prend 3 × la largeur d'un cours, les autres gardent leur minimum
    const lanes = weekColumns([1, 2, 3, 1, 1]);
    expect(lanes.template).toContain(`minmax(${2 * LANE_MIN_WIDTH}px, 2fr)`);
    expect(lanes.template).toContain(`minmax(${3 * LANE_MIN_WIDTH}px, 3fr)`);
    expect(lanes.minWidth).toBe(HOURS_COLUMN + 3 * DAY_MIN_WIDTH + 5 * LANE_MIN_WIDTH + 5 * COLUMN_GAP);
    // sept jours : chaque jour a au moins la largeur d'un cours lisible, la grille défile
    const seven = weekColumns([1, 1, 1, 1, 1, 1, 1]);
    expect(seven.template).toBe(`${HOURS_COLUMN}px ${Array(7).fill(`minmax(${LANE_MIN_WIDTH}px, 1fr)`).join(" ")}`);
    expect(seven.minWidth).toBe(HOURS_COLUMN + 7 * LANE_MIN_WIDTH + 7 * COLUMN_GAP);
    expect(seven.minWidth).toBeGreaterThan(370);
  });

  it("ligne « maintenant » seulement dans la grille", () => {
    expect(nowPosition(tm("10:00"), { start: 480, end: 720 })).toBe(0.5);
    expect(nowPosition(tm("07:59"), { start: 480, end: 720 })).toBeUndefined();
    expect(nowPosition(tm("12:01"), { start: 480, end: 720 })).toBeUndefined();
  });
});

describe("salle, enseignant, états", () => {
  it("salle : déplacement, puis cours, puis matière ; enseignant : cours, puis matière", () => {
    const { data, rossi, keller } = dataset();
    const [geo, maths] = coursesOf(must(weekView(data, d("2026-12-01")).days[1]).schedule) as [ScheduledCourse, ScheduledCourse];
    expect(roomOf(geo)).toBe("CE02");
    expect(roomOf(maths)).toBe("D305");
    expect(teacherOf(geo, [rossi, keller])).toBe("Mme Keller");
    expect(teacherOf(maths, [rossi, keller])).toBe("M. Rossi");
    expect(teacherOf(maths, [])).toBeUndefined();
    expect(courseLine(maths, [rossi])).toBe("10h10–11h45 · D305 · M. Rossi");
    expect(courseLine({ ...maths, subject: { ...maths.subject, room: undefined } as never }, [])).toBe("10h10–11h45");
  });

  it("annulé, déplacé, en cours, semaine incertaine ; nom accessible complet", () => {
    const { data, rossi, courses } = dataset();
    const exceptions = [
      make.courseException({ courseId: courses.maths.id, date: "2026-12-01", kind: "moved", newRoom: "B104" }),
      make.courseException({ courseId: courses.geo.id, date: "2026-12-01", kind: "cancelled" }),
    ];
    const [geo, maths] = coursesOf(must(weekView({ ...data, courseExceptions: exceptions }, d("2026-12-01")).days[1]).schedule) as [ScheduledCourse, ScheduledCourse];
    expect(courseBadges(geo, "current")).toEqual(["Annulé"]);
    expect(courseBadges(maths, "current")).toEqual(["Déplacé", "En cours"]);
    const french = must(coursesOf(must(weekView(data, d("2026-11-30")).days[0]).schedule)[0]);
    expect(courseBadges(french, "past")).toEqual(["A? semaine inconnue"]);
    expect(courseLabel("Mathématiques", d("2026-12-01"), maths, [rossi], "upcoming")).toBe("Mathématiques, 10h10–11h45 · B104 · M. Rossi, Déplacé, mardi 1 déc.");
    // Vue semaine : le texte visible du bloc d'abord (« Mathématiques B104 »), puis le détail
    expect(blockLabel("Mathématiques", d("2026-12-01"), maths, [rossi], "upcoming")).toBe("Mathématiques B104, 10h10–11h45, M. Rossi, Déplacé, mardi 1 déc.");
  });
});

describe("changement d'heure (été/hiver) et minuit, à l'heure de Genève", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("le dimanche du passage à l'heure d'été, la date et l'heure suivent l'heure affichée par le téléphone", () => {
    vi.stubEnv("TZ", "Europe/Zurich");
    // 28.03.2027 : à 2h00, il est 3h00
    const before = new Date("2027-03-28T00:59:00Z");
    const after = new Date("2027-03-28T01:00:00Z");
    expect([localDateOf(before), localTimeOf(before)]).toEqual(["2027-03-28", "01:59"]);
    expect([localDateOf(after), localTimeOf(after)]).toEqual(["2027-03-28", "03:00"]);
    // Le lundi suivant reste un lundi : les jours se comptent en dates, jamais en heures
    const { data } = dataset();
    const monday = weekView(data, localDateOf(new Date("2027-03-29T06:00:00Z")));
    expect(monday.monday).toBe("2027-03-29");
    expect(monday.weekNumber).toBe(13);
  });

  it("passage à l'heure d'hiver : 2h00 → 2h00 une deuxième fois ; même jour, cours aux mêmes heures", () => {
    vi.stubEnv("TZ", "Europe/Zurich");
    // 25.10.2026 : à 3h00, il est 2h00
    const first = new Date("2026-10-25T00:30:00Z");
    const second = new Date("2026-10-25T01:30:00Z");
    expect(localTimeOf(first)).toBe("02:30");
    expect(localTimeOf(second)).toBe("02:30");
    const { data } = dataset();
    const week = weekView(data, localDateOf(new Date("2026-10-27T07:00:00Z")));
    expect(coursesOf(must(week.days[1]).schedule).map((c) => [c.start, c.end])).toEqual([
      ["08:15", "09:50"],
      ["10:10", "11:45"],
    ]);
  });

  it("minuit à Genève : 23h59 le 1er décembre, puis 0h00 le 2 décembre", () => {
    vi.stubEnv("TZ", "Europe/Zurich");
    expect(localDateOf(new Date("2026-12-01T22:59:00Z"))).toBe("2026-12-01");
    expect(localDateOf(new Date("2026-12-01T23:00:00Z"))).toBe("2026-12-02");
  });
});

describe("cours déplacé vers un autre jour", () => {
  // Mardi 1er décembre : maths 10:10–11:45 déplacé au jeudi 3 décembre 08:15–09:50 (même heure que rien), salle B1
  const base = dataset();
  const exception = make.courseException({ courseId: base.courses.maths.id, date: "2026-12-01", kind: "moved", newDate: "2026-12-03", newStart: "08:15", newEnd: "09:50", newRoom: "B1" });
  const data = { ...base.data, courseExceptions: [exception] };
  const now = { date: d("2026-12-01"), time: tm("10:30") };
  const away = must(coursesOf(daySchedule(data, d("2026-12-01"))).find((c) => c.course.id === base.courses.maths.id));
  const here = must(coursesOf(daySchedule(data, d("2026-12-03")))[0]);

  it("jour d'origine : « Déplacé au jeudi 3 déc. », jamais « En cours »", () => {
    expect(away.status).toBe("movedAway");
    expect(courseBadges(away, "current")).toEqual(["Déplacé au jeudi 3 déc."]);
    expect(courseLabel("Mathématiques", d("2026-12-01"), away, base.data.teachers, timingOf(d("2026-12-01"), away, now))).toBe(
      "Mathématiques, 10h10–11h45 · D305 · M. Rossi, Déplacé au jeudi 3 déc., mardi 1 déc.",
    );
  });
  it("nouveau jour : « Déplacé ici (du mardi 1 déc.) », nouvel horaire et nouvelle salle", () => {
    expect(courseBadges(here, "current")).toEqual(["Déplacé ici (du mardi 1 déc.)", "En cours"]);
    expect(blockLabel("Mathématiques", d("2026-12-03"), here, base.data.teachers, "upcoming")).toBe("Mathématiques B1, 8h15–9h50, M. Rossi, Déplacé ici (du mardi 1 déc.), jeudi 3 déc.");
    expect(dayLabelOf(d("2026-12-05"))).toBe("samedi 5 déc.");
  });
  it("clé d'affichage et date de la séance", () => {
    expect(itemKey(away)).toBe(base.courses.maths.id);
    expect(itemKey(here)).toBe(`${base.courses.maths.id}:${exception.id}`);
    expect(sessionDateOf(away, d("2026-12-01"))).toBe("2026-12-01");
    expect(sessionDateOf(here, d("2026-12-03"))).toBe("2026-12-01");
  });
  it("classes d'affichage selon l'état", () => {
    const classes = (["scheduled", "moved", "cancelled", "movedAway", "movedHere"] as const).map((status) => statusClass({ status }));
    expect(classes[0]).toBe("");
    expect(classes[1]).toBe(classes[4]);
    expect(new Set(classes.slice(1, 4)).size).toBe(3);
  });
  it("samedi : la semaine affiche le samedi quand un cours y est déplacé", () => {
    const saturday = make.courseException({ courseId: base.courses.maths.id, date: "2026-12-01", kind: "moved", newDate: "2026-12-05" });
    expect(weekView({ ...base.data, courseExceptions: [saturday] }, d("2026-12-01")).days.map((x) => x.weekday)).toEqual([1, 2, 3, 4, 5, 6]);
  });
  it("pendant des vacances : seul le cours déplacé est montré", () => {
    const holiday = make.holiday({ start: "2026-12-21", end: "2027-01-01" });
    const into = make.courseException({ courseId: base.courses.maths.id, date: "2026-12-15", kind: "moved", newDate: "2026-12-22" });
    const week = weekView({ ...base.data, holidays: [holiday], courseExceptions: [into] }, d("2026-12-22"));
    expect(week.days.map((x) => [x.schedule.kind, coursesOf(x.schedule).length])).toEqual([["holiday", 0], ["holiday", 1], ["holiday", 0], ["holiday", 0], ["holiday", 0]]);
  });
});

describe("avertissements d'un déplacement (jamais bloquants)", () => {
  const base = dataset();
  const holiday = make.holiday({ label: "Vacances de Noël", start: "2026-12-21", end: "2027-01-01" });
  const data = { ...base.data, holidays: [holiday] };
  const maths = base.courses.maths;
  it("autre cours au même moment : signalé ; la séance elle-même et les cours absents ne comptent pas", () => {
    // Mardi 8 décembre, maths déplacé à 08:30 : chevauche la géographie (08:15–09:50)
    expect(moveWarnings(data, maths, d("2026-12-08"), { date: d("2026-12-08"), start: tm("08:30"), end: tm("09:00") }).conflicts.map((c) => c.course.id)).toEqual([base.courses.geo.id]);
    // Même horaire, même jour : pas de conflit avec soi-même
    expect(moveWarnings(data, maths, d("2026-12-08"), { date: d("2026-12-08"), start: tm("10:10"), end: tm("11:45") })).toEqual({ holidays: [], conflicts: [] });
    // Géographie annulée ce jour-là : plus de conflit
    const cancelled = make.courseException({ courseId: base.courses.geo.id, date: "2026-12-08", kind: "cancelled" });
    const withCancel = { ...data, courseExceptions: [cancelled] };
    expect(moveWarnings(withCancel, maths, d("2026-12-08"), { date: d("2026-12-08"), start: tm("08:30"), end: tm("09:00") }).conflicts).toEqual([]);
  });
  it("vers un autre jour : conflits de ce jour-là ; un cours déjà déplacé ici compte", () => {
    const moved = make.courseException({ courseId: base.courses.geo.id, date: "2026-12-08", kind: "moved", newDate: "2026-12-09", newStart: "10:00", newEnd: "11:00" });
    const withMove = { ...data, courseExceptions: [moved] };
    expect(moveWarnings(withMove, maths, d("2026-12-08"), { date: d("2026-12-09"), start: tm("10:10"), end: tm("11:45") }).conflicts.map((c) => c.status)).toEqual(["movedHere"]);
    // Le cours lui-même, déjà déplacé à cette date (modification du déplacement) : pas un conflit
    const self = make.courseException({ courseId: maths.id, date: "2026-12-08", kind: "moved", newDate: "2026-12-10" });
    expect(moveWarnings({ ...data, courseExceptions: [self] }, maths, d("2026-12-08"), { date: d("2026-12-10"), start: tm("10:10"), end: tm("11:45") }).conflicts).toEqual([]);
  });
  it("vacances : leur nom est donné (l'élève confirme) ; hors de l'année : rien", () => {
    expect(moveWarnings(data, maths, d("2026-12-15"), { date: d("2026-12-22"), start: tm("10:10"), end: tm("11:45") })).toEqual({ holidays: ["Vacances de Noël"], conflicts: [] });
    expect(moveWarnings(data, maths, d("2026-12-15"), { date: d("2027-08-01"), start: tm("10:10"), end: tm("11:45") })).toEqual({ holidays: [], conflicts: [] });
  });
});

describe("exceptions présentées avant un changement de jour", () => {
  it("annulé ; déplacé (autre jour, horaire, salle : seulement ce qui change)", () => {
    expect(exceptionSummary(make.courseException({ date: "2026-11-30" }))).toBe("Annulé le 30.11.2026");
    expect(exceptionSummary(make.courseException({ date: "2026-11-30", kind: "moved", newRoom: "B1" }))).toBe("Déplacé le 30.11.2026 : B1");
    expect(exceptionSummary(make.courseException({ date: "2026-11-30", kind: "moved", newStart: "10:00", newEnd: "10:45" }))).toBe("Déplacé le 30.11.2026 : 10h00–10h45");
    expect(exceptionSummary(make.courseException({ date: "2026-11-30", kind: "moved", newDate: "2026-12-05" }))).toBe("Déplacé le 30.11.2026 : au samedi 5 déc.");
  });
});
