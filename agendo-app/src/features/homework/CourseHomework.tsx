/* =========================================================
   « Devoirs pour ce cours » dans la fiche d'un cours (étape 3.4.4,
   maquette agendo/21-horaire.html, écran 3)

   - D9 : devoirs À FAIRE liés au cours, plus ceux de la même matière à
     rendre le jour de la séance sans lien vers un autre cours ; un devoir
     n'apparaît qu'UNE fois (courseHomework). Lien vers l'onglet Devoirs
     filtré sur la matière.
   - D10 : mêmes lignes que l'onglet Devoirs (case « Fait », « Annuler ») ;
     toucher un devoir ouvre sa modification.
   - D11 : « ＋ » ajoute un devoir lié à ce cours, matière déjà choisie ;
     pas de bouton si la matière est archivée.
   - Messages DANS la fiche (comme « annulé ce jour-là ») : le message
     temporaire de l'app resterait caché derrière la feuille ouverte, et son
     « Annuler » ne pourrait pas être touché. Zone d'annonce toujours
     présente (aria-live, sans doubler la zone « status » de la fiche) ; le message reste jusqu'à l'action suivante.
   ========================================================= */
import { useState } from "react";
import { Link } from "react-router";
import type { ReadyDatabase } from "../../db/open";
import type { Dataset } from "../../domain/dataset";
import type { Id, LocalDate } from "../../domain/schemas/common";
import type { Course } from "../../domain/schemas/course";
import type { Homework } from "../../domain/schemas/homework";
import type { Subject } from "../../domain/schemas/subject";
import { t } from "../../i18n";
import { subjectName } from "../subjects/subjects";
import { setHomeworkDone, undoDone } from "./actions";
import { courseHomework, filterToParams } from "./homework";
import { homeworkErrorMessage } from "./homework-form";
import { excerpt } from "./homework-text";
import { HomeworkRow } from "./HomeworkRow";
import { Icon } from "../../ui/components/Icon";
import styles from "./Homework.module.css";

/** Message affiché dans la fiche, avec « Annuler » si l'écriture peut être défaite. */
export interface CourseHomeworkNotice {
  message: string;
  undo?: () => Promise<unknown>;
}

interface Props {
  db: ReadyDatabase;
  data: Dataset;
  course: Course;
  subject: Subject;
  /** Jour de la séance (celle d'origine pour un cours déplacé). */
  sessionDate: LocalDate;
  today: LocalDate;
  /** Message de départ (devoir ajouté, modifié ou supprimé depuis la fiche). */
  notice?: CourseHomeworkNotice | undefined;
  onAdd: () => void;
  onEdit: (homework: Homework) => void;
}

export function CourseHomework({ db, data, course, subject, sessionDate, today, notice: initialNotice, onAdd, onEdit }: Props) {
  const [busy, setBusy] = useState<ReadonlySet<Id>>(new Set());
  const [notice, setNotice] = useState(initialNotice);
  const items = courseHomework(data, course, sessionDate);
  const name = subjectName(subject);
  const canAdd = subject.archivedAt === undefined;
  const all = `/homework?${filterToParams({ status: "todo", subjectId: subject.id }).toString()}`;

  /** La fiche ne montre que des devoirs à faire : la case les marque « faits », annulable. */
  async function markDone(homework: Homework) {
    setBusy((b) => new Set(b).add(homework.id));
    try {
      const change = await setHomeworkDone(db, homework, true);
      setNotice({ message: t("homework.toast.done", { text: excerpt(homework.text) }), undo: () => undoDone(db, change) });
    } catch (error) {
      setNotice({ message: homeworkErrorMessage(error) });
    }
    setBusy((b) => {
      const next = new Set(b);
      next.delete(homework.id);
      return next;
    });
  }

  async function undo(action: () => Promise<unknown>) {
    setNotice(undefined);
    try {
      await action();
    } catch (error) {
      setNotice({ message: homeworkErrorMessage(error) });
    }
  }

  return (
    <section aria-labelledby="course-homework-title" className={styles.courseHomework}>
      <div className={styles.courseHomeworkHead}>
        <h3 id="course-homework-title" className={styles.courseHomeworkTitle}>{t("course.homework.title")}</h3>
        {canAdd && (
          <button type="button" className={styles.courseHomeworkAdd} onClick={onAdd} aria-label={t("course.homework.add")}>
            <Icon name="plus" />
          </button>
        )}
      </div>
      <div aria-live="polite" className={styles.courseNoticeRegion}>
        {notice !== undefined && (
          <p className={styles.courseNotice}>
            <span>{notice.message}</span>
            {notice.undo !== undefined && (
              <button type="button" className={styles.courseNoticeAction} onClick={() => void undo(notice.undo as () => Promise<unknown>)}>
                {t("common.undo")}
              </button>
            )}
          </p>
        )}
      </div>
      {items.length === 0 ? (
        <p className={styles.courseHomeworkEmpty}>{t("course.homework.empty")}</p>
      ) : (
        <ul className={styles.list}>
          {items.map((item) => (
            <HomeworkRow
              key={item.homework.id}
              item={item}
              today={today}
              busy={busy.has(item.homework.id)}
              onToggle={() => void markDone(item.homework)}
              onEdit={() => onEdit(item.homework)}
            />
          ))}
        </ul>
      )}
      <Link className={styles.textLink} to={all}>{t("course.homework.all", { name })}</Link>
    </section>
  );
}
