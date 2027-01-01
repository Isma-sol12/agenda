/* =========================================================
   Feuille « Nouvelle épreuve » / « Modifier l'épreuve »

   Matière, date (trois prochains cours de la matière, ou une autre
   date), sujet facultatif. Saisie jamais perdue : erreurs à côté des
   champs, échec d'écriture affiché dans la feuille, confirmation avant
   d'abandonner. Supprimer : maintenir le bouton, « Annuler » ensuite.
   ========================================================= */
import { useRef, useState, type FormEvent } from "react";
import type { ReadyDatabase } from "../../db/open";
import type { Dataset } from "../../domain/dataset";
import type { LocalDate } from "../../domain/schemas/common";
import type { Assessment } from "../../domain/schemas/assessment";
import { t } from "../../i18n";
import { Button } from "../../ui/components/Button";
import { ConfirmDialog } from "../../ui/components/ConfirmDialog";
import { DateField } from "../../ui/components/DateField";
import { HoldButton } from "../../ui/components/HoldButton";
import { Sheet } from "../../ui/components/Sheet";
import { TextField } from "../../ui/components/TextField";
import { formSubjects } from "../homework/homework";
import { SubjectPills } from "../homework/SubjectPills";
import { shortDate, weekdayLabel, weekdayOf } from "../schedule/schedule";
import { saveAssessment } from "./actions";
import { assessmentErrorMessage, checkAssessment, lessonDays, MAX_TITLE, type AssessmentValues } from "./assessment-form";
import styles from "../homework/Homework.module.css";

interface Props {
  db: ReadyDatabase;
  data: Dataset;
  /** Épreuve modifiée (absente : nouvelle épreuve). */
  assessment?: Assessment | undefined;
  today: LocalDate;
  onClose: () => void;
  onSaved: () => void;
  /** Mise à la corbeille : la page propose « Annuler ». */
  onDeleted: (assessment: Assessment) => void;
}

export function AssessmentForm({ db, data, assessment, today, onClose, onSaved, onDeleted }: Props) {
  const [initial] = useState<AssessmentValues>({ subjectId: assessment?.subjectId ?? "", title: assessment?.title ?? "", date: assessment?.date ?? "" });
  const [values, setValues] = useState(initial);
  // « Autre date » touchée : le champ reste ouvert même si la date tapée est un jour de cours
  const [otherChosen, setOtherChosen] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const chosenPill = useRef<HTMLInputElement>(null);

  const editing = assessment !== undefined;
  const title = editing ? t("exam.form.editTitle") : t("exam.form.newTitle");
  const lessons = lessonDays(data, values.subjectId, today);
  const other = otherChosen || (values.date !== "" && !lessons.some((d) => d === values.date));
  const check = checkAssessment(values, today);
  const errors = submitted && !check.ok ? check.errors : {};
  const asksDate = lessons.length === 0 || other;
  const dirty = values.subjectId !== initial.subjectId || values.title !== initial.title || values.date !== initial.date;
  const close = () => (dirty ? setDiscarding(true) : onClose());

  async function run(action: () => Promise<unknown>, done: () => void) {
    setSaving(true);
    setFailure(undefined);
    try {
      await action();
    } catch (error) {
      setFailure(assessmentErrorMessage(error));
      setSaving(false);
      return;
    }
    done();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (!saving && check.ok) void run(() => saveAssessment(db, check.input, assessment), onSaved);
  }

  if (discarding) {
    return (
      <ConfirmDialog
        open
        danger
        title={editing ? t("homework.discard.editTitle") : t("exam.discard.title")}
        message={t("homework.discard.text")}
        confirmLabel={t("homework.discard.confirm")}
        onConfirm={onClose}
        onCancel={() => setDiscarding(false)}
      />
    );
  }

  return (
    <Sheet open title={title} onClose={close} dismissible={!saving} initialFocus={chosenPill}>
      <form aria-label={title} onSubmit={submit} noValidate className={styles.form}>
        <SubjectPills
          name="exam-subject"
          legend={t("homework.form.subject")}
          subjects={formSubjects(data, assessment?.subjectId)}
          value={values.subjectId}
          initial={initial.subjectId}
          chosen={chosenPill}
          error={errors.subjectId}
          disabled={saving}
          onChange={(subjectId) => setValues((v) => ({ ...v, subjectId }))}
        />
        {lessons.length > 0 && (
          <fieldset className={styles.fieldset} aria-describedby={errors.date !== undefined && !asksDate ? "exam-date-error" : undefined}>
            <legend className={styles.legend}>{t("exam.form.date")}</legend>
            <div className={styles.dueCards}>
              {lessons.map((day) => (
                <label key={day} className={styles.dueCard}>
                  <input
                    type="radio"
                    name="exam-date"
                    checked={!other && values.date === day}
                    disabled={saving}
                    onChange={() => {
                      setOtherChosen(false);
                      setValues((v) => ({ ...v, date: day }));
                    }}
                  />
                  {weekdayLabel(weekdayOf(day), "medium")} {shortDate(day)}
                </label>
              ))}
              <label className={styles.dueCard}>
                <input type="radio" name="exam-date" checked={other} disabled={saving} onChange={() => setOtherChosen(true)} />
                {t("exam.form.otherDate")}
              </label>
            </div>
            {errors.date !== undefined && !asksDate && <p id="exam-date-error" role="alert" className={styles.error}>{errors.date}</p>}
          </fieldset>
        )}
        {asksDate && <DateField label={lessons.length > 0 ? t("exam.form.otherDate") : t("exam.form.date")} value={values.date} onChange={(date) => setValues((v) => ({ ...v, date }))} error={errors.date} />}
        <TextField label={t("exam.form.title")} value={values.title} onChange={(e) => setValues((v) => ({ ...v, title: e.target.value }))} placeholder={t("exam.form.titlePlaceholder")} maxLength={MAX_TITLE} autoComplete="off" disabled={saving} />

        {failure !== undefined && <p role="alert" className={styles.error}>{failure}</p>}
        <div className={styles.actions}>
          <Button type="submit" block busy={saving} busyLabel={t("homework.form.saving")}>{editing ? t("homework.form.save") : t("exam.form.add")}</Button>
          <Button variant="secondary" block onClick={close} disabled={saving}>{t("common.cancel")}</Button>
          {editing && (
            <HoldButton
              label={t("course.delete.hold")}
              holdingLabel={t("course.delete.holding")}
              againLabel={t("course.delete.again")}
              disabled={saving}
              onConfirm={() => void run(() => db.repositories.assessments.remove(assessment.id), () => onDeleted(assessment))}
            />
          )}
        </div>
      </form>
    </Sheet>
  );
}
