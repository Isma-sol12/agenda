/* =========================================================
   Feuille « Nouveau cours » / « Modifier le cours » (étape 3.3)

   Matière, jour, horaire (plages H1… si connues, ou heures libres),
   semaine A, B ou les deux, salle et enseignant. Choisir une matière
   reprend sa salle et son enseignant (si les champs sont vides).
   Plages non vérifiées : signalées dans le formulaire. Un cours au même
   moment qu'un autre est signalé, sans bloquer (cours A/B, options).
   Saisie gardée en cas d'erreur ; feuille non fermable pendant
   l'écriture ; rien n'est écrit si l'enregistrement échoue.
   Changer le jour habituel d'un cours qui a des annulations ou
   déplacements : ils sont d'abord PRÉSENTÉS un par un, et rien ne change
   sans confirmation explicite (jamais de suppression automatique) ; le
   changement est ensuite annulable (« Annuler » du message).
   Changer la MATIÈRE d'un cours qui a des devoirs liés (étape 3.4.4,
   D13) : l'élève est prévenu d'abord ; s'il confirme, les liens sont
   retirés dans la même transaction que la modification (devoirs gardés,
   avec leur matière) ; « Annuler » du message les rétablit (sauf un devoir
   modifié entre-temps, jamais écrasé).
   ========================================================= */
import { useId, useState, type FormEvent } from "react";
import type { ReadyDatabase } from "../../db/open";
import type { Course, CourseException } from "../../domain/schemas/course";
import type { WeekPattern } from "../../domain/schemas/common";
import { formatTimeRange } from "../../domain/display-time";
import { live } from "../../services/queries/common";
import { t } from "../../i18n";
import { Button } from "../../ui/components/Button";
import { ChoiceGroup } from "../../ui/components/ChoiceGroup";
import { ConfirmDialog } from "../../ui/components/ConfirmDialog";
import { SelectField } from "../../ui/components/SelectField";
import { Sheet } from "../../ui/components/Sheet";
import { TextField } from "../../ui/components/TextField";
import { TimeField } from "../../ui/components/TimeField";
import { linkedHomework } from "../homework/homework";
import { subjectName } from "../subjects/subjects";
import { editCourse, exceptionsOffDay, isUndoable, saveCourse, saveCourseChangingDay, type CourseChange } from "./actions";
import { checkCourse, initialCourseValues, MAX_ROOM, MAX_TEACHER, overlappingCourses, scheduleErrorMessage, subjectDefaults, type CourseErrors, type CourseFormValues, type CourseInput, type TimeMode } from "./course-form";
import { exceptionSummary, patternLabel, weekdayLabel, WEEKDAYS } from "./schedule";
import type { ScheduleData } from "./useSchedule";
import styles from "./Schedule.module.css";

interface Props {
  db: ReadyDatabase;
  schedule: ScheduleData;
  course?: Course;
  weekday?: number;
  onClose: () => void;
  /** `change` : la modification a retiré des exceptions (jour) ou des liens de devoirs (matière) ; annulable. */
  onSaved: (course: Course, change?: CourseChange) => void;
}

const PATTERNS: WeekPattern[] = ["AB", "A", "B"];

export function CourseForm({ db, schedule, course, weekday, onClose, onSaved }: Props) {
  const id = useId();
  const slots = schedule.slots.slots;
  const [values, setValues] = useState<CourseFormValues>(() =>
    initialCourseValues({ slots, teachers: schedule.allTeachers, ...(course === undefined ? {} : { course }), ...(weekday === undefined ? {} : { weekday }) }),
  );
  const [errors, setErrors] = useState<CourseErrors>({});
  const [failure, setFailure] = useState<string>();
  const [saving, setSaving] = useState(false);
  // Changement de jour : exceptions à présenter avant toute modification
  const [pending, setPending] = useState<{ input: CourseInput; exceptions: CourseException[] }>();
  // Changement de matière d'un cours avec des devoirs liés : à confirmer avant tout (D13)
  const [subjectChange, setSubjectChange] = useState<{ input: CourseInput; count: number }>();
  const set = (patch: Partial<CourseFormValues>) => setValues((v) => ({ ...v, ...patch }));
  const title = course === undefined ? t("course.new") : t("course.editTitle");

  // Matière du cours modifié : proposée même si elle a été archivée depuis
  const current = course === undefined ? undefined : schedule.data.subjects.find((s) => s.id === course.subjectId);
  const subjects = current === undefined || schedule.subjects.includes(current) ? schedule.subjects : [current, ...schedule.subjects];
  const slotOptions = slots.map((s) => ({ value: s.name, label: `${s.name} · ${formatTimeRange(s.start, s.end)}` }));

  const check = checkCourse(values, slots);
  const yearId = course?.yearId ?? schedule.year?.id;
  const overlaps = check.ok && yearId !== undefined ? overlappingCourses(live(schedule.data, "courses"), check.input, yearId, course?.id) : [];

  async function submit(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (saving) return;
    setFailure(undefined);
    if (!check.ok) {
      setErrors(check.errors);
      return;
    }
    setErrors({});
    if (course !== undefined && check.input.subjectId !== course.subjectId) {
      const count = linkedHomework(schedule.data, course.id).length;
      if (count > 0) {
        setSubjectChange({ input: check.input, count });
        return;
      }
    }
    await save(check.input);
  }

  /** Enregistre (après la confirmation du changement de matière, s'il y en a eu une). */
  async function save(input: CourseInput) {
    setSubjectChange(undefined);
    if (course !== undefined && input.weekday !== course.weekday) {
      const exceptions = exceptionsOffDay(live(schedule.data, "courseExceptions"), course, input.weekday);
      if (exceptions.length > 0) {
        setPending({ input, exceptions });
        return;
      }
    }
    setSaving(true);
    try {
      if (course === undefined) {
        onSaved(await saveCourse(db, input, { yearId: yearId as NonNullable<typeof yearId> }));
      } else {
        const change = await editCourse(db, input, course);
        if (isUndoable(change)) onSaved(change.course, change);
        else onSaved(change.course);
      }
    } catch (error) {
      setFailure(scheduleErrorMessage(error));
      setSaving(false);
    }
  }

  async function confirmDayChange(edited: Course, input: CourseInput, exceptions: CourseException[]) {
    try {
      const change = await saveCourseChangingDay(db, input, edited, exceptions);
      onSaved(change.course, change);
    } catch (error) {
      setPending(undefined);
      setFailure(scheduleErrorMessage(error));
    }
  }

  if (subjectChange !== undefined && course !== undefined) {
    const next = subjects.find((s) => s.id === subjectChange.input.subjectId);
    return (
      <ConfirmDialog
        open
        title={t("course.subjectChange.title", { name: subjectName(current as NonNullable<typeof current>) })}
        message={t("course.subjectChange.text", { count: subjectChange.count, from: subjectName(current as NonNullable<typeof current>), to: subjectName(next as NonNullable<typeof next>) })}
        confirmLabel={t("course.subjectChange.confirm")}
        onConfirm={() => save(subjectChange.input)}
        onCancel={() => setSubjectChange(undefined)}
      />
    );
  }

  if (pending !== undefined && course !== undefined) {
    return (
      <ConfirmDialog
        open
        danger
        title={t("course.dayChange.title", { name: subjectName(current as NonNullable<typeof current>) })}
        message={t("course.dayChange.text", { from: weekdayLabel(course.weekday, "long"), to: weekdayLabel(pending.input.weekday, "long") })}
        confirmLabel={t("course.dayChange.confirm")}
        busyLabel={t("course.dayChange.busy")}
        onConfirm={() => confirmDayChange(course, pending.input, pending.exceptions)}
        onCancel={() => setPending(undefined)}
      >
        <ul className={styles.removedList} aria-label={t("course.dayChange.list")}>
          {pending.exceptions.map((e) => (
            <li key={e.id}>{exceptionSummary(e)}</li>
          ))}
        </ul>
      </ConfirmDialog>
    );
  }

  return (
    <Sheet open title={title} onClose={onClose} dismissible={!saving}>
      <form aria-label={title} onSubmit={(e) => void submit(e)} noValidate className={styles.form}>
        <SelectField
          label={t("course.subject")}
          placeholder={t("course.subjectPlaceholder")}
          options={subjects.map((s) => ({ value: s.id, label: `${s.icon} ${subjectName(s)}` }))}
          value={values.subjectId}
          error={errors.subjectId}
          onChange={(e) => {
            const subjectId = e.target.value;
            setValues((v) => subjectDefaults({ ...v, subjectId }, subjects.find((s) => s.id === subjectId), schedule.allTeachers));
          }}
        />

        <ChoiceGroup<number>
          legend={t("course.weekday")}
          variant="chips"
          options={WEEKDAYS.map((d) => ({ value: d, label: weekdayLabel(d, "long") }))}
          value={values.weekday}
          onChange={(d) => set({ weekday: d })}
          error={errors.weekday}
        />

        {slots.length > 0 && (
          <ChoiceGroup<TimeMode>
            legend={t("course.timeMode")}
            variant="chips"
            options={[
              { value: "slots", label: t("course.timeMode.slots") },
              { value: "free", label: t("course.timeMode.free") },
            ]}
            value={values.timeMode}
            onChange={(timeMode) => set({ timeMode })}
            hint={schedule.slots.kind === "unverified" ? t("course.slotsUnverified") : undefined}
          />
        )}
        {values.timeMode === "slots" && slots.length > 0 ? (
          <div className={styles.pair}>
            <SelectField label={t("course.firstSlot")} options={slotOptions} value={values.firstSlot} onChange={(e) => set({ firstSlot: e.target.value })} />
            <SelectField label={t("course.lastSlot")} options={slotOptions} value={values.lastSlot} onChange={(e) => set({ lastSlot: e.target.value })} />
          </div>
        ) : (
          <div className={styles.pair}>
            <TimeField label={t("course.start")} value={values.start} onChange={(start) => set({ start })} />
            <TimeField label={t("course.end")} value={values.end} onChange={(end) => set({ end })} hint={false} />
          </div>
        )}
        {errors.time !== undefined && <p id={`${id}-time`} role="alert" className={styles.error}>{errors.time}</p>}

        <ChoiceGroup<WeekPattern>
          legend={t("course.week")}
          variant="chips"
          options={PATTERNS.map((p) => ({ value: p, label: patternLabel(p) }))}
          value={values.week}
          onChange={(week) => set({ week })}
          hint={t("course.weekHint")}
        />

        <TextField label={t("course.room")} value={values.room} onChange={(e) => set({ room: e.target.value })} error={errors.room} maxLength={MAX_ROOM * 2} autoComplete="off" placeholder={t("course.roomPlaceholder")} />
        <TextField
          label={t("course.teacher")}
          value={values.teacher}
          onChange={(e) => set({ teacher: e.target.value })}
          error={errors.teacher}
          maxLength={MAX_TEACHER * 2}
          autoComplete="off"
          placeholder={t("course.teacherPlaceholder")}
          list={`${id}-teachers`}
        />
        <datalist id={`${id}-teachers`}>
          {schedule.teachers.map((x) => (
            <option key={x.id} value={x.displayName} />
          ))}
        </datalist>

        {overlaps.length > 0 && (
          <p className={styles.notice} role="status">
            {t("course.overlap", { list: overlaps.map((c) => `${subjectName(schedule.data.subjects.find((s) => s.id === c.subjectId) as NonNullable<(typeof subjects)[number]>)} ${formatTimeRange(c.start, c.end)}`).join(", ") })}
          </p>
        )}
        {failure !== undefined && <p role="alert" className={styles.error}>{failure}</p>}

        <div className={styles.actions}>
          <Button type="submit" block busy={saving} busyLabel={t("course.saving")}>{t("course.save")}</Button>
          <Button variant="secondary" block onClick={onClose} disabled={saving}>{t("common.cancel")}</Button>
        </div>
      </form>
    </Sheet>
  );
}
