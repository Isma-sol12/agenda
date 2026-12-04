/* Devoirs : groupes, tri, filtres, compteurs et pastille (logique pure) */
import { describe, expect, it } from "vitest";
import { deleted, make, uuid } from "../../../tests/fixtures/domain";
import { emptyDataset, type Dataset } from "../../domain/dataset";
import type { Id, LocalDate } from "../../domain/schemas/common";
import type { Homework } from "../../domain/schemas/homework";
import type { Subject } from "../../domain/schemas/subject";
import {
  DEFAULT_FILTER,
  HOMEWORK_STATUSES,
  badgeCount,
  compareDone,
  comparePending,
  courseHomework,
  filterFromParams,
  filterSubjects,
  filterToParams,
  formSubjects,
  homeworkSections,
  linkedHomework,
  statusCounts,
  type HomeworkFilter,
} from "./homework";

/** Jeudi 3 décembre 2026 : demain vendredi 4, « cette semaine » samedi 5 et dimanche 6. */
const today = "2026-12-03" as LocalDate;

function fixture() {
  const maths = make.subject({ catalogKey: "maths" }) as Subject;
  const french = make.subject({ catalogKey: "francais" }) as Subject;
  const history = make.subject({ catalogKey: "histoire", archivedAt: "2026-11-01T08:00:00.000Z" }) as Subject;
  const latin = make.subject({ catalogKey: "latin", archivedAt: "2026-11-01T08:00:00.000Z" }) as Subject; // archivée, sans devoir
  const gone = deleted(make.subject({ catalogKey: "anglais" })) as Subject;
  const h = (o: Record<string, unknown>) => make.homework({ subjectId: maths.id, ...o }) as Homework;
  const hw = {
    overdueLow: h({ dueDate: "2026-11-30", priority: 1 }),
    overdueHigh: h({ dueDate: "2026-12-02", priority: 3, subjectId: french.id }),
    todayNormal: h({ dueDate: "2026-12-03" }),
    tomorrow: h({ dueDate: "2026-12-04", subjectId: history.id }),
    weekNormalSoon: h({ dueDate: "2026-12-05" }),
    weekNormalLate: h({ dueDate: "2026-12-06", subjectId: french.id }),
    weekHighLate: h({ dueDate: "2026-12-06", priority: 3 }),
    weekLow: h({ dueDate: "2026-12-05", priority: 1 }),
    later: h({ dueDate: "2026-12-14" }),
    orphan: h({ dueDate: "2026-12-20", subjectId: gone.id }),
    doneOld: h({ dueDate: "2026-11-27", doneAt: "2026-11-26T18:00:00.000Z" }),
    doneRecent: h({ dueDate: "2026-12-01", doneAt: "2026-12-02T17:00:00.000Z", subjectId: french.id }),
    doneOverdue: h({ dueDate: "2026-11-30", doneAt: "2026-12-01T07:00:00.000Z" }),
    trashedToday: deleted(h({ dueDate: "2026-12-03" })) as Homework,
    trashedDone: deleted(h({ dueDate: "2026-12-03", doneAt: "2026-12-03T07:00:00.000Z" })) as Homework,
  };
  const data: Dataset = { ...emptyDataset(), subjects: [maths, french, history, latin, gone], homework: Object.values(hw) };
  return { data, maths, french, history, latin, gone, hw };
}

const ids = (sections: ReturnType<typeof homeworkSections>) => sections.map((s) => [s.kind, s.items.map((i) => i.homework.id)]);

describe("groupes des devoirs à faire", () => {
  const { data, hw, maths, history } = fixture();
  it("cinq groupes dans l'ordre ; faits et supprimés exclus ; tri priorité puis date limite", () => {
    expect(ids(homeworkSections(data, today, DEFAULT_FILTER))).toEqual([
      ["overdue", [hw.overdueHigh.id, hw.overdueLow.id]],
      ["today", [hw.todayNormal.id]],
      ["tomorrow", [hw.tomorrow.id]],
      ["thisWeek", [hw.weekHighLate.id, hw.weekNormalSoon.id, hw.weekNormalLate.id, hw.weekLow.id]],
      ["later", [hw.later.id, hw.orphan.id]],
    ]);
  });
  it("chaque devoir porte sa matière (archivée comprise) ; matière supprimée : le devoir reste visible, sans matière", () => {
    const sections = homeworkSections(data, today, DEFAULT_FILTER);
    expect(sections.find((s) => s.kind === "today")?.items[0]?.subject?.id).toBe(maths.id);
    expect(sections.find((s) => s.kind === "tomorrow")?.items[0]?.subject?.id).toBe(history.id);
    expect(sections.find((s) => s.kind === "later")?.items[1]?.subject).toBeUndefined();
  });
  it("un groupe vide n'est pas renvoyé ; aucun devoir : aucune section", () => {
    const only = { ...emptyDataset(), subjects: data.subjects, homework: [hw.later] };
    expect(ids(homeworkSections(only, today, DEFAULT_FILTER))).toEqual([["later", [hw.later.id]]]);
    for (const status of HOMEWORK_STATUSES) expect(homeworkSections(emptyDataset(), today, { status })).toEqual([]);
  });
  it("le lendemain, les devoirs changent de groupe (passage de minuit)", () => {
    const friday = homeworkSections(data, "2026-12-04" as LocalDate, DEFAULT_FILTER);
    expect(friday.find((s) => s.kind === "overdue")?.items.map((i) => i.homework.id)).toContain(hw.todayNormal.id);
    expect(friday.find((s) => s.kind === "today")?.items.map((i) => i.homework.id)).toEqual([hw.tomorrow.id]);
    // Lundi suivant : tout ce qui restait de la semaine est en retard
    const monday = homeworkSections(data, "2026-12-07" as LocalDate, DEFAULT_FILTER);
    expect(monday.map((s) => s.kind)).toEqual(["overdue", "later"]);
  });
});

describe("tri", () => {
  const base = { subjectId: uuid(1), createdAt: "2026-09-01T08:00:00.000Z", updatedAt: "2026-09-01T08:00:00.000Z" };
  const h = (o: Record<string, unknown>) => make.homework({ ...base, ...o }) as Homework;
  it("priorité haute, normale, basse ; à priorité égale, date la plus proche ; puis création ; puis identifiant", () => {
    const high = h({ priority: 3, dueDate: "2026-12-20" });
    const normalSoon = h({ priority: 2, dueDate: "2026-12-05" });
    const normalLate = h({ priority: 2, dueDate: "2026-12-10" });
    const low = h({ priority: 1, dueDate: "2026-12-04" });
    const sameFirst = h({ id: uuid(0xb), priority: 2, dueDate: "2026-12-10", createdAt: "2026-08-01T08:00:00.000Z", updatedAt: "2026-08-01T08:00:00.000Z" });
    const sameIdA = h({ id: uuid(0xa1), priority: 2, dueDate: "2026-12-12" });
    const sameIdB = h({ id: uuid(0xa2), priority: 2, dueDate: "2026-12-12" });
    const sorted = [low, sameIdB, normalLate, high, sameIdA, normalSoon, sameFirst].sort(comparePending);
    expect(sorted.map((x) => x.id)).toEqual([high.id, normalSoon.id, sameFirst.id, normalLate.id, sameIdA.id, sameIdB.id, low.id]);
  });
  it("devoirs faits : le plus récemment terminé d'abord ; même instant : ordre des devoirs à faire", () => {
    const at = "2026-12-01T10:00:00.000Z";
    const old = h({ doneAt: "2026-11-01T10:00:00.000Z", priority: 3 });
    const recentLow = h({ doneAt: at, priority: 1 });
    const recentHigh = h({ doneAt: at, priority: 3 });
    expect([old, recentLow, recentHigh].sort(compareDone).map((x) => x.id)).toEqual([recentHigh.id, recentLow.id, old.id]);
    // Sans date (ne devrait pas arriver dans une liste de devoirs faits) : à la fin
    const none = h({ priority: 3 });
    expect(compareDone(old, none)).toBeLessThan(0);
    expect(compareDone(none, old)).toBeGreaterThan(0);
  });
});

describe("filtres", () => {
  const { data, hw, maths, french } = fixture();
  it("« En retard » : seulement le groupe en retard (devoirs faits exclus)", () => {
    expect(ids(homeworkSections(data, today, { status: "overdue" }))).toEqual([["overdue", [hw.overdueHigh.id, hw.overdueLow.id]]]);
  });
  it("« Faits » : un seul groupe, du plus récemment terminé au plus ancien (supprimés exclus)", () => {
    expect(ids(homeworkSections(data, today, { status: "done" }))).toEqual([["done", [hw.doneRecent.id, hw.doneOverdue.id, hw.doneOld.id]]]);
  });
  it("« Tous » : les groupes à faire puis les faits", () => {
    const sections = homeworkSections(data, today, { status: "all" });
    expect(sections.map((s) => s.kind)).toEqual(["overdue", "today", "tomorrow", "thisWeek", "later", "done"]);
    expect(sections.flatMap((s) => s.items).length).toBe(13);
  });
  it("par matière, combinable avec chaque statut", () => {
    const f = (status: HomeworkFilter["status"], subjectId: Id) => ids(homeworkSections(data, today, { status, subjectId }));
    expect(f("todo", french.id)).toEqual([
      ["overdue", [hw.overdueHigh.id]],
      ["thisWeek", [hw.weekNormalLate.id]],
    ]);
    expect(f("overdue", maths.id)).toEqual([["overdue", [hw.overdueLow.id]]]);
    expect(f("done", french.id)).toEqual([["done", [hw.doneRecent.id]]]);
    expect(f("all", uuid(0xdead))).toEqual([]);
  });
  it("compteurs de chaque statut (toutes matières, ou une matière)", () => {
    expect(statusCounts(data, today)).toEqual({ todo: 10, overdue: 2, done: 3, all: 13 });
    expect(statusCounts(data, today, french.id)).toEqual({ todo: 2, overdue: 1, done: 1, all: 3 });
  });
});

describe("pastille de l'onglet Devoirs", () => {
  const { data, hw } = fixture();
  it("devoirs non terminés en retard ou à rendre aujourd'hui ; faits, supprimés et futurs non comptés", () => {
    // overdueLow, overdueHigh, todayNormal
    expect(badgeCount(data, today)).toBe(3);
    expect(badgeCount(emptyDataset(), today)).toBe(0);
  });
  it("un devoir n'est jamais compté deux fois (même présent deux fois dans les données)", () => {
    const twice = { ...data, homework: [...data.homework, hw.todayNormal, hw.overdueLow] };
    expect(badgeCount(twice, today)).toBe(3);
  });
  it("suit la date du jour : le lendemain, le devoir de demain s'ajoute", () => {
    expect(badgeCount(data, "2026-12-04" as LocalDate)).toBe(4);
    expect(badgeCount(data, "2026-11-29" as LocalDate)).toBe(0);
  });
});

describe("matières proposées", () => {
  const { data, maths, french, history, latin } = fixture();
  it("filtre : matières visibles par ordre alphabétique, puis archivées qui ont encore des devoirs", () => {
    expect(filterSubjects(data).map((s) => s.id)).toEqual([french.id, maths.id, history.id]);
    const archivedTwo = { ...data, homework: [...data.homework, make.homework({ subjectId: latin.id }) as Homework] };
    expect(filterSubjects(archivedTwo).map((s) => s.id)).toEqual([french.id, maths.id, history.id, latin.id]);
  });
  it("formulaire : matières visibles ; la matière archivée d'un devoir existant reste proposée", () => {
    expect(formSubjects(data).map((s) => s.id)).toEqual([french.id, maths.id]);
    expect(formSubjects(data, history.id).map((s) => s.id)).toEqual([french.id, maths.id, history.id]);
    expect(formSubjects(data, maths.id).map((s) => s.id)).toEqual([french.id, maths.id]);
  });
  it("archivées de même nom : départagées par identifiant", () => {
    const a = make.subject({ id: uuid(0xc2), customName: "Option", archivedAt: "2026-11-01T08:00:00.000Z" }) as Subject;
    const b = make.subject({ id: uuid(0xc1), customName: "option", archivedAt: "2026-11-01T08:00:00.000Z" }) as Subject;
    const d: Dataset = { ...emptyDataset(), subjects: [a, b], homework: [make.homework({ subjectId: a.id }), make.homework({ subjectId: b.id })] as Homework[] };
    expect(filterSubjects(d).map((s) => s.id)).toEqual([b.id, a.id]);
  });
});

describe("filtres dans l'adresse", () => {
  const id = uuid(0x42);
  it("lecture : statut connu et identifiant valide gardés ; le reste ignoré", () => {
    expect(filterFromParams(new URLSearchParams(""))).toEqual({ status: "todo" });
    expect(filterFromParams(new URLSearchParams(`status=done&subject=${id}`))).toEqual({ status: "done", subjectId: id });
    expect(filterFromParams(new URLSearchParams("status=hack&subject=pas-un-id"))).toEqual({ status: "todo" });
    for (const status of HOMEWORK_STATUSES) expect(filterFromParams(new URLSearchParams({ status })).status).toBe(status);
  });
  it("écriture : le filtre par défaut n'ajoute rien ; aller-retour identique", () => {
    expect(filterToParams(DEFAULT_FILTER).toString()).toBe("");
    const filter: HomeworkFilter = { status: "overdue", subjectId: id };
    expect(filterFromParams(filterToParams(filter))).toEqual(filter);
    expect(filterToParams({ status: "todo", subjectId: id }).toString()).toBe(`subject=${id}`);
  });
});

describe("devoirs d'un cours (fiche du cours, D9)", () => {
  const course = { id: uuid(500), subjectId: uuid(501) as Id };
  const other = uuid(502);
  const session = "2026-12-07" as LocalDate;
  function data() {
    const maths = make.subject({ id: course.subjectId }) as Subject;
    const h = (o: Record<string, unknown>) => make.homework({ subjectId: maths.id, dueDate: "2026-12-10", ...o }) as Homework;
    const hw = {
      linked: h({ courseId: course.id, priority: 1 }),
      // Lié ET à rendre le jour de la séance : une seule fois
      linkedThatDay: h({ courseId: course.id, dueDate: session }),
      thatDay: h({ dueDate: session, priority: 3 }),
      thatDayOtherCourse: h({ dueDate: session, courseId: other }),
      otherDay: h({ dueDate: "2026-12-08" }),
      otherSubject: make.homework({ subjectId: uuid(503), dueDate: session }) as Homework,
      linkedDone: h({ courseId: course.id, doneAt: "2026-12-06T08:00:00.000Z" }),
      thatDayDone: h({ dueDate: session, doneAt: "2026-12-06T08:00:00.000Z" }),
      linkedTrashed: deleted(h({ courseId: course.id })) as Homework,
    };
    return { data: { ...emptyDataset(), subjects: [maths], homework: Object.values(hw) } as Dataset, hw, maths };
  }

  it("liés au cours + à rendre le jour de la séance (sans autre cours) ; à faire seulement ; triés (priorité, puis date)", () => {
    const { data: d, hw, maths } = data();
    const items = courseHomework(d, course, session);
    expect(items.map((i) => i.homework.id)).toEqual([hw.thatDay.id, hw.linkedThatDay.id, hw.linked.id]);
    expect(items.every((i) => i.subject === maths)).toBe(true);
  });

  it("un devoir lié ET à rendre ce jour-là n'apparaît qu'une fois, même dans l'ordre inverse des listes", () => {
    const { data: d, hw } = data();
    const reversed = { ...d, homework: [...d.homework].reverse() };
    for (const set of [d, reversed]) {
      const list = courseHomework(set, course, session).map((i) => i.homework.id);
      expect(list.filter((id) => id === hw.linkedThatDay.id)).toHaveLength(1);
      expect(new Set(list).size).toBe(list.length);
    }
  });

  it("autre séance : seuls les devoirs liés restent ; aucun devoir : liste vide", () => {
    const { data: d, hw } = data();
    expect(courseHomework(d, course, "2026-12-14" as LocalDate).map((i) => i.homework.id)).toEqual([hw.linkedThatDay.id, hw.linked.id]);
    expect(courseHomework(emptyDataset(), course, session)).toEqual([]);
  });

  it("devoirs liés (faits compris, supprimés exclus) : ceux qui perdraient leur lien si la matière du cours change", () => {
    const { data: d, hw } = data();
    expect(linkedHomework(d, course.id).map((h) => h.id).sort()).toEqual([hw.linked.id, hw.linkedThatDay.id, hw.linkedDone.id].sort());
    expect(linkedHomework(d, uuid(999))).toEqual([]);
  });
});
