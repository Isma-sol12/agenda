/* =========================================================
   Devoirs par échéance

   Groupes dans l'ordre des dates : en retard, aujourd'hui, demain,
   plus tard. Dans un groupe : priorité haute d'abord, puis ordre de
   création. Les devoirs faits sont exclus, sauf demande explicite.
   ========================================================= */
import type { Dataset } from "../../domain/dataset";
import { addDays } from "../../domain/dates";
import type { LocalDate } from "../../domain/schemas/common";
import type { Homework } from "../../domain/schemas/homework";
import type { Subject } from "../../domain/schemas/subject";
import { compareText, live, liveById } from "./common";

export type DueKind = "overdue" | "today" | "tomorrow" | "later";

export interface HomeworkItem {
  homework: Homework;
  /** Undefined seulement si la matière a été supprimée (incohérence signalée à l'ouverture). */
  subject: Subject | undefined;
}

export interface DueGroup {
  dueDate: LocalDate;
  kind: DueKind;
  items: HomeworkItem[];
}

export interface HomeworkQueryOptions {
  /** Inclure les devoirs faits (par défaut : non). */
  includeDone?: boolean;
}

function kindOf(dueDate: LocalDate, today: LocalDate): DueKind {
  if (dueDate < today) return "overdue";
  if (dueDate === today) return "today";
  return dueDate === addDays(today, 1) ? "tomorrow" : "later";
}

/** Devoirs actifs groupés par date d'échéance. */
export function homeworkByDueDate(data: Dataset, today: LocalDate, options: HomeworkQueryOptions = {}): DueGroup[] {
  const subjects = liveById(data, "subjects");
  const groups = new Map<LocalDate, HomeworkItem[]>();
  for (const homework of live(data, "homework")) {
    if (homework.doneAt !== undefined && options.includeDone !== true) continue;
    groups.set(homework.dueDate, [...(groups.get(homework.dueDate) ?? []), { homework, subject: subjects.get(homework.subjectId) }]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => compareText(a, b))
    .map(([dueDate, items]) => ({
      dueDate,
      kind: kindOf(dueDate, today),
      items: items.sort(
        (a, b) =>
          b.homework.priority - a.homework.priority ||
          compareText(a.homework.createdAt, b.homework.createdAt) ||
          compareText(a.homework.id, b.homework.id),
      ),
    }));
}
