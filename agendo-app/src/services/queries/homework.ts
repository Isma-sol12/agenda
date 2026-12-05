/* =========================================================
   Devoirs par échéance

   Groupes dans l'ordre des dates : en retard, aujourd'hui, demain,
   cette semaine (jusqu'au dimanche de la semaine en cours), plus tard. Dans un groupe : priorité haute d'abord, puis ordre de
   création. Les devoirs faits sont exclus, sauf demande explicite.
   ========================================================= */
import type { Dataset } from "../../domain/dataset";
import { addDays, mondayOf } from "../../domain/dates";
import type { LocalDate } from "../../domain/schemas/common";
import type { Homework } from "../../domain/schemas/homework";
import type { Subject } from "../../domain/schemas/subject";
import { compareText, live, liveById } from "./common";

export type DueKind = "overdue" | "today" | "tomorrow" | "thisWeek" | "later";

/** Ordre d'affichage des groupes. */
export const DUE_KINDS: readonly DueKind[] = ["overdue", "today", "tomorrow", "thisWeek", "later"];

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

/**
 * Groupe d'une date limite. « Cette semaine » : après demain et au plus
 * tard le dimanche de la semaine en cours (vide le samedi et le dimanche :
 * demain est alors déjà le dernier jour de la semaine, ou la suivante).
 */
export function dueKindOf(dueDate: LocalDate, today: LocalDate): DueKind {
  if (dueDate < today) return "overdue";
  if (dueDate === today) return "today";
  if (dueDate === addDays(today, 1)) return "tomorrow";
  return dueDate <= addDays(mondayOf(today), 6) ? "thisWeek" : "later";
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
      kind: dueKindOf(dueDate, today),
      items: items.sort(
        (a, b) =>
          b.homework.priority - a.homework.priority ||
          compareText(a.homework.createdAt, b.homework.createdAt) ||
          compareText(a.homework.id, b.homework.id),
      ),
    }));
}
