/* =========================================================
   Feuille « Ajouter des vacances » (étape 3.3)

   Nom et dates (JJ.MM.AAAA), saisis par l'élève : Agendo ne connaît
   aucune date officielle et n'en propose pas. Pendant ces jours,
   l'horaire n'affiche aucun cours.
   ========================================================= */
import { useState, type FormEvent } from "react";
import type { ReadyDatabase } from "../../db/open";
import { tryLocalDate } from "../../domain/dates";
import type { Holiday } from "../../domain/schemas/academic";
import { t } from "../../i18n";
import { Button } from "../../ui/components/Button";
import { DateField } from "../../ui/components/DateField";
import { Sheet } from "../../ui/components/Sheet";
import { TextField } from "../../ui/components/TextField";
import { addHoliday } from "./actions";
import { scheduleErrorMessage } from "./course-form";
import styles from "./Schedule.module.css";

/** Longueur maximale du nom (schéma Holiday.label). */
export const MAX_HOLIDAY_LABEL = 60;

interface Props {
  db: ReadyDatabase;
  onClose: () => void;
  onSaved: (holiday: Holiday) => void;
}

export type HolidayCheck = { ok: true; value: Pick<Holiday, "label" | "start" | "end"> } | { ok: false; error: string };

/** Contrôle de confort (le dépôt revalide tout). */
export function checkHoliday(values: { label: string; start: string; end: string }): HolidayCheck {
  const label = values.label.trim().replace(/\s+/g, " ");
  if (label === "") return { ok: false, error: t("holiday.error.label") };
  if ([...label].length > MAX_HOLIDAY_LABEL) return { ok: false, error: t("holiday.error.labelLong", { max: MAX_HOLIDAY_LABEL }) };
  const start = tryLocalDate(values.start);
  const end = tryLocalDate(values.end);
  if (start === undefined || end === undefined) return { ok: false, error: t("holiday.error.dates") };
  if (start > end) return { ok: false, error: t("holiday.error.order") };
  return { ok: true, value: { label, start, end } };
}

export function HolidayForm({ db, onClose, onSaved }: Props) {
  const [values, setValues] = useState({ label: "", start: "", end: "" });
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (saving) return;
    const check = checkHoliday(values);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setError(undefined);
    setSaving(true);
    try {
      onSaved(await addHoliday(db, check.value));
    } catch (e) {
      setError(scheduleErrorMessage(e));
      setSaving(false);
    }
  }

  return (
    <Sheet open title={t("holiday.add")} onClose={onClose} dismissible={!saving}>
      <form aria-label={t("holiday.add")} onSubmit={(e) => void submit(e)} noValidate className={styles.form}>
        <p className={styles.note}>{t("holiday.intro")}</p>
        <TextField label={t("holiday.label")} placeholder={t("holiday.labelPlaceholder")} value={values.label} onChange={(e) => setValues((v) => ({ ...v, label: e.target.value }))} maxLength={MAX_HOLIDAY_LABEL * 2} autoComplete="off" />
        <DateField label={t("holiday.start")} value={values.start} onChange={(start) => setValues((v) => ({ ...v, start }))} />
        <DateField label={t("holiday.end")} value={values.end} onChange={(end) => setValues((v) => ({ ...v, end }))} hint={false} />
        {error !== undefined && <p role="alert" className={styles.error}>{error}</p>}
        <div className={styles.actions}>
          <Button type="submit" block busy={saving} busyLabel={t("course.saving")}>{t("course.save")}</Button>
          <Button variant="secondary" block onClick={onClose} disabled={saving}>{t("common.cancel")}</Button>
        </div>
      </form>
    </Sheet>
  );
}
