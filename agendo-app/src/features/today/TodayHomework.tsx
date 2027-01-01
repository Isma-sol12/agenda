/* Devoir à rendre aujourd'hui ou demain : étiquette écrite et colorée ; un devoir important prend la couleur de sa matière */
import type { CSSProperties } from "react";
import { t } from "../../i18n";
import { Icon } from "../../ui/components/Icon";
import type { HomeworkItem } from "../../services/queries/homework";
import { excerpt } from "../homework/homework-text";
import { SubjectIcon } from "../schedule/SubjectIcon";
import { softColor } from "../schedule/subject-color";
import { subjectName } from "../subjects/subjects";
import type { DueDay } from "./today";
import schedule from "../schedule/Schedule.module.css";
import styles from "./Today.module.css";

interface Props {
  item: HomeworkItem & { due: DueDay };
  busy: boolean;
  onDone: () => void;
  onEdit: () => void;
}

export function TodayHomework({ item: { homework, subject, due }, busy, onDone, onEdit }: Props) {
  const important = homework.priority === 3;
  return (
    <li className={important ? `${styles.task} ${styles.important}` : styles.task} style={{ "--c": softColor(subject?.color ?? "#94A3B8") } as CSSProperties}>
      <button type="button" className={schedule.course} onClick={onEdit}>
        <span className={schedule.tile} aria-hidden="true">{subject !== undefined && <SubjectIcon icon={subject.icon} />}</span>
        <span className={schedule.courseText}>
          <span className={schedule.srOnly}>{t("homework.editLabel")} </span>
          <span className={styles.labels}>
            <em className={`${styles.label} ${styles[due]}`}>{t(`today.due.${due}`)}</em>{" "}
            {important && <em className={styles.label}><Icon name="star" />{t("today.important")}</em>}{" "}
          </span>
          <b className={styles.taskText}>{homework.text}</b>{" "}
          <small>{subject === undefined ? t("homework.subjectGone") : subjectName(subject)}</small>
        </span>
      </button>
      <input type="checkbox" className={styles.check} checked={false} disabled={busy} aria-label={t("homework.doneLabel", { text: excerpt(homework.text) })} onChange={onDone} />
    </li>
  );
}
