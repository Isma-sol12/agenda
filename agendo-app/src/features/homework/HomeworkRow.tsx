/* =========================================================
   Ligne d'un devoir (maquette agendo/22-devoirs.html)

   Case « Fait » (case à cocher native : clavier et lecteurs d'écran),
   description, matière, priorité écrite (« ! » haute, « Basse »), date
   limite. La couleur de la matière n'est qu'un repère visuel.
   Toucher la description ouvre la modification (étape 3.4.3).
   ========================================================= */
import type { CSSProperties } from "react";
import { isoWeekday } from "../../domain/dates";
import { formatDisplayDate } from "../../domain/display-date";
import type { LocalDate } from "../../domain/schemas/common";
import type { HomeworkItem } from "../../services/queries/homework";
import { t } from "../../i18n";
import { shortDate, weekdayLabel } from "../schedule/schedule";
import { subjectName } from "../subjects/subjects";
import { excerpt } from "./homework-text";
import styles from "./Homework.module.css";

const HIGH_MARK = "!";

interface Props {
  item: HomeworkItem;
  today: LocalDate;
  busy: boolean;
  onToggle: (done: boolean) => void;
  onEdit: () => void;
}

export function HomeworkRow({ item, today, busy, onToggle, onEdit }: Props) {
  const { homework, subject } = item;
  const done = homework.doneAt !== undefined;
  const late = !done && homework.dueDate < today;
  const className = [styles.row, done ? styles.done : "", late ? styles.late : ""].filter(Boolean).join(" ");
  const style = subject === undefined ? undefined : ({ "--c": subject.color } as CSSProperties);
  const sameYear = homework.dueDate.slice(0, 4) === today.slice(0, 4);
  const subjectLabel = subject === undefined ? t("homework.subjectGone") : `${subject.icon} ${subjectName(subject)}`;
  return (
    <li className={className} style={style}>
      <span className={styles.checkArea}>
        <input
          type="checkbox"
          className={styles.check}
          checked={done}
          disabled={busy}
          aria-label={t("homework.doneLabel", { text: excerpt(homework.text) })}
          onChange={(e) => onToggle(e.target.checked)}
        />
      </span>
      <button type="button" className={`${styles.text} ${styles.edit}`} onClick={onEdit}>
        <span className={styles.srOnly}>{t("homework.editLabel")} </span>
        <b>{homework.text}</b>
        <small>
          {subjectLabel}
          {subject?.archivedAt !== undefined && t("homework.archivedSuffix")}
        </small>
      </button>
      {homework.priority === 3 && (
        <span className={`${styles.tag} ${styles.high}`}>
          <span aria-hidden="true">{HIGH_MARK}</span>
          <span className={styles.srOnly}>{t("homework.priority.highLabel")}</span>
        </span>
      )}
      {homework.priority === 1 && (
        <span className={`${styles.tag} ${styles.low}`}>
          <span aria-hidden="true">{t("homework.priority.lowShort")}</span>
          <span className={styles.srOnly}>{t("homework.priority.lowLabel")}</span>
        </span>
      )}
      <span className={styles.when}>
        <span className={styles.srOnly}>{t("homework.dueLabel")}</span>
        <b>{weekdayLabel(isoWeekday(homework.dueDate))}</b>
        {sameYear ? shortDate(homework.dueDate) : formatDisplayDate(homework.dueDate)}
      </span>
    </li>
  );
}
