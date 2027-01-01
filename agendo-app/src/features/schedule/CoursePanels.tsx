/* =========================================================
   Feuilles d'un cours : fiche, devoir lié, ajout ou modification,
   déplacement d'un jour. Partagées par l'Horaire et Aujourd'hui.
   La feuille d'un devoir, ouverte depuis la fiche, y ramène une fois
   fermée, avec son message (et « Annuler ») dans la fiche.
   ========================================================= */
import type { ReadyDatabase } from "../../db/open";
import type { LocalDate } from "../../domain/schemas/common";
import type { Course } from "../../domain/schemas/course";
import type { Homework } from "../../domain/schemas/homework";
import type { Subject } from "../../domain/schemas/subject";
import type { ScheduledCourse } from "../../services/queries/schedule";
import { t } from "../../i18n";
import { useToast } from "../../ui/components/Toast";
import { restoreHomework } from "../homework/actions";
import type { CourseHomeworkNotice } from "../homework/CourseHomework";
import { excerpt } from "../homework/homework-text";
import { HomeworkForm, type SavedKind } from "../homework/HomeworkForm";
import { subjectName } from "../subjects/subjects";
import { deleteCourse, restoreCourse, undoCourseChange, type CourseChange, type CourseUndo } from "./actions";
import { CourseDetail } from "./CourseDetail";
import { CourseForm } from "./CourseForm";
import { scheduleErrorMessage } from "./course-form";
import { MoveForm } from "./MoveForm";
import { sessionDateOf } from "./schedule";
import type { ScheduleData } from "./useSchedule";

export type CoursePanel =
  | { kind: "detail"; item: ScheduledCourse; date: LocalDate; notice?: CourseHomeworkNotice }
  /** Feuille d'un devoir ouverte depuis la fiche (nouveau devoir lié au cours, ou modification) ; on revient ensuite à la fiche. */
  | { kind: "homework"; item: ScheduledCourse; date: LocalDate; homework?: Homework }
  | { kind: "form"; course?: Course; weekday?: number | undefined }
  | { kind: "move"; item: ScheduledCourse; date: LocalDate };

interface Props {
  db: ReadyDatabase;
  schedule: ScheduleData;
  panel: CoursePanel;
  now: Date;
  today: LocalDate;
  /** Autre feuille à montrer, ou aucune. */
  onChange: (panel: CoursePanel | undefined) => void;
}

export function CoursePanels({ db, schedule, panel, now, today, onChange }: Props) {
  const toast = useToast();
  const close = () => onChange(undefined);

  function homeworkSaved(from: HomeworkPanel, homework: Homework, kind: SavedKind) {
    onChange(detailOf(from, { message: t(kind === "added" ? "homework.toast.added" : "homework.toast.updated", { text: excerpt(homework.text) }) }));
  }

  function homeworkDeleted(from: HomeworkPanel, homework: Homework) {
    onChange(detailOf(from, { message: t("homework.toast.deleted", { text: excerpt(homework.text) }), undo: () => restoreHomework(db, homework.id) }));
  }

  async function remove(course: Course) {
    try {
      await deleteCourse(db, course);
    } catch (error) {
      close();
      toast.show(scheduleErrorMessage(error));
      return;
    }
    close();
    toast.show(t("course.deleted", { name: subjectName(subjectOf(schedule, course)) }), {
      action: {
        label: t("common.undo"),
        onAction: async () => {
          try {
            await restoreCourse(db, course.id);
          } catch (error) {
            toast.show(scheduleErrorMessage(error));
          }
        },
      },
    });
  }

  return (
    <>
      {panel.kind === "detail" && (
        <CourseDetail
          db={db}
          schedule={schedule}
          item={panel.item}
          date={panel.date}
          today={today}
          homeworkNotice={panel.notice}
          onClose={close}
          onAddHomework={() => onChange({ kind: "homework", item: panel.item, date: panel.date })}
          onEditHomework={(homework) => onChange({ kind: "homework", item: panel.item, date: panel.date, homework })}
          onEdit={() => onChange({ kind: "form", course: panel.item.course })}
          onMove={() => onChange({ kind: "move", item: panel.item, date: sessionDateOf(panel.item, panel.date) })}
          onDelete={() => void remove(panel.item.course)}
        />
      )}
      {panel.kind === "homework" && (
        <HomeworkForm
          db={db}
          data={schedule.data}
          now={now}
          {...(panel.homework === undefined ? { course: panel.item.course } : { homework: panel.homework })}
          onClose={() => onChange(detailOf(panel))}
          onSaved={(homework, kind) => homeworkSaved(panel, homework, kind)}
          onDeleted={(homework) => homeworkDeleted(panel, homework)}
        />
      )}
      {panel.kind === "form" && (
        <CourseForm
          db={db}
          schedule={schedule}
          {...(panel.course === undefined ? {} : { course: panel.course })}
          {...(panel.weekday === undefined ? {} : { weekday: panel.weekday })}
          onClose={close}
          onSaved={(saved, change) => {
            close();
            const name = subjectName(subjectOf(schedule, saved));
            if (change === undefined) {
              toast.show(t(panel.course === undefined ? "course.added" : "course.updated", { name }));
              return;
            }
            toast.show(changeMessage(name, change), {
              action: {
                label: t("common.undo"),
                onAction: async () => {
                  try {
                    const undone = await undoCourseChange(db, change);
                    // Liens en jeu : résultat toujours annoncé (complet ou partiel)
                    if (change.unlinked.length > 0) toast.show(undoMessage(undone));
                  } catch (error) {
                    toast.show(scheduleErrorMessage(error));
                  }
                },
              },
            });
          }}
        />
      )}
      {panel.kind === "move" && (
        <MoveForm
          db={db}
          schedule={schedule}
          item={panel.item}
          date={panel.date}
          onClose={close}
          onSaved={() => {
            close();
            toast.show(t("exception.moved", { name: subjectName(panel.item.subject) }));
          }}
        />
      )}
    </>
  );
}

/** Message après une modification annulable : exceptions retirées (jour), liens retirés (matière), ou les deux. */
export function changeMessage(name: string, change: CourseChange): string {
  const links = change.unlinked.length;
  if (links === 0) return t("course.dayChange.done", { name, count: change.removed.length });
  if (change.removed.length === 0) return t("course.subjectChange.done", { name, links });
  return t("course.subjectChange.doneWithDay", { name, count: change.removed.length, links });
}

/** Résultat d'« Annuler » quand des liens étaient en jeu : tous rétablis, ou certains laissés (devoirs modifiés entre-temps). */
export function undoMessage(undone: CourseUndo): string {
  if (undone.skipped.length === 0) return t("course.subjectChange.undone", { links: undone.relinked.length });
  return t("course.subjectChange.undonePartly", { links: undone.relinked.length, skipped: undone.skipped.length });
}

type HomeworkPanel = Extract<CoursePanel, { kind: "homework" }>;

/** Retour à la fiche du cours d'où vient la feuille d'un devoir (avec un message, s'il y en a un). */
function detailOf(panel: HomeworkPanel, notice?: CourseHomeworkNotice): CoursePanel {
  return { kind: "detail", item: panel.item, date: panel.date, ...(notice === undefined ? {} : { notice }) };
}

function subjectOf(schedule: ScheduleData, course: Course): Subject {
  // Le cours vient de la base : sa matière existe (garde d'intégrité), archivée ou non
  return schedule.data.subjects.find((s) => s.id === course.subjectId) as Subject;
}
