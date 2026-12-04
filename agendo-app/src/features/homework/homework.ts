/* =========================================================
   Devoirs : liste, filtres et pastille (étape 3.4, sans React)

   - Groupes des devoirs à faire : En retard, Aujourd'hui, Demain, Cette
     semaine (jusqu'au dimanche), Plus tard. Un groupe vide n'est pas
     renvoyé.
   - Tri dans un groupe : priorité haute, puis normale, puis basse ; à
     priorité égale, la date limite la plus proche d'abord ; puis l'ordre
     de création (et l'identifiant, pour un ordre toujours stable).
   - Devoirs faits : du plus récemment terminé au plus ancien ; jamais
     effacés automatiquement.
   - Filtres : statut (à faire, en retard, faits, tous) et matière.
   - Pastille de l'onglet : devoirs NON terminés en retard ou à rendre
     aujourd'hui, chacun compté une seule fois.
   Fonctions pures : la date du jour est toujours passée en paramètre.
   ========================================================= */
import type { Dataset } from "../../domain/dataset";
import { IdSchema, type Id, type LocalDate } from "../../domain/schemas/common";
import type { Course } from "../../domain/schemas/course";
import type { Homework } from "../../domain/schemas/homework";
import type { Subject } from "../../domain/schemas/subject";
import { DUE_KINDS, dueKindOf, type DueKind, type HomeworkItem } from "../../services/queries/homework";
import { live, liveById } from "../../services/queries/common";
import { compareText } from "../../utils/compare";
import { subjectName, visibleSubjects } from "../subjects/subjects";

export type HomeworkStatus = "todo" | "overdue" | "done" | "all";
export const HOMEWORK_STATUSES: readonly HomeworkStatus[] = ["todo", "overdue", "done", "all"];

export interface HomeworkFilter {
  status: HomeworkStatus;
  /** Absent : toutes les matières. */
  subjectId?: Id;
}

export const DEFAULT_FILTER: HomeworkFilter = { status: "todo" };

export type SectionKind = DueKind | "done";

export interface HomeworkSection {
  kind: SectionKind;
  items: HomeworkItem[];
}

/** Ordre des devoirs à faire : priorité (haute d'abord), date limite la plus proche, création, identifiant. */
export function comparePending(a: Homework, b: Homework): number {
  return b.priority - a.priority || compareText(a.dueDate, b.dueDate) || compareText(a.createdAt, b.createdAt) || compareText(a.id, b.id);
}

/** Ordre des devoirs faits : le plus récemment terminé d'abord, puis l'ordre des devoirs à faire. */
export function compareDone(a: Homework, b: Homework): number {
  return compareText(b.doneAt ?? "", a.doneAt ?? "") || comparePending(a, b);
}

const isDone = (h: Homework) => h.doneAt !== undefined;
const byName = new Intl.Collator("fr", { sensitivity: "base", numeric: true });

/** Devoirs actifs (non supprimés) avec leur matière, filtrés par matière si demandé. */
function itemsOf(data: Dataset, subjectId: Id | undefined): HomeworkItem[] {
  const subjects = liveById(data, "subjects");
  return live(data, "homework")
    .filter((h) => subjectId === undefined || h.subjectId === subjectId)
    .map((homework) => ({ homework, subject: subjects.get(homework.subjectId) }));
}

/* ---------- Devoirs et horaire (étape 3.4.4) ---------- */

/**
 * « Devoirs pour ce cours » (fiche d'un cours, décision D9) : devoirs À FAIRE
 * liés à ce cours, plus ceux de la même matière à rendre le jour de la
 * séance `sessionDate` qui ne sont liés à aucun cours. Un même devoir n'apparaît
 * qu'UNE fois (un seul filtre sur la liste, sans fusion de deux listes).
 * Ordre des devoirs à faire (priorité, puis date limite).
 */
export function courseHomework(data: Dataset, course: Pick<Course, "id" | "subjectId">, sessionDate: LocalDate): HomeworkItem[] {
  return itemsOf(data, undefined)
    .filter(({ homework: h }) => !isDone(h) && (h.courseId === course.id || (h.courseId === undefined && h.subjectId === course.subjectId && h.dueDate === sessionDate)))
    .sort((a, b) => comparePending(a.homework, b.homework));
}

/** Devoirs actifs liés à un cours (faits compris) : ceux dont le lien serait retiré si sa matière change (D13). */
export function linkedHomework(data: Dataset, courseId: Id): Homework[] {
  return live(data, "homework").filter((h) => h.courseId === courseId);
}

/** Sections affichées pour un filtre (sections vides omises). */
export function homeworkSections(data: Dataset, today: LocalDate, filter: HomeworkFilter): HomeworkSection[] {
  const items = itemsOf(data, filter.subjectId);
  const sections: HomeworkSection[] = [];
  if (filter.status !== "done") {
    const pending = items.filter((i) => !isDone(i.homework));
    for (const kind of DUE_KINDS) {
      if (filter.status === "overdue" && kind !== "overdue") continue;
      const group = pending.filter((i) => dueKindOf(i.homework.dueDate, today) === kind).sort((a, b) => comparePending(a.homework, b.homework));
      if (group.length > 0) sections.push({ kind, items: group });
    }
  }
  if (filter.status === "done" || filter.status === "all") {
    const done = items.filter((i) => isDone(i.homework)).sort((a, b) => compareDone(a.homework, b.homework));
    if (done.length > 0) sections.push({ kind: "done", items: done });
  }
  return sections;
}

/** Nombre de devoirs de chaque statut (pour les filtres), dans la matière choisie s'il y en a une. */
export function statusCounts(data: Dataset, today: LocalDate, subjectId?: Id): Record<HomeworkStatus, number> {
  const items = itemsOf(data, subjectId).map((i) => i.homework);
  const pending = items.filter((h) => !isDone(h));
  return {
    todo: pending.length,
    overdue: pending.filter((h) => h.dueDate < today).length,
    done: items.length - pending.length,
    all: items.length,
  };
}

/**
 * Pastille de l'onglet Devoirs : devoirs non terminés et non supprimés
 * dont la date limite est passée ou aujourd'hui. Comptés par identifiant :
 * un devoir n'est jamais compté deux fois.
 */
export function badgeCount(data: Dataset, today: LocalDate): number {
  return new Set(live(data, "homework").filter((h) => !isDone(h) && h.dueDate <= today).map((h) => h.id)).size;
}

/**
 * Matières proposées dans le filtre : les matières visibles, plus les
 * matières archivées qui ont encore des devoirs (leurs devoirs restent
 * visibles). Ordre alphabétique ; les archivées à la fin.
 */
export function filterSubjects(data: Dataset): Subject[] {
  const withHomework = new Set(live(data, "homework").map((h) => h.subjectId));
  const subjects = live(data, "subjects");
  const archived = subjects.filter((s) => s.archivedAt !== undefined && withHomework.has(s.id));
  return [...visibleSubjects(subjects), ...archived.sort((a, b) => byName.compare(subjectName(a), subjectName(b)) || compareText(a.id, b.id))];
}

/** Matières proposées pour un devoir : visibles, plus la matière actuelle du devoir si elle est archivée. */
export function formSubjects(data: Dataset, current?: Id): Subject[] {
  const subjects = live(data, "subjects");
  const visible = visibleSubjects(subjects);
  const kept = subjects.find((s) => s.id === current && s.archivedAt !== undefined);
  return kept === undefined ? visible : [...visible, kept];
}

/* ---------- Filtres dans l'adresse (?status=…&subject=…) ---------- */

/** Filtre lu dans l'adresse ; valeurs inconnues ignorées (statut « à faire », toutes les matières). */
export function filterFromParams(params: URLSearchParams): HomeworkFilter {
  const raw = params.get("status");
  const status = HOMEWORK_STATUSES.find((s) => s === raw) ?? DEFAULT_FILTER.status;
  const subject = IdSchema.safeParse(params.get("subject"));
  return subject.success ? { status, subjectId: subject.data } : { status };
}

/** Paramètres de l'adresse pour un filtre (le filtre par défaut n'ajoute rien). */
export function filterToParams(filter: HomeworkFilter): URLSearchParams {
  const params = new URLSearchParams();
  if (filter.status !== DEFAULT_FILTER.status) params.set("status", filter.status);
  if (filter.subjectId !== undefined) params.set("subject", filter.subjectId);
  return params;
}
