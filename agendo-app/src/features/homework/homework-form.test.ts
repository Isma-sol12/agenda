/* Formulaire d'un devoir : valeurs de départ, nettoyage, contrôles, choix rapides de date, messages d'erreur */
import { describe, expect, it } from "vitest";
import { deleted, make } from "../../../tests/fixtures/domain";
import { emptyDataset, type Dataset } from "../../domain/dataset";
import { HomeworkSchema, type Homework } from "../../domain/schemas/homework";
import type { LocalDate, LocalTime } from "../../domain/schemas/common";
import type { Subject } from "../../domain/schemas/subject";
import { RepositoryError } from "../../db/errors";
import {
  DEFAULT_PRIORITY,
  MAX_HOMEWORK_TEXT,
  PRIORITIES,
  checkHomework,
  cleanHomeworkText,
  dueSuggestions,
  homeworkErrorMessage,
  initialHomeworkValues,
  type HomeworkFormValues,
} from "./homework-form";

const today = "2026-12-03" as LocalDate;
const maths = make.subject({ catalogKey: "maths" }) as Subject;
const archived = make.subject({ catalogKey: "histoire", archivedAt: "2026-11-01T08:00:00.000Z" }) as Subject;
const trashed = deleted(make.subject({ catalogKey: "anglais" })) as Subject;
const subjects = [maths, archived, trashed];
const values = (o: Partial<HomeworkFormValues> = {}): HomeworkFormValues => ({ subjectId: maths.id, text: "Série 3, ex. 1 à 8", dueDate: "2026-12-07", priority: 2, ...o });

describe("valeurs de départ", () => {
  it("nouveau devoir : vide, priorité normale ; matière et date déjà choisies si connues", () => {
    expect(initialHomeworkValues()).toEqual({ subjectId: "", text: "", dueDate: "", priority: 2 });
    expect(initialHomeworkValues({ subjectId: maths.id, dueDate: "2026-12-07" as LocalDate })).toEqual({ subjectId: maths.id, text: "", dueDate: "2026-12-07", priority: 2 });
    expect(DEFAULT_PRIORITY).toBe(2);
    expect(PRIORITIES).toEqual([3, 2, 1]);
  });
  it("devoir existant : ses valeurs", () => {
    const h = make.homework({ subjectId: maths.id, text: "Lire", dueDate: "2026-12-08", priority: 3 }) as Homework;
    expect(initialHomeworkValues({ homework: h, subjectId: archived.id })).toEqual({ subjectId: maths.id, text: "Lire", dueDate: "2026-12-08", priority: 3 });
  });
});

describe("nettoyage de la description", () => {
  it("retours à la ligne gardés et unifiés ; tabulations en espaces ; invisibles retirés ; bords rognés", () => {
    expect(cleanHomeworkText("  Série 3\r\nex. 1 à 8\t(p. 52)  \rfin  ")).toBe("Série 3\nex. 1 à 8 (p. 52)\nfin");
    expect(cleanHomeworkText("a\u0000b‮c⁦d\u007Fe")).toBe("abcde");
    expect(cleanHomeworkText("a\n\n\n\n\nb")).toBe("a\n\nb");
    expect(cleanHomeworkText(" \n\t \n ")).toBe("");
  });
  it("le texte nettoyé est toujours accepté par le schéma des devoirs", () => {
    const text = cleanHomeworkText("\u0007 Lire\t le‎ chapitre 3 \r\n\r\n\r\n puis résumer ‪ ");
    expect(HomeworkSchema.safeParse(make.homework({ text })).success).toBe(true);
  });
});

describe("contrôles", () => {
  it("valeurs correctes : entrée prête pour les actions (description nettoyée)", () => {
    expect(checkHomework(values({ text: "  Série 3 \t ex. 1 " , priority: 3 }), { subjects, today })).toEqual({
      ok: true,
      input: { subjectId: maths.id, text: "Série 3   ex. 1", dueDate: "2026-12-07", priority: 3 },
      pastDue: false,
    });
  });
  it("matière absente, inconnue ou supprimée ; description vide ; date invalide : toutes les erreurs à la fois", () => {
    expect(checkHomework(values({ subjectId: "", text: "  ", dueDate: "" }), { subjects, today })).toEqual({
      ok: false,
      errors: { subjectId: "Choisis une matière.", text: "Écris ce qu'il y a à faire.", dueDate: "Choisis une date limite valide." },
    });
    expect(checkHomework(values({ subjectId: trashed.id }), { subjects, today })).toMatchObject({ ok: false, errors: { subjectId: "Choisis une matière." } });
    expect(checkHomework(values({ dueDate: "2026-02-30" }), { subjects, today })).toMatchObject({ ok: false, errors: { dueDate: "Choisis une date limite valide." } });
    // Une seule erreur suffit à refuser
    expect(checkHomework(values({ text: "" }), { subjects, today })).toEqual({ ok: false, errors: { text: "Écris ce qu'il y a à faire." } });
  });
  it(`description : ${String(MAX_HOMEWORK_TEXT)} caractères au plus (après nettoyage)`, () => {
    expect(checkHomework(values({ text: "a".repeat(MAX_HOMEWORK_TEXT) }), { subjects, today }).ok).toBe(true);
    expect(checkHomework(values({ text: ` ${"a".repeat(MAX_HOMEWORK_TEXT)}  ` }), { subjects, today }).ok).toBe(true);
    expect(checkHomework(values({ text: "a".repeat(MAX_HOMEWORK_TEXT + 1) }), { subjects, today })).toEqual({ ok: false, errors: { text: "La description est trop longue (500 caractères au plus)." } });
  });
  it("matière archivée : refusée pour un nouveau devoir ou un changement de matière, gardée pour un devoir qui l'a déjà", () => {
    const archivedError = { ok: false, errors: { subjectId: "Cette matière est archivée : choisis une autre matière." } };
    expect(checkHomework(values({ subjectId: archived.id }), { subjects, today })).toEqual(archivedError);
    const ofMaths = make.homework({ subjectId: maths.id }) as Homework;
    expect(checkHomework(values({ subjectId: archived.id }), { subjects, today, original: ofMaths })).toEqual(archivedError);
    const ofHistory = make.homework({ subjectId: archived.id }) as Homework;
    expect(checkHomework(values({ subjectId: archived.id }), { subjects, today, original: ofHistory })).toMatchObject({ ok: true, input: { subjectId: archived.id } });
  });
  it("date passée : acceptée, avec avertissement si elle vient d'être choisie", () => {
    expect(checkHomework(values({ dueDate: "2026-12-02" }), { subjects, today })).toMatchObject({ ok: true, pastDue: true });
    expect(checkHomework(values({ dueDate: today }), { subjects, today })).toMatchObject({ ok: true, pastDue: false });
    // Devoir déjà en retard qu'on modifie sans changer la date : pas d'avertissement
    const late = make.homework({ subjectId: maths.id, dueDate: "2026-11-30" }) as Homework;
    expect(checkHomework(values({ dueDate: "2026-11-30" }), { subjects, today, original: late })).toMatchObject({ ok: true, pastDue: false });
    expect(checkHomework(values({ dueDate: "2026-11-29" }), { subjects, today, original: late })).toMatchObject({ ok: true, pastDue: true });
  });
});

describe("choix rapides de la date limite", () => {
  const year = make.year({ start: "2026-08-24", end: "2027-06-25" });
  const course = make.course({ yearId: year.id, subjectId: maths.id, weekday: 1, start: "08:00", end: "08:45", week: "AB" });
  const data = (extra: Partial<Dataset> = {}): Dataset => ({ ...emptyDataset(), years: [year], subjects: [maths], courses: [course], ...extra }) as Dataset;
  const now = (date: string, time = "10:00") => ({ date: date as LocalDate, time: time as LocalTime });

  it("prochain cours de la matière, puis demain", () => {
    expect(dueSuggestions(data(), maths.id, now("2026-12-03"))).toEqual([
      { kind: "nextCourse", date: "2026-12-07", start: "08:00" },
      { kind: "tomorrow", date: "2026-12-04" },
    ]);
  });
  it("le jour même : le cours compte s'il n'a pas encore commencé", () => {
    expect(dueSuggestions(data(), maths.id, now("2026-12-07", "07:30"))[0]).toEqual({ kind: "nextCourse", date: "2026-12-07", start: "08:00" });
    expect(dueSuggestions(data(), maths.id, now("2026-12-07", "08:10"))[0]).toEqual({ kind: "nextCourse", date: "2026-12-14", start: "08:00" });
  });
  it("cours annulé ou vacances : la séance suivante ; jamais de date inventée", () => {
    const cancelled = make.courseException({ courseId: course.id, date: "2026-12-07", kind: "cancelled" });
    expect(dueSuggestions(data({ courseExceptions: [cancelled] } as Partial<Dataset>), maths.id, now("2026-12-03"))[0]).toMatchObject({ date: "2026-12-14" });
    const holiday = make.holiday({ start: "2026-12-21", end: "2027-01-01" });
    expect(dueSuggestions(data({ holidays: [holiday] } as Partial<Dataset>), maths.id, now("2026-12-15"))[0]).toMatchObject({ date: "2027-01-04" });
  });
  it("sans matière, matière sans cours ou sans horaire : seulement « demain »", () => {
    const tomorrow = [{ kind: "tomorrow", date: "2026-12-04" }];
    expect(dueSuggestions(data(), "", now("2026-12-03"))).toEqual(tomorrow);
    expect(dueSuggestions(data(), archived.id, now("2026-12-03"))).toEqual(tomorrow);
    expect(dueSuggestions(emptyDataset(), maths.id, now("2026-12-03"))).toEqual(tomorrow);
  });
});

describe("messages d'erreur d'écriture (rien n'a été enregistré)", () => {
  it.each([
    ["storageFull", "L'espace de stockage est plein"],
    ["conflict", "modifié entre-temps"],
    ["notFound", "n'existe plus"],
    ["deleted", "n'existe plus"],
    ["validation", "ne sont pas valides"],
    ["integrity", "ne sont pas valides"],
    ["storageError", "Erreur de la base locale"],
    ["notDeleted", "Erreur de la base locale"],
  ] as const)("%s", (code, text) => {
    expect(homeworkErrorMessage(new RepositoryError(code, "x"))).toContain(text);
  });
  it("autre erreur", () => {
    expect(homeworkErrorMessage(new Error("x"))).toContain("Erreur de la base locale");
  });
});
