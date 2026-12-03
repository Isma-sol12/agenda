/* =========================================================
   Formulaire d'un devoir (sans React) — étape 3.4

   Matière, description (« à faire »), date limite et priorité. Contrôles
   de confort seulement : la validation qui fait foi reste celle des
   dépôts (Zod + intégrité), avant chaque écriture.
   - Description : retours à la ligne gardés ; tabulations et caractères
     invisibles interdits par le schéma remplacés ou retirés ; 1 à 500
     caractères.
   - Date limite : une date passée est ACCEPTÉE (devoir noté en retard),
     avec un avertissement si elle vient d'être choisie.
   - Matière archivée : jamais proposée pour un nouveau devoir ; un devoir
     existant garde la sienne.
   ========================================================= */
import type { Dataset } from "../../domain/dataset";
import { addDays, tryLocalDate } from "../../domain/dates";
import type { Id, LocalDate, LocalTime } from "../../domain/schemas/common";
import type { Homework } from "../../domain/schemas/homework";
import type { Subject } from "../../domain/schemas/subject";
import { RepositoryError } from "../../db/errors";
import { t } from "../../i18n";
import { nextCourse } from "../../services/queries/schedule";

/** Longueur maximale de la description (schéma Homework.text). */
export const MAX_HOMEWORK_TEXT = 500;

export type Priority = Homework["priority"];
export const PRIORITIES: readonly Priority[] = [3, 2, 1];
export const DEFAULT_PRIORITY: Priority = 2;

export interface HomeworkFormValues {
  subjectId: string;
  text: string;
  /** AAAA-MM-JJ (valeur d'un champ date), vide tant que rien n'est choisi. */
  dueDate: string;
  priority: Priority;
}

/** Ce que l'interface envoie aux actions. */
export interface HomeworkInput {
  subjectId: Id;
  text: string;
  dueDate: LocalDate;
  priority: Priority;
}

export type HomeworkField = "subjectId" | "text" | "dueDate";
export type HomeworkErrors = Partial<Record<HomeworkField, string>>;
export type HomeworkCheck = { ok: true; input: HomeworkInput; pastDue: boolean } | { ok: false; errors: HomeworkErrors };

/** Valeurs de départ : un devoir existant, ou un nouveau devoir (matière et date déjà choisies si connues). */
export function initialHomeworkValues(options: { homework?: Homework; subjectId?: Id; dueDate?: LocalDate } = {}): HomeworkFormValues {
  const { homework } = options;
  if (homework !== undefined) return { subjectId: homework.subjectId, text: homework.text, dueDate: homework.dueDate, priority: homework.priority };
  return { subjectId: options.subjectId ?? "", text: "", dueDate: options.dueDate ?? "", priority: DEFAULT_PRIORITY };
}

// Caractères refusés par le schéma (contrôle, direction du texte), sauf les retours à la ligne
// eslint-disable-next-line no-control-regex -- liste volontaire de caractères de contrôle
const INVISIBLE = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F‪-‮⁦-⁩]/gu;

/** Description nettoyée : retours à la ligne unifiés, tabulations en espaces, invisibles retirés, espaces au bord retirés. */
export function cleanHomeworkText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, " ")
    .replace(INVISIBLE, "")
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export interface HomeworkCheckContext {
  subjects: readonly Subject[];
  today: LocalDate;
  /** Devoir modifié (absent : nouveau devoir). */
  original?: Homework;
}

/** Contrôle les valeurs ; `pastDue` : la date limite choisie est déjà passée (avertissement, pas une erreur). */
export function checkHomework(values: HomeworkFormValues, context: HomeworkCheckContext): HomeworkCheck {
  const errors: HomeworkErrors = {};
  const subject = context.subjects.find((s) => s.id === values.subjectId && s.deletedAt === undefined);
  if (subject === undefined) errors.subjectId = t("homework.error.subject");
  else if (subject.archivedAt !== undefined && subject.id !== context.original?.subjectId) errors.subjectId = t("homework.error.archived");
  const text = cleanHomeworkText(values.text);
  if (text === "") errors.text = t("homework.error.text");
  else if (text.length > MAX_HOMEWORK_TEXT) errors.text = t("homework.error.textTooLong", { max: MAX_HOMEWORK_TEXT });
  const dueDate = tryLocalDate(values.dueDate);
  if (dueDate === undefined) errors.dueDate = t("homework.error.dueDate");
  if (subject === undefined || dueDate === undefined || Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    input: { subjectId: subject.id, text, dueDate, priority: values.priority },
    pastDue: dueDate < context.today && dueDate !== context.original?.dueDate,
  };
}

/* ---------- Choix rapides de la date limite ---------- */

export type DueSuggestion = { kind: "nextCourse"; date: LocalDate; start: LocalTime } | { kind: "tomorrow"; date: LocalDate };

/**
 * « Prochain cours » (seulement si l'horaire en connaît un pour cette
 * matière : cours annulés, partis un autre jour et vacances ignorés) et
 * « Demain ». Jamais de date inventée.
 */
export function dueSuggestions(data: Dataset, subjectId: string, now: { date: LocalDate; time: LocalTime }): DueSuggestion[] {
  const suggestions: DueSuggestion[] = [];
  const next = subjectId === "" ? undefined : nextCourse(data, subjectId as Id, now);
  if (next !== undefined) suggestions.push({ kind: "nextCourse", date: next.date, start: next.scheduled.start });
  suggestions.push({ kind: "tomorrow", date: addDays(now.date, 1) });
  return suggestions;
}

/** Message clair pour une écriture refusée ; dans tous les cas, rien n'a été enregistré. */
export function homeworkErrorMessage(error: unknown): string {
  if (error instanceof RepositoryError) {
    if (error.code === "storageFull") return t("homework.error.storageFull");
    if (error.code === "conflict") return t("homework.error.conflict");
    if (error.code === "notFound" || error.code === "deleted") return t("homework.error.gone");
    if (error.code === "validation" || error.code === "integrity") return t("homework.error.invalid");
  }
  return t("homework.error.storage");
}
