/* Tests des devoirs par échéance */
import { describe, expect, it } from "vitest";
import { emptyDataset, type Dataset } from "../../domain/dataset";
import type { LocalDate } from "../../domain/schemas/common";
import { deleted, make, uuid } from "../../../tests/fixtures/domain";
import { homeworkByDueDate } from "./homework";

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
  it("aucun devoir : aucun groupe", () => {
    expect(homeworkByDueDate(emptyDataset(), today)).toEqual([]);
  });
});
