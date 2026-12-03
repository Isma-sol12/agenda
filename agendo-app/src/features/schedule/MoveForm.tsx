/* =========================================================
   Feuille « Cours déplacé » pour une séance précise (étape 3.3)

   - Le même jour : nouvel horaire (début et fin) et/ou nouvelle salle.
   - Un autre jour : n'importe quelle date de l'année scolaire, samedi et
     dimanche compris ; horaire et salle facultatifs.
   CETTE séance seulement : le cours habituel et les autres semaines ne
   changent jamais. Avertissements sans blocage : autre cours au même
   moment ; vacances (l'élève coche une case pour confirmer). Saisie
   gardée en cas d'erreur ; rien n'est écrit si l'enregistrement échoue.
   ========================================================= */
import { useId, useState, type FormEvent } from "react";
import type { ReadyDatabase } from "../../db/open";
import type { AcademicYear } from "../../domain/schemas/academic";
import type { LocalDate } from "../../domain/schemas/common";
import { formatDisplayDate } from "../../domain/display-date";
import { formatTimeRange } from "../../domain/display-time";
import type { ScheduledCourse } from "../../services/queries/schedule";
import { t } from "../../i18n";
import { Button } from "../../ui/components/Button";
import { ChoiceGroup } from "../../ui/components/ChoiceGroup";
import { DateField } from "../../ui/components/DateField";
import { Sheet } from "../../ui/components/Sheet";
import { TextField } from "../../ui/components/TextField";
import { TimeField } from "../../ui/components/TimeField";
import { subjectName } from "../subjects/subjects";
import { setException } from "./actions";
import { checkMove, EMPTY_MOVE, MAX_ROOM, scheduleErrorMessage, type MoveDay, type MoveValues } from "./course-form";
import { moveWarnings } from "./schedule";
import type { ScheduleData } from "./useSchedule";
import styles from "./Schedule.module.css";

interface Props {
  db: ReadyDatabase;
  schedule: ScheduleData;
  item: ScheduledCourse;
  /** Date de la séance habituelle déplacée. */
  date: LocalDate;
  onClose: () => void;
  onSaved: () => void;
}

export function MoveForm({ db, schedule, item, date, onClose, onSaved }: Props) {
  const { course } = item;
  const [values, setValues] = useState<MoveValues>(EMPTY_MOVE);
  const [holidayConfirmed, setHolidayConfirmed] = useState(false);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const confirmId = useId();
  const title = t("exception.moveTitle", { name: subjectName(item.subject), date: formatDisplayDate(date) });
  // Le cours vient de la base : son année existe (garde d'intégrité)
  const year = schedule.data.years.find((y) => y.id === course.yearId) as AcademicYear;
  const check = checkMove(values, course, { origin: date, year });
  const target = check.ok ? { date: check.change.newDate ?? date, start: check.change.newStart ?? course.start, end: check.change.newEnd ?? course.end } : undefined;
  const warnings = target === undefined ? undefined : moveWarnings(schedule.data, course, date, target);
  const onHoliday = warnings !== undefined && warnings.holidays.length > 0;

  async function submit(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (saving) return;
    if (!check.ok) {
      setError(check.error);
      return;
    }
    if (onHoliday && !holidayConfirmed) {
      setError(t("course.error.holidayConfirm"));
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

  const days: Array<{ value: MoveDay; label: string }> = [
    { value: "same", label: t("exception.day.same") },
    { value: "other", label: t("exception.day.other") },
  ];

  return (
    <Sheet open title={title} onClose={onClose} dismissible={!saving}>
      <form aria-label={title} onSubmit={(e) => void submit(e)} noValidate className={styles.form}>
        <p className={styles.text}>{t("exception.moveText", { usual: [formatTimeRange(course.start, course.end), course.room].filter((x) => x !== undefined).join(" · ") })}</p>
        <ChoiceGroup legend={t("exception.day")} variant="chips" options={days} value={values.day} onChange={(day) => setValues((v) => ({ ...v, day }))} />
        {values.day === "other" && <DateField label={t("exception.newDate")} value={values.date} onChange={(newDate) => setValues((v) => ({ ...v, date: newDate }))} hint={t("exception.otherDayHint")} />}
        <div className={styles.pair}>
          <TimeField label={t("exception.newStart")} value={values.start} onChange={(start) => setValues((v) => ({ ...v, start }))} />
          <TimeField label={t("exception.newEnd")} value={values.end} onChange={(end) => setValues((v) => ({ ...v, end }))} hint={false} />
        </div>
        <TextField label={t("exception.newRoom")} value={values.room} onChange={(e) => setValues((v) => ({ ...v, room: e.target.value }))} maxLength={MAX_ROOM * 2} autoComplete="off" />
        {warnings !== undefined && warnings.conflicts.length > 0 && (
          <p className={styles.notice}>{t("exception.conflict", { list: warnings.conflicts.map((c) => `${subjectName(c.subject)} (${formatTimeRange(c.start, c.end)})`).join(", ") })}</p>
        )}
        {onHoliday && target !== undefined && (
          <div className={styles.notice}>
            <p>{t("exception.holidayWarning", { date: formatDisplayDate(target.date), label: warnings.holidays.join(", ") })}</p>
            <label className={styles.check} htmlFor={confirmId}>
              <input id={confirmId} type="checkbox" checked={holidayConfirmed} onChange={(e) => setHolidayConfirmed(e.target.checked)} />
              <span>{t("exception.holidayConfirm")}</span>
            </label>
          </div>
        )}
        {error !== undefined && <p role="alert" className={styles.error}>{error}</p>}
        <div className={styles.actions}>
          <Button type="submit" block busy={saving} busyLabel={t("course.saving")}>{t("course.save")}</Button>
          <Button variant="secondary" block onClick={onClose} disabled={saving}>{t("common.cancel")}</Button>
        </div>
      </form>
    </Sheet>
  );
}
