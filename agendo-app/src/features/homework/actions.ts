/* =========================================================
   Écritures des devoirs (étape 3.4)

   Tout passe par les dépôts (Zod + intégrité + transaction) : une
   écriture refusée ne modifie rien. Les modifications vérifient la
   révision lue par l'interface (`expectedRev`) : un devoir changé entre-
   temps, par exemple dans un autre onglet, n'est jamais écrasé.
   - « Fait » est une date (doneAt) prise à l'horloge de la base ;
     « Annuler » remet EXACTEMENT l'état d'avant (y compris la date d'un
     devoir déjà fait qu'on remet « à faire »).
   - Supprimer : corbeille (suppression douce), annulable.
   ========================================================= */
import type { ReadyDatabase } from "../../db/open";
import type { Id, Timestamp } from "../../domain/schemas/common";
import type { Homework } from "../../domain/schemas/homework";
import { timestampOf } from "../../domain/dates";
import type { HomeworkInput } from "./homework-form";

type HomeworkDb = Pick<ReadyDatabase, "repositories" | "ctx">;

/**
 * Nouveau devoir. `courseId` : cours où il a été donné (depuis la fiche
 * d'un cours) ; il doit être un cours de la même matière, sinon le dépôt
 * refuse l'écriture.
 */
export function addHomework(db: HomeworkDb, input: HomeworkInput, courseId?: Id): Promise<Homework> {
  return db.repositories.homework.create(courseId === undefined ? { ...input } : { ...input, courseId });
}

/**
 * Modifie un devoir (l'état « fait » est gardé). Si la matière change, le
 * lien vers le cours (d'une autre matière) est retiré : sans cela,
 * l'écriture serait refusée.
 */
export function updateHomework(db: HomeworkDb, homework: Homework, input: HomeworkInput): Promise<Homework> {
  const unlink = homework.courseId !== undefined && input.subjectId !== homework.subjectId;
  return db.repositories.homework.update(homework.id, unlink ? { ...input, courseId: undefined } : { ...input }, { expectedRev: homework.rev });
}

/** Résultat d'un changement d'état, avec de quoi l'annuler. */
export interface DoneChange {
  saved: Homework;
  /** État d'avant : date à laquelle il avait été fait, ou absent (à faire). */
  previousDoneAt: Timestamp | undefined;
}

/** Marque un devoir comme fait (`done`) ou le remet à faire. Sans effet s'il est déjà dans cet état. */
export async function setHomeworkDone(db: HomeworkDb, homework: Homework, done: boolean): Promise<DoneChange> {
  const previousDoneAt = homework.doneAt;
  if (done === (previousDoneAt !== undefined)) return { saved: homework, previousDoneAt };
  const doneAt = done ? timestampOf(db.ctx.now()) : undefined;
  const saved = await db.repositories.homework.update(homework.id, { doneAt }, { expectedRev: homework.rev });
  return { saved, previousDoneAt };
}

/** « Annuler » : remet exactement l'état d'avant (à faire, ou fait à la même date qu'avant). */
export async function undoDone(db: HomeworkDb, change: DoneChange): Promise<void> {
  if (change.saved.doneAt === change.previousDoneAt) return;
  await db.repositories.homework.update(change.saved.id, { doneAt: change.previousDoneAt }, { expectedRev: change.saved.rev });
}

/** Met un devoir à la corbeille (annulable). */
export async function deleteHomework(db: HomeworkDb, id: Id): Promise<void> {
  await db.repositories.homework.remove(id);
}

/** « Annuler » une suppression : le devoir revient tel qu'il était. */
export async function restoreHomework(db: HomeworkDb, id: Id): Promise<void> {
  await db.repositories.homework.restore(id);
}
