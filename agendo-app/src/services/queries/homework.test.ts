/* Tests des devoirs par échéance */
import { describe, expect, it } from "vitest";
import { emptyDataset, type Dataset } from "../../domain/dataset";
import type { LocalDate } from "../../domain/schemas/common";
import { deleted, make, uuid } from "../../../tests/fixtures/domain";
import { DUE_KINDS, dueKindOf, homeworkByDueDate } from "./homework";

const today = "2026-10-05" as LocalDate;

function homeworkData() {
  const maths = make.subject();
  const gone = deleted(make.subject({ catalogKey: "histoire" }));
  const h = (o: Record<string, unknown>) => make.homework({ subjectId: maths.id, ...o });
  const overdue = h({ dueDate: "2026-10-01" });
  const todayLow = h({ dueDate: "2026-10-05", priority: 1 });
  const todayHigh = h({ dueDate: "2026-10-05", priority: 3, createdAt: "2026-08-20T09:00:00.000Z", updatedAt: "2026-08-20T09:00:00.000Z" });
  const tomorrow = h({ dueDate: "2026-10-06" });
  const later = h({ dueDate: "2026-10-20", subjectId: gone.id });
  const done = h({ dueDate: "2026-10-06", doneAt: "2026-10-04T18:00:00.000Z" });
  const removed = deleted(h({ dueDate: "2026-10-05" }));
  const data: Dataset = { ...emptyDataset(), subjects: [maths, gone], homework: [later, done, todayLow, tomorrow, removed, todayHigh, overdue] };
  return { data, maths, overdue, todayLow, todayHigh, tomorrow, later, done };
}

describe("homeworkByDueDate", () => {
  const s = homeworkData();
  it("groupes dans l'ordre des dates : en retard, aujourd'hui, demain, plus tard ; faits et supprimés exclus", () => {
    const groups = homeworkByDueDate(s.data, today);
    expect(groups.map((g) => [g.dueDate, g.kind, g.items.map((i) => i.homework.id)])).toEqual([
      ["2026-10-01", "overdue", [s.overdue.id]],
      ["2026-10-05", "today", [s.todayHigh.id, s.todayLow.id]],
      ["2026-10-06", "tomorrow", [s.tomorrow.id]],
      ["2026-10-20", "later", [s.later.id]],
    ]);
    expect(groups[0]?.items[0]?.subject?.id).toBe(s.maths.id);
    // Matière supprimée (incohérence signalée à l'ouverture) : le devoir reste visible
    expect(groups[3]?.items[0]?.subject).toBeUndefined();
  });
  it("devoirs faits inclus sur demande", () => {
    const groups = homeworkByDueDate(s.data, today, { includeDone: true });
    expect(groups.find((g) => g.kind === "tomorrow")?.items.map((i) => i.homework.id)).toEqual([s.tomorrow.id, s.done.id].sort((a, b) => (a < b ? -1 : 1)));
  });
  it("même priorité : ordre de création, puis identifiant", () => {
    const a = make.homework({ id: uuid(0xa2), subjectId: s.maths.id, dueDate: "2026-10-07" });
    const b = make.homework({ id: uuid(0xa1), subjectId: s.maths.id, dueDate: "2026-10-07" });
    const first = make.homework({ subjectId: s.maths.id, dueDate: "2026-10-07", createdAt: "2026-08-19T08:00:00.000Z" });
    const groups = homeworkByDueDate({ ...emptyDataset(), subjects: [s.maths], homework: [a, b, first] }, today);
    expect(groups[0]?.items.map((i) => i.homework.id)).toEqual([first.id, b.id, a.id]);
  });
  it("devoir d'après-demain dans la semaine : groupe « cette semaine »", () => {
    const h = make.homework({ subjectId: s.maths.id, dueDate: "2026-10-09" });
    expect(homeworkByDueDate({ ...emptyDataset(), subjects: [s.maths], homework: [h] }, today)).toMatchObject([{ dueDate: "2026-10-09", kind: "thisWeek" }]);
  });
  it("aucun devoir : aucun groupe", () => {
    expect(homeworkByDueDate(emptyDataset(), today)).toEqual([]);
  });
});

describe("dueKindOf : passages de semaine (semaine du lundi 30 novembre au dimanche 6 décembre 2026)", () => {
  const d = (x: string) => x as LocalDate;
  const kinds = (todayDate: string, dates: string[]) => dates.map((x) => dueKindOf(d(x), d(todayDate)));
  it("ordre d'affichage des groupes", () => {
    expect(DUE_KINDS).toEqual(["overdue", "today", "tomorrow", "thisWeek", "later"]);
  });
  it("lundi : mercredi à dimanche dans « cette semaine », lundi suivant plus tard", () => {
    expect(kinds("2026-11-30", ["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-06", "2026-12-07"])).toEqual(["overdue", "today", "tomorrow", "thisWeek", "thisWeek", "later"]);
  });
  it("jeudi : samedi et dimanche dans « cette semaine »", () => {
    expect(kinds("2026-12-03", ["2026-12-02", "2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07"])).toEqual(["overdue", "tomorrow", "thisWeek", "thisWeek", "later"]);
  });
  it("vendredi : dimanche dans « cette semaine »", () => {
    expect(kinds("2026-12-04", ["2026-12-05", "2026-12-06", "2026-12-07"])).toEqual(["tomorrow", "thisWeek", "later"]);
  });
  it("samedi et dimanche : « cette semaine » est vide (demain est le dimanche, ou déjà la semaine suivante)", () => {
    expect(kinds("2026-12-05", ["2026-12-06", "2026-12-07", "2026-12-08"])).toEqual(["tomorrow", "later", "later"]);
    expect(kinds("2026-12-06", ["2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08", "2026-12-13"])).toEqual(["overdue", "today", "tomorrow", "later", "later"]);
  });
  it("changement de mois et d'année", () => {
    expect(kinds("2026-12-29", ["2026-12-31", "2027-01-01", "2027-01-03", "2027-01-04"])).toEqual(["thisWeek", "thisWeek", "thisWeek", "later"]);
  });
});
