/* =========================================================
   Fiche d'un cours (maquette agendo/21-horaire.html, écran 3)

   Pour le cours touché, à la date touchée (« Le vendredi 4 déc. ») : salle, enseignant, horaire,
   plages (H3–H4), semaine A/B, autres cours de la matière. Actions de
   CE jour-là (annulé, déplacé le même jour ou vers un autre jour,
   rétablir — depuis le jour d'origine comme depuis le nouveau jour),
   puis modifier ou supprimer le cours. « Devoirs pour ce cours » (étape 3.4.4,
   CourseHomework) ; les évaluations viendront avec l'étape 3.5.
   ========================================================= */
import { useState, type CSSProperties } from "react";
import type { ReadyDatabase } from "../../db/open";
import type { LocalDate } from "../../domain/schemas/common";
import type { Homework } from "../../domain/schemas/homework";
import { formatDisplayDate } from "../../domain/display-date";
import { formatShortTime, formatTimeRange } from "../../domain/display-time";
import type { ScheduledCourse } from "../../services/queries/schedule";
import { live } from "../../services/queries/common";
import { t } from "../../i18n";
import { compareText } from "../../utils/compare";
import { Button } from "../../ui/components/Button";
import { HoldButton } from "../../ui/components/HoldButton";
import { Sheet } from "../../ui/components/Sheet";
import { CourseHomework, type CourseHomeworkNotice } from "../homework/CourseHomework";
import { subjectName } from "../subjects/subjects";
import { clearException, setException } from "./actions";
import { scheduleErrorMessage } from "./course-form";
import { capitalized, dayLabelOf, patternLabel, roomOf, sessionDateOf, teacherOf, weekdayLabel } from "./schedule";
import { slotSpanLabel, slotsMatching } from "./slots";
import { SubjectIcon } from "./SubjectIcon";
import { softColor } from "./subject-color";
import type { ScheduleData } from "./useSchedule";
import styles from "./Schedule.module.css";

interface Props {
  db: ReadyDatabase;
  schedule: ScheduleData;
  item: ScheduledCourse;
  date: LocalDate;
  today: LocalDate;
  /** Message sur un devoir ajouté, modifié ou supprimé depuis la fiche. */
  homeworkNotice?: CourseHomeworkNotice | undefined;
  onClose: () => void;
  onEdit: () => void;
  onMove: () => void;
  onDelete: () => void;
  /** Nouveau devoir lié à ce cours (D11). */
  onAddHomework: () => void;
  onEditHomework: (homework: Homework) => void;
}

export function CourseDetail({ db, schedule, item, date, today, homeworkNotice, onClose, onEdit, onMove, onDelete, onAddHomework, onEditHomework }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [done, setDone] = useState<string>();
  const { course, subject } = item;
  const name = subjectName(subject);
  const names = course.slotNames ?? slotsMatching(schedule.slots.slots, course.start, course.end);
  const when = [capitalized(weekdayLabel(course.weekday, "long")), names === undefined ? undefined : slotSpanLabel(names)].filter((x) => x !== undefined).join(", ");
  const others = live(schedule.data, "courses")
    .filter((c) => c.subjectId === course.subjectId && c.id !== course.id && c.yearId === course.yearId)
    .sort((a, b) => a.weekday - b.weekday || compareText(a.start, b.start));
  const room = roomOf(item);
  const teacher = teacherOf(item, schedule.allTeachers);
  // Séance concernée : celle d'origine pour un cours déplacé ici depuis un autre jour
  const session = sessionDateOf(item, date);
  const day = formatDisplayDate(session);
  const exception = item.exception;
  const movedLine = [formatTimeRange(exception?.newStart ?? course.start, exception?.newEnd ?? course.end), exception?.newRoom ?? course.room].filter((x) => x !== undefined).join(" · ");

  function dayState(): string {
    switch (item.status) {
      case "cancelled":
        return t("exception.isCancelled");
      case "moved":
        return t("exception.isMoved", { line: movedLine });
      case "movedAway":
        return t("exception.isMovedAway", { date: dayLabelOf(exception?.newDate as LocalDate), line: movedLine });
      case "movedHere":
        return t("exception.isMovedHere", { date: dayLabelOf(session), line: movedLine });
      default:
        return t("exception.normal");
    }
  }

  async function run(action: () => Promise<unknown>, message: string) {
    setBusy(true);
    setError(undefined);
    try {
      await action();
      setDone(message);
    } catch (e) {
      setError(scheduleErrorMessage(e));
    }
    setBusy(false);
  }

  return (
    <Sheet
      open
      title={name}
      icon={<span className={styles.tile} style={{ "--c": softColor(subject.color) } as CSSProperties}><SubjectIcon icon={subject.icon} /></span>}
      onClose={onClose}
      dismissible={!busy}
    >
      <div className={styles.detail}>
        <dl className={styles.facts}>
          <div>
            <dt>{when}</dt>
            <dd>{formatTimeRange(course.start, course.end)}</dd>
          </div>
          <div>
            <dt>{t("course.room")}</dt>
            <dd>{room ?? t("course.unknown")}</dd>
          </div>
          <div>
            <dt>{t("course.with")}</dt>
            <dd>{teacher ?? t("course.unknown")}</dd>
          </div>
          {course.week !== "AB" && (
            <div>
              <dt>{t("course.week")}</dt>
              <dd>{patternLabel(course.week)}</dd>
            </div>
          )}
          {others.length > 0 && (
            <div>
              <dt>{t("course.also")}</dt>
              <dd>{others.map((c) => `${weekdayLabel(c.weekday)} ${formatShortTime(c.start)}`).join(", ")}</dd>
            </div>
          )}
        </dl>

        {item.weekUncertain && <p className={styles.notice}>{t("course.uncertain", { letter: course.week })}</p>}

        <CourseHomework db={db} data={schedule.data} course={course} subject={subject} sessionDate={session} today={today} notice={homeworkNotice} onAdd={onAddHomework} onEdit={onEditHomework} />

        <h3 className={styles.sectionTitle}>{t("course.onDay", { date: dayLabelOf(date) })}</h3>
        <p className={styles.dayState} role="status">
          {done ?? dayState()}
        </p>
        {error !== undefined && <p role="alert" className={styles.error}>{error}</p>}
        {done === undefined && (
          <div className={styles.actions}>
            {exception === undefined ? (
              <>
                <Button variant="secondary" disabled={busy} onClick={() => void run(() => setException(db, course, session, { kind: "cancelled" }), t("exception.cancelledDone", { date: day }))}>
                  {t("exception.cancel")}
                </Button>
                <Button variant="secondary" disabled={busy} onClick={onMove}>{t("exception.move")}</Button>
              </>
            ) : (
              <Button variant="secondary" disabled={busy} onClick={() => void run(() => clearException(db, exception), t("exception.clearedDone", { date: day }))}>
                {exception.newDate === undefined ? t("exception.clear") : t("exception.clearMoved", { date: day })}
              </Button>
            )}
          </div>
        )}

        <h3 className={styles.sectionTitle}>{t("course.actions")}</h3>
        <div className={styles.actions}>
          <Button variant="secondary" disabled={busy} onClick={onEdit}>{t("course.edit")}</Button>
          <HoldButton label={t("course.delete.hold")} holdingLabel={t("course.delete.holding")} againLabel={t("course.delete.again")} disabled={busy} onConfirm={onDelete} />
          <p className={styles.note}>{t("course.delete.text")}</p>
        </div>
      </div>
    </Sheet>
  );
}
