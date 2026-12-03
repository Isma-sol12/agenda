/* =========================================================
   Feuille « Cours déplacé » pour une date précise (étape 3.3)

   Nouvel horaire (début et fin) et/ou nouvelle salle, CE jour-là
   seulement : le cours habituel ne change pas. Saisie gardée en cas
   d'erreur ; rien n'est écrit si l'enregistrement échoue.
   ========================================================= */
import { useState, type FormEvent } from "react";
import type { ReadyDatabase } from "../../db/open";
import type { LocalDate } from "../../domain/schemas/common";
import { formatDisplayDate } from "../../domain/display-date";
import { formatTimeRange } from "../../domain/display-time";
import type { ScheduledCourse } from "../../services/queries/schedule";
import { t } from "../../i18n";
import { Button } from "../../ui/components/Button";
import { Sheet } from "../../ui/components/Sheet";
import { TextField } from "../../ui/components/TextField";
import { TimeField } from "../../ui/components/TimeField";
import { subjectName } from "../subjects/subjects";
import { setException } from "./actions";
import { checkMove, MAX_ROOM, scheduleErrorMessage, type MoveValues } from "./course-form";
import styles from "./Schedule.module.css";

interface Props {
  db: ReadyDatabase;
  item: ScheduledCourse;
  date: LocalDate;
  onClose: () => void;
  onSaved: () => void;
}

export function MoveForm({ db, item, date, onClose, onSaved }: Props) {
  const { course } = item;
  const [values, setValues] = useState<MoveValues>({ start: "", end: "", room: "" });
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const title = t("exception.moveTitle", { name: subjectName(item.subject), date: formatDisplayDate(date) });

  async function submit(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (saving) return;
    const check = checkMove(values, course);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setError(undefined);
    setSaving(true);
    try {
      await setException(db, course, date, { kind: "moved", ...check.change }, item.exception);
      onSaved();
    } catch (e) {
      setError(scheduleErrorMessage(e));
      setSaving(false);
    }
  }

  return (
    <Sheet open title={title} onClose={onClose} dismissible={!saving}>
      <form aria-label={title} onSubmit={(e) => void submit(e)} noValidate className={styles.form}>
        <p className={styles.text}>{t("exception.moveText", { usual: [formatTimeRange(course.start, course.end), course.room].filter((x) => x !== undefined).join(" · ") })}</p>
        <div className={styles.pair}>
          <TimeField label={t("exception.newStart")} value={values.start} onChange={(start) => setValues((v) => ({ ...v, start }))} />
          <TimeField label={t("exception.newEnd")} value={values.end} onChange={(end) => setValues((v) => ({ ...v, end }))} hint={false} />
        </div>
        <TextField label={t("exception.newRoom")} value={values.room} onChange={(e) => setValues((v) => ({ ...v, room: e.target.value }))} maxLength={MAX_ROOM * 2} autoComplete="off" />
        {error !== undefined && <p role="alert" className={styles.error}>{error}</p>}
        <div className={styles.actions}>
          <Button type="submit" block busy={saving} busyLabel={t("course.saving")}>{t("course.save")}</Button>
          <Button variant="secondary" block onClick={onClose} disabled={saving}>{t("common.cancel")}</Button>
        </div>
      </form>
    </Sheet>
  );
}
