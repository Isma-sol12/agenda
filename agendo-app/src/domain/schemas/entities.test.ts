/* Tests d'acceptation et de refus de chaque entité */
import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { DEVICE, raw, uuid } from "../../../tests/fixtures/domain";
import { AcademicPeriodSchema, AcademicYearSchema, HolidaySchema, MAX_PERIODS_PER_YEAR } from "./academic";
import { AssessmentSchema, MAX_REMINDERS, MAX_REVISION_ITEMS } from "./assessment";
import { CourseExceptionSchema, CourseSchema, MAX_SLOT_NAMES_PER_COURSE } from "./course";
import { GoalSchema, GradeSchema } from "./grade";
import { HomeworkSchema } from "./homework";
import { SettingsSchema } from "./settings";
import { LessonSlotSetSchema, MAX_LESSON_SLOTS, StudentProfileSchema } from "./student";
import { SubjectSchema, TeacherSchema } from "./subject";
import { isLive } from "./sync";
import { addDays, parseLocalDate } from "../dates";
import { textSchema, KeySchema } from "./common";

type Raw = Record<string, unknown>;
const accepts = (schema: z.ZodType, value: unknown) => schema.safeParse(value).success;
const later = "2026-08-21T08:00:00.000Z";
const earlier = "2026-08-19T08:00:00.000Z";

/** Toutes les entités synchronisables, avec leur fabrique d'objet valide. */
const ENTITIES: Array<[string, z.ZodType, (o?: Raw) => Raw]> = [
  ["AcademicYear", AcademicYearSchema, raw.year],
  ["AcademicPeriod", AcademicPeriodSchema, raw.period],
  ["Holiday", HolidaySchema, raw.holiday],
  ["Teacher", TeacherSchema, raw.teacher],
  ["Subject", SubjectSchema, raw.subject],
  ["Course", CourseSchema, raw.course],
  ["CourseException", CourseExceptionSchema, raw.courseException],
  ["Homework", HomeworkSchema, raw.homework],
  ["Assessment", AssessmentSchema, raw.assessment],
  ["Grade", GradeSchema, raw.grade],
  ["Goal", GoalSchema, raw.goal],
  ["StudentProfile", StudentProfileSchema, raw.profile],
  ["LessonSlotSet", LessonSlotSetSchema, raw.lessonSlotSet],
];

describe.each(ENTITIES)("%s : champs communs", (_, schema, build) => {
  it("accepte un objet valide, actif ou supprimé", () => {
    expect(accepts(schema, build())).toBe(true);
    expect(accepts(schema, build({ updatedAt: later, rev: 7, deletedAt: later }))).toBe(true);
  });
  it("refuse un champ inconnu (objet strict)", () => expect(accepts(schema, build({ extra: 1 }))).toBe(false));
  it.each(["id", "createdAt", "updatedAt", "rev", "updatedBy"])("refuse l'absence de %s", (field) => {
    const value = build();
    Reflect.deleteProperty(value, field);
    expect(accepts(schema, value)).toBe(false);
  });
  it("refuse un identifiant invalide", () => {
    expect(accepts(schema, build({ id: "1733150000000abc" }))).toBe(false);
    expect(accepts(schema, build({ updatedBy: "appareil" }))).toBe(false);
  });
  it("refuse un numéro de version invalide", () => {
    for (const rev of [0, -1, 1.5]) expect(accepts(schema, build({ rev }))).toBe(false);
  });
  it("refuse une chronologie impossible", () => {
    expect(accepts(schema, build({ updatedAt: earlier }))).toBe(false);
    expect(accepts(schema, build({ deletedAt: earlier }))).toBe(false);
  });
  it("refuse ce qui n'est pas un objet", () => {
    for (const v of [null, "x", 1, []]) expect(accepts(schema, v)).toBe(false);
  });
});

describe("isLive", () => {
  it("distingue actif et supprimé", () => {
    expect(isLive({})).toBe(true);
    expect(isLive({ deletedAt: later as never })).toBe(false);
  });
});

describe("textSchema et KeySchema", () => {
  const t = textSchema(10);
  const multi = textSchema(10, { multiline: true });
  const bidi = String.fromCodePoint(0x202e);
  it("accepte un texte normal, accents et émojis compris", () => {
    for (const v of ["Maths", "Éco & arts", "📐 Géo", "a"]) expect(accepts(t, v)).toBe(true);
  });
  it("refuse vide, trop long, espaces autour, caractères de contrôle", () => {
    for (const v of ["", "12345678901", " Maths", "Maths ", "a\nb", "a\tb", "a\u0000b", `a${bidi}b`]) expect(accepts(t, v)).toBe(false);
  });
  it("le texte multiligne accepte le retour à la ligne seulement", () => {
    expect(accepts(multi, "a\nb")).toBe(true);
    expect(accepts(multi, "a\tb")).toBe(false);
    expect(accepts(multi, "a\rb")).toBe(false);
    expect(accepts(multi, `a${bidi}b`)).toBe(false);
  });
  it("une clé est en minuscules, chiffres et tirets", () => {
    for (const v of ["maths", "andre-chavanne", "geneve-college", "h1", "arts_visuels"]) expect(accepts(KeySchema, v)).toBe(true);
    for (const v of ["", "Maths", "-a", "a-", "a--b", "a__b", "_a", "a_-b", "é", "a b", "a".repeat(61)]) expect(accepts(KeySchema, v)).toBe(false);
  });
});

describe("AcademicYear", () => {
  it("refuse une fin avant ou égale au début", () => {
    expect(accepts(AcademicYearSchema, raw.year({ end: "2026-08-24" }))).toBe(false);
    expect(accepts(AcademicYearSchema, raw.year({ end: "2026-08-01" }))).toBe(false);
  });
  it("refuse un libellé vide ou trop long", () => {
    expect(accepts(AcademicYearSchema, raw.year({ label: "" }))).toBe(false);
    expect(accepts(AcademicYearSchema, raw.year({ label: "x".repeat(21) }))).toBe(false);
  });
});

describe("AcademicPeriod", () => {
  it("accepte un numéro de 1 à la borne technique et un libellé facultatif", () => {
    expect(accepts(AcademicPeriodSchema, raw.period({ order: MAX_PERIODS_PER_YEAR, label: "Semestre 1" }))).toBe(true);
    expect(accepts(AcademicPeriodSchema, raw.period({ start: "2026-09-01", end: "2026-09-01" }))).toBe(true); // un seul jour
  });
  it.each([
    ["numéro 0", { order: 0 }],
    ["numéro au-delà de la borne technique", { order: MAX_PERIODS_PER_YEAR + 1 }],
    ["numéro non entier", { order: 1.5 }],
    ["poids nul", { weight: 0 }],
    ["poids négatif", { weight: -100 }],
    ["fin avant début", { start: "2026-11-27", end: "2026-08-24" }],
    ["année absente", { yearId: undefined }],
  ])("refuse : %s", (_, o) => expect(accepts(AcademicPeriodSchema, raw.period(o))).toBe(false));
});

describe("Holiday", () => {
  it("accepte un seul jour et les deux origines", () => {
    expect(accepts(HolidaySchema, raw.holiday({ start: "2026-12-08", end: "2026-12-08", source: "profile" }))).toBe(true);
  });
  it("refuse fin avant début et origine inconnue", () => {
    expect(accepts(HolidaySchema, raw.holiday({ start: "2027-01-02", end: "2027-01-01" }))).toBe(false);
    expect(accepts(HolidaySchema, raw.holiday({ source: "import" }))).toBe(false);
  });
});

describe("Teacher", () => {
  it("accepte un enseignant archivé", () => expect(accepts(TeacherSchema, raw.teacher({ archivedAt: later }))).toBe(true));
  it("refuse un nom vide, trop long ou piégé, et tout champ personnel", () => {
    expect(accepts(TeacherSchema, raw.teacher({ displayName: "" }))).toBe(false);
    expect(accepts(TeacherSchema, raw.teacher({ displayName: "x".repeat(41) }))).toBe(false);
    expect(accepts(TeacherSchema, raw.teacher({ displayName: "M. Rossi\u0007" }))).toBe(false);
    expect(accepts(TeacherSchema, raw.teacher({ email: "prof@example.com" }))).toBe(false);
  });
});

describe("Subject", () => {
  it("accepte une matière du catalogue, une matière personnelle, avec enseignant, salle, archivée", () => {
    expect(accepts(SubjectSchema, raw.subject({ catalogKey: undefined, customName: "Robotique" }))).toBe(true);
    expect(accepts(SubjectSchema, raw.subject({ teacherId: uuid(), room: "B204", archivedAt: later }))).toBe(true);
    expect(accepts(SubjectSchema, raw.subject({ countsInGeneralAverage: false }))).toBe(true);
    expect(accepts(SubjectSchema, raw.subject({ generalAverageWeight: 250 }))).toBe(true);
    expect(accepts(SubjectSchema, raw.subject({ generalAverageWeight: 0 }))).toBe(false);
    expect(accepts(SubjectSchema, raw.subject({ generalAverageWeight: 1.5 }))).toBe(false);
  });
  it.each([
    ["ni clé ni nom", { catalogKey: undefined }],
    ["couleur piégée (faille S1)", { color: "red;background:url(x)" }],
    ["icône piégée (faille S1)", { icon: '<img src=x onerror="alert(1)">' }],
    ["deux émojis", { icon: "📐📐" }],
    ["salle trop longue", { room: "x".repeat(21) }],
    ["clé de catalogue invalide", { catalogKey: "Maths!" }],
    ["enseignant invalide", { teacherId: "rossi" }],
    ["« compte dans la moyenne » absent", { countsInGeneralAverage: undefined }],
    ["ancien champ « archived » booléen", { archived: true }],
  ])("refuse : %s", (_, o) => expect(accepts(SubjectSchema, raw.subject(o))).toBe(false));
});

describe("Course", () => {
  it("accepte A/B, samedi, périodes, salle, enseignant, validité et origine partagée", () => {
    expect(
      accepts(
        CourseSchema,
        raw.course({
          weekday: 6,
          week: "B",
          slotNames: ["H3", "H4"],
          room: "B204",
          teacherId: uuid(),
          validFrom: "2026-08-24",
          validTo: "2027-01-29",
          source: "share",
          sourceLabel: "Léa",
        }),
      ),
    ).toBe(true);
    expect(accepts(CourseSchema, raw.course({ validFrom: "2026-09-01", validTo: "2026-09-01" }))).toBe(true);
  });
  it.each([
    ["jour 0", { weekday: 0 }],
    ["jour 8", { weekday: 8 }],
    ["fin = début", { end: "08:00" }],
    ["fin avant début", { start: "09:00", end: "08:00" }],
    ["rythme inconnu", { week: "C" }],
    ["validité inversée", { validFrom: "2027-01-29", validTo: "2026-08-24" }],
    ["période en double", { slotNames: ["H3", "H3"] }],
    ["trop de périodes", { slotNames: Array.from({ length: MAX_SLOT_NAMES_PER_COURSE + 1 }, (_, i) => `H${i}`) }],
    ["origine inconnue", { source: "web" }],
    ["sans année", { yearId: undefined }],
    ["sans matière", { subjectId: undefined }],
  ])("refuse : %s", (_, o) => expect(accepts(CourseSchema, raw.course(o))).toBe(false));
});

describe("CourseException", () => {
  it("accepte un cours annulé, ou déplacé (salle, horaire, ou les deux)", () => {
    expect(accepts(CourseExceptionSchema, raw.courseException({ note: "Prof absent" }))).toBe(true);
    expect(accepts(CourseExceptionSchema, raw.courseException({ kind: "moved", newRoom: "A101" }))).toBe(true);
    expect(accepts(CourseExceptionSchema, raw.courseException({ kind: "moved", newStart: "10:00", newEnd: "10:45" }))).toBe(true);
  });
  it("accepte un cours déplacé vers un autre jour (seul, ou avec horaire et salle), samedi compris", () => {
    expect(accepts(CourseExceptionSchema, raw.courseException({ kind: "moved", newDate: "2026-09-19" }))).toBe(true);
    expect(accepts(CourseExceptionSchema, raw.courseException({ kind: "moved", newDate: "2026-09-17", newStart: "10:00", newEnd: "10:45", newRoom: "A101" }))).toBe(true);
  });
  it.each([
    ["annulé avec nouvelle salle", { newRoom: "A101" }],
    ["déplacé sans changement", { kind: "moved" }],
    ["horaire incomplet", { kind: "moved", newStart: "10:00" }],
    ["horaire incomplet (fin seule)", { kind: "moved", newEnd: "10:45" }],
    ["horaire inversé", { kind: "moved", newStart: "10:45", newEnd: "10:00" }],
    ["type inconnu", { kind: "postponed" }],
    ["date invalide", { date: "2026-02-30" }],
    ["déplacé au même jour", { kind: "moved", newDate: "2026-11-30" }],
    ["nouvelle date invalide", { kind: "moved", newDate: "2026-02-30" }],
    ["annulé avec nouvelle date", { newDate: "2026-09-16" }],
  ])("refuse : %s", (_, o) => expect(accepts(CourseExceptionSchema, raw.courseException(o))).toBe(false));
});

describe("Homework", () => {
  it("accepte un devoir fait, multiligne, rattaché à un cours", () => {
    expect(accepts(HomeworkSchema, raw.homework({ text: "Ex. 4\nEx. 5", doneAt: later, courseId: uuid(), priority: 3 }))).toBe(true);
  });
  it.each([
    ["texte vide", { text: "" }],
    ["texte trop long", { text: "x".repeat(501) }],
    ["priorité 0", { priority: 0 }],
    ["priorité 4", { priority: 4 }],
    ["« fait » booléen", { done: true }],
    ["échéance invalide", { dueDate: "04.12.2026" }],
  ])("refuse : %s", (_, o) => expect(accepts(HomeworkSchema, raw.homework(o))).toBe(false));
});

describe("Assessment", () => {
  const item = (o: Raw = {}) => ({ id: uuid(), label: "Chapitre 3", ...o });
  it("accepte chapitres et rappels", () => {
    expect(
      accepts(
        AssessmentSchema,
        raw.assessment({
          kind: "recitation",
          title: "Vocabulaire",
          weight: 50,
          revisionItems: [item(), item({ doneAt: later })],
          reminders: [{ daysBefore: 2, time: "18:00" }, { daysBefore: 0, time: "07:00" }],
        }),
      ),
    ).toBe(true);
  });
  it.each([
    ["coefficient nul", { weight: 0 }],
    ["type inconnu", { kind: "exam" }],
    ["chapitres absents", { revisionItems: undefined }],
    ["chapitre en double", { revisionItems: [item({ id: uuid(1) }), item({ id: uuid(1) })] }],
    ["chapitre avec champ inconnu", { revisionItems: [item({ x: 1 })] }],
    ["trop de chapitres", { revisionItems: Array.from({ length: MAX_REVISION_ITEMS + 1 }, () => item()) }],
    ["rappel en double", { reminders: [{ daysBefore: 1, time: "18:00" }, { daysBefore: 1, time: "18:00" }] }],
    ["rappel trop tôt", { reminders: [{ daysBefore: 61, time: "18:00" }] }],
    ["trop de rappels", { reminders: Array.from({ length: MAX_REMINDERS + 1 }, (_, i) => ({ daysBefore: i, time: "18:00" })) }],
    ["note intégrée (ancien format)", { grade: 4.5 }],
  ])("refuse : %s", (_, o) => expect(accepts(AssessmentSchema, raw.assessment(o))).toBe(false));
});

describe("Grade", () => {
  it("accepte une note avec ou sans évaluation, de n'importe quelle valeur en centièmes", () => {
    expect(accepts(GradeSchema, raw.grade({ assessmentId: uuid(), label: "Oral" }))).toBe(true);
    // L'échelle (1 à 6, demi-points…) dépend des règles officielles : pas vérifiée ici
    for (const value of [0, 100, 425, 600, 2000]) expect(accepts(GradeSchema, raw.grade({ value }))).toBe(true);
  });
  it.each([
    ["valeur à virgule", { value: 4.5 }],
    ["valeur négative", { value: -100 }],
    ["coefficient nul", { weight: 0 }],
    ["sans période", { periodId: undefined }],
    ["sans matière", { subjectId: undefined }],
    ["date invalide", { date: "2026-13-01" }],
  ])("refuse : %s", (_, o) => expect(accepts(GradeSchema, raw.grade(o))).toBe(false));
});

describe("Goal", () => {
  it("accepte un objectif général ou de matière", () => {
    expect(accepts(GoalSchema, raw.goal())).toBe(true);
    expect(accepts(GoalSchema, raw.goal({ scope: "subject", subjectId: uuid() }))).toBe(true);
  });
  it.each([
    ["objectif de matière sans matière", { scope: "subject" }],
    ["objectif général avec matière", { subjectId: uuid() }],
    ["portée inconnue", { scope: "period" }],
    ["sans année", { yearId: undefined }],
    ["ancien champ schoolYear", { schoolYear: "2026-2027" }],
  ])("refuse : %s", (_, o) => expect(accepts(GoalSchema, raw.goal(o))).toBe(false));
});

describe("StudentProfile", () => {
  it("accepte un établissement de la liste ou un nom saisi", () => {
    expect(accepts(StudentProfileSchema, raw.profile({ onboardingDoneAt: later }))).toBe(true);
    expect(accepts(StudentProfileSchema, raw.profile({ schoolKey: undefined, customSchoolName: "Lycée X", cantonKey: "other" }))).toBe(true);
  });
  it("prénom facultatif (étape 3.1)", () => {
    expect(accepts(StudentProfileSchema, raw.profile({ firstName: undefined }))).toBe(true);
  });
  it.each([
    ["ni établissement ni nom", { schoolKey: undefined }],
    ["prénom vide", { firstName: "" }],
    ["prénom trop long", { firstName: "x".repeat(31) }],
    ["clé de canton invalide", { cantonKey: "Genève" }],
    ["degré 0", { gradeLevel: 0 }],
    ["degré au-delà de la borne", { gradeLevel: 21 }],
  ])("refuse : %s", (_, o) => expect(accepts(StudentProfileSchema, raw.profile(o))).toBe(false));
});

describe("LessonSlotSet", () => {
  const slot = (name: string, start: string, end: string) => ({ name, start, end });
  it("accepte des périodes qui se touchent", () => {
    expect(accepts(LessonSlotSetSchema, raw.lessonSlotSet({ slots: [slot("H1", "08:00", "08:45"), slot("H2", "08:45", "09:30")] }))).toBe(true);
  });
  it.each([
    ["aucune période", { slots: [] }],
    ["trop de périodes", { slots: Array.from({ length: MAX_LESSON_SLOTS + 1 }, (_, i) => slot(`H${i}`, "08:00", "08:45")) }],
    ["fin avant début", { slots: [slot("H1", "08:45", "08:00")] }],
    ["nom en double", { slots: [slot("H1", "08:00", "08:45"), slot("H1", "09:00", "09:45")] }],
    ["périodes superposées", { slots: [slot("H1", "08:00", "08:45"), slot("H2", "08:30", "09:15")] }],
    ["période avec champ inconnu", { slots: [{ ...slot("H1", "08:00", "08:45"), x: 1 }] }],
  ])("refuse : %s", (_, o) => expect(accepts(LessonSlotSetSchema, raw.lessonSlotSet(o))).toBe(false));
});

/** Lundi n semaines après le 4 janvier 2027. */
const mondayAfter = (n: number): string => addDays(parseLocalDate("2027-01-04"), 7 * n);

describe("Settings", () => {
  it("accepte des réglages complets ou minimaux", () => {
    expect(accepts(SettingsSchema, raw.settings())).toBe(true);
    expect(
      accepts(SettingsSchema, raw.settings({ language: "de", theme: "dark", currentYearId: uuid(), weekAReference: "2026-08-24", lastBackupAt: later })),
    ).toBe(true);
  });
  it.each([
    ["langue inconnue", { language: "ch" }],
    ["thème inconnu", { theme: "neon" }],
    ["appareil invalide", { deviceId: "iphone" }],
    ["référence A/B invalide", { weekAReference: "lundi" }],
    ["correction A/B pas un lundi", { weekLetterCorrections: [{ from: "2027-01-05", letter: "A" }] }],
    ["correction A/B lettre inconnue", { weekLetterCorrections: [{ from: "2027-01-04", letter: "C" }] }],
    ["correction A/B en double", { weekLetterCorrections: [{ from: "2027-01-04", letter: "A" }, { from: "2027-01-04", letter: "B" }] }],
    ["correction A/B champ inconnu", { weekLetterCorrections: [{ from: "2027-01-04", letter: "A", note: "x" }] }],
    ["trop de corrections A/B", { weekLetterCorrections: Array.from({ length: 61 }, (_, i) => ({ from: mondayAfter(i), letter: "A" })) }],
    ["champ inconnu (règles officielles modifiées)", { gradingRules: { rounding: 50 } }],
  ])("refuse : %s", (_, o) => expect(accepts(SettingsSchema, raw.settings(o))).toBe(false));
  it("accepte des corrections A/B datées (lundis distincts, jusqu'à 60)", () => {
    expect(accepts(SettingsSchema, raw.settings({ weekLetterCorrections: [] }))).toBe(true);
    expect(accepts(SettingsSchema, raw.settings({ weekLetterCorrections: [{ from: "2027-01-04", letter: "B" }, { from: "2027-02-22", letter: "A" }] }))).toBe(true);
    expect(accepts(SettingsSchema, raw.settings({ weekLetterCorrections: Array.from({ length: 60 }, (_, i) => ({ from: mondayAfter(i), letter: "A" })) }))).toBe(true);
  });
  it("l'appareil de test est valide", () => expect(accepts(SettingsSchema, raw.settings({ deviceId: DEVICE }))).toBe(true));
});
