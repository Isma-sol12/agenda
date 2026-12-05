/* =========================================================
   Feuille « Nouveau devoir » / « Modifier le devoir » (étape 3.4.3,
   maquette agendo/22-devoirs.html, bloc « Ajout rapide »)

   - Matière : pastilles colorées (boutons radio natifs) sur une ligne qui
     défile ; déjà choisie si la liste est filtrée sur une matière. Une
     matière archivée n'est proposée que pour le devoir qui l'a déjà.
   - « À faire » : zone de texte sur plusieurs lignes, compteur près de la
     limite.
   - « Pour le » : « Prochain cours » (seulement si l'horaire en connaît
     un), « Demain », « Autre date » (champ JJ.MM.AAAA). Rien n'est choisi
     à la place de l'élève ; en modification, la carte qui correspond à la
     date du devoir est choisie (sinon « Autre date »).
   - Priorité : Haute (« ! »), Normale (par défaut), Basse.
   - Date passée : acceptée, avec un avertissement.
   - Jamais de perte de saisie : erreurs à côté des champs, échec
     d'écriture affiché dans la feuille (saisie gardée), feuille non
     fermable pendant l'enregistrement, et confirmation avant d'abandonner
     une saisie modifiée.
   - Supprimer (modification seulement) : confirmation, puis « Annuler »
     dans le message (géré par la page).
   - Lien avec un cours (étape 3.4.4) : depuis la fiche d'un cours, la
     matière est déjà choisie et le nouveau devoir est lié à ce cours (D11).
     La feuille d'un devoir lié indique son cours ; choisir une autre
     matière prévient que le lien sera retiré (D12) — le dépôt refuse de
     toute façon un lien vers un cours d'une autre matière.
   ========================================================= */
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import type { ReadyDatabase } from "../../db/open";
import type { Dataset } from "../../domain/dataset";
import { isoWeekday, localDateOf } from "../../domain/dates";
import { formatShortTime } from "../../domain/display-time";
import { localTimeOf } from "../../domain/times";
import type { Id, LocalDate } from "../../domain/schemas/common";
import type { Course } from "../../domain/schemas/course";
import type { Homework } from "../../domain/schemas/homework";
import { t } from "../../i18n";
import { Button } from "../../ui/components/Button";
import { ConfirmDialog } from "../../ui/components/ConfirmDialog";
import { DateField } from "../../ui/components/DateField";
import { Sheet } from "../../ui/components/Sheet";
import { TextField } from "../../ui/components/TextField";
import { live } from "../../services/queries/common";
import { shortDate, weekdayLabel } from "../schedule/schedule";
import { subjectName } from "../subjects/subjects";
import { addHomework, deleteHomework, updateHomework } from "./actions";
import { formSubjects } from "./homework";
import { excerpt } from "./homework-text";
import {
  checkHomework,
  dueSuggestions,
  homeworkErrorMessage,
  initialHomeworkValues,
  MAX_HOMEWORK_TEXT,
  PRIORITIES,
  type DueSuggestion,
  type HomeworkFormValues,
  type Priority,
} from "./homework-form";
import styles from "./Homework.module.css";

/** Compteur affiché à partir de ce nombre de caractères. */
export const COUNTER_FROM = 400;
/** Le champ accepte un peu plus que la limite : un texte collé trop long n'est jamais tronqué en silence. */
const FIELD_MAX = MAX_HOMEWORK_TEXT * 2;
const HIGH_MARK = "!";

export type DueMode = DueSuggestion["kind"] | "other";
export type SavedKind = "added" | "updated";

interface Props {
  db: ReadyDatabase;
  data: Dataset;
  /** Devoir modifié (absent : nouveau devoir). */
  homework?: Homework;
  /** Matière déjà choisie pour un nouveau devoir. */
  subjectId?: Id;
  /** Nouveau devoir donné dans ce cours (fiche du cours) : matière choisie, devoir lié au cours. */
  course?: Course;
  now: Date;
  onClose: () => void;
  onSaved: (saved: Homework, kind: SavedKind) => void;
  /** Le devoir a été mis à la corbeille (la page propose « Annuler »). */
  onDeleted: (homework: Homework) => void;
}

/** Carte des dates rapides qui correspond à une date (en modification). */
export function modeOf(dueDate: string, suggestions: readonly DueSuggestion[]): DueMode | undefined {
  if (dueDate === "") return undefined;
  return suggestions.find((s) => s.date === dueDate)?.kind ?? "other";
}

function dayLabel(date: LocalDate): string {
  return `${weekdayLabel(isoWeekday(date))} ${shortDate(date)}`;
}

/** « mardi 10h10 » : le cours auquel un devoir est lié. */
export function courseLabel(course: Pick<Course, "weekday" | "start">): string {
  return `${weekdayLabel(course.weekday, "long")} ${formatShortTime(course.start)}`;
}

export function HomeworkForm({ db, data, homework, subjectId, course, now, onClose, onSaved, onDeleted }: Props) {
  const clock = { date: localDateOf(now), time: localTimeOf(now) };
  const preset = course?.subjectId ?? subjectId;
  const [initial] = useState<HomeworkFormValues>(() => initialHomeworkValues({ ...(homework === undefined ? {} : { homework }), ...(preset === undefined ? {} : { subjectId: preset }) }));
  const [values, setValues] = useState<HomeworkFormValues>(initial);
  const [mode, setMode] = useState<DueMode | undefined>(() => modeOf(initial.dueDate, dueSuggestions(data, initial.subjectId, clock)));
  // « Prochain cours » choisi par l'élève : la date suit la matière choisie ensuite
  const [followsCourse, setFollowsCourse] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState<"discard" | "delete">();
  const pills = useRef<HTMLDivElement>(null);
  // Focus de départ : la matière choisie (comme tout groupe de boutons radio), sinon le premier champ
  const chosenPill = useRef<HTMLInputElement>(null);

  // Matière déjà choisie (modification, liste filtrée) : sa pastille est montrée, même loin dans la ligne
  useEffect(() => {
    const row = pills.current;
    const chosen = row?.querySelector("input:checked")?.parentElement;
    if (row && chosen) row.scrollLeft = Math.max(0, chosen.offsetLeft - row.offsetLeft - 16);
  }, [confirm]);

  const editing = homework !== undefined;
  const title = editing ? t("homework.form.editTitle") : t("homework.form.newTitle");
  const subjects = formSubjects(data, homework?.subjectId);
  const suggestions = dueSuggestions(data, values.subjectId, clock);
  const check = checkHomework(values, { subjects: data.subjects, today: clock.date, ...(homework === undefined ? {} : { original: homework }) });
  const errors = submitted && !check.ok ? check.errors : {};
  const dirty = values.subjectId !== initial.subjectId || values.text !== initial.text || values.dueDate !== initial.dueDate || values.priority !== initial.priority;
  const length = values.text.length;
  // Cours lié : celui du devoir modifié, ou celui de la fiche d'où vient un nouveau devoir
  const linked = editing ? live(data, "courses").find((c) => c.id === homework.courseId) : course;
  const keepsLink = linked !== undefined && values.subjectId === linked.subjectId;

  function chooseSubject(id: string) {
    if (!followsCourse) {
      setValues((v) => ({ ...v, subjectId: id }));
      return;
    }
    const next = dueSuggestions(data, id, clock).find((s) => s.kind === "nextCourse");
    setValues((v) => ({ ...v, subjectId: id, dueDate: next?.date ?? "" }));
    if (next === undefined) {
      // Pas de cours connu pour cette matière : la date est à choisir de nouveau
      setMode(undefined);
      setFollowsCourse(false);
    }
  }

  function chooseDue(next: DueMode) {
    setMode(next);
    setFollowsCourse(next === "nextCourse");
    const suggestion = suggestions.find((s) => s.kind === next);
    if (suggestion !== undefined) setValues((v) => ({ ...v, dueDate: suggestion.date }));
    // « Autre date » : la date déjà choisie reste dans le champ, à corriger si besoin
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (saving) return;
    setFailure(undefined);
    setSubmitted(true);
    if (!check.ok) return;
    setSaving(true);
    try {
      // Nouveau devoir lié seulement s'il garde la matière du cours (D11, D12)
      const courseId = course !== undefined && check.input.subjectId === course.subjectId ? course.id : undefined;
      const saved = homework === undefined ? await addHomework(db, check.input, courseId) : await updateHomework(db, homework, check.input);
      onSaved(saved, editing ? "updated" : "added");
    } catch (error) {
      setFailure(homeworkErrorMessage(error));
      setSaving(false);
    }
  }

  async function remove(target: Homework) {
    try {
      await deleteHomework(db, target.id);
    } catch (error) {
      setConfirm(undefined);
      setFailure(homeworkErrorMessage(error));
      return;
    }
    onDeleted(target);
  }

  const close = () => (dirty ? setConfirm("discard") : onClose());

  if (confirm === "discard") {
    return (
      <ConfirmDialog
        open
        danger
        title={editing ? t("homework.discard.editTitle") : t("homework.discard.newTitle")}
        message={t("homework.discard.text")}
        confirmLabel={t("homework.discard.confirm")}
        onConfirm={onClose}
        onCancel={() => setConfirm(undefined)}
      />
    );
  }
  if (confirm === "delete" && homework !== undefined) {
    return (
      <ConfirmDialog
        open
        danger
        title={t("homework.delete.title")}
        message={t("homework.delete.text", { text: excerpt(homework.text) })}
        confirmLabel={t("homework.delete.confirm")}
        busyLabel={t("homework.delete.busy")}
        onConfirm={() => remove(homework)}
        onCancel={() => setConfirm(undefined)}
      />
    );
  }

  return (
    <Sheet open title={title} onClose={close} dismissible={!saving} initialFocus={chosenPill}>
      <form aria-label={title} onSubmit={(e) => void submit(e)} noValidate className={styles.form}>
        <fieldset className={styles.fieldset} aria-describedby={errors.subjectId === undefined ? undefined : "homework-subject-error"} aria-invalid={errors.subjectId !== undefined}>
          <legend className={styles.legend}>{t("homework.form.subject")}</legend>
          <div className={styles.subjectPills} ref={pills}>
            {subjects.map((s) => (
              <label key={s.id} className={styles.subjectPill} style={{ "--c": s.color } as CSSProperties}>
                <input
                  type="radio"
                  name="homework-subject-choice"
                  ref={s.id === initial.subjectId ? chosenPill : undefined}
                  checked={values.subjectId === s.id} onChange={() => chooseSubject(s.id)} disabled={saving} />
                <span aria-hidden="true">{s.icon}</span>
                {subjectName(s)}
                {s.archivedAt !== undefined && t("homework.archivedSuffix")}
              </label>
            ))}
          </div>
          {errors.subjectId !== undefined && <p id="homework-subject-error" role="alert" className={styles.error}>{errors.subjectId}</p>}
          {linked !== undefined && (
            <p className={keepsLink ? styles.courseLink : styles.notice} role="status">
              {keepsLink ? t("homework.form.course", { course: courseLabel(linked) }) : t("homework.form.courseUnlink", { course: courseLabel(linked) })}
            </p>
          )}
        </fieldset>

        <TextField
          multiline
          label={t("homework.form.text")}
          value={values.text}
          onChange={(e) => setValues((v) => ({ ...v, text: e.target.value }))}
          error={errors.text}
          hint={length >= COUNTER_FROM ? t("homework.form.counter", { count: length, max: MAX_HOMEWORK_TEXT }) : undefined}
          placeholder={t("homework.form.textPlaceholder")}
          maxLength={FIELD_MAX}
          rows={3}
          autoComplete="off"
          enterKeyHint="enter"
          // Nouveau devoir dont la matière est déjà choisie : on écrit tout de suite
          autoFocus={!editing && initial.subjectId !== ""}
          disabled={saving}
        />

        <fieldset className={styles.fieldset} aria-describedby={errors.dueDate !== undefined && mode !== "other" ? "homework-due-error" : undefined} aria-invalid={errors.dueDate !== undefined}>
          <legend className={styles.legend}>{t("homework.form.due")}</legend>
          <div className={styles.dueCards}>
            {suggestions.map((s) => (
              <label key={s.kind} className={styles.dueCard}>
                <input type="radio" name="homework-due" checked={mode === s.kind} onChange={() => chooseDue(s.kind)} disabled={saving} />
                {t(`homework.form.due.${s.kind}`)}
                <small>{s.kind === "nextCourse" ? t("homework.form.due.at", { date: dayLabel(s.date), time: formatShortTime(s.start) }) : dayLabel(s.date)}</small>
              </label>
            ))}
            <label className={styles.dueCard}>
              <input type="radio" name="homework-due" checked={mode === "other"} onChange={() => chooseDue("other")} disabled={saving} />
              <span aria-hidden="true">{t("homework.form.due.otherIcon")}</span> {t("homework.form.due.other")}
              <small>{mode === "other" && check.ok ? dayLabel(check.input.dueDate) : t("homework.form.due.choose")}</small>
            </label>
          </div>
          {errors.dueDate !== undefined && mode !== "other" && <p id="homework-due-error" role="alert" className={styles.error}>{errors.dueDate}</p>}
        </fieldset>
        {mode === "other" && (
          <DateField label={t("homework.form.dueDate")} value={values.dueDate} onChange={(dueDate) => setValues((v) => ({ ...v, dueDate }))} error={errors.dueDate} />
        )}
        {check.ok && check.pastDue && <p className={styles.notice} role="status">{t("homework.form.pastDue")}</p>}

        <fieldset className={styles.fieldset}>
          <legend className={styles.legend}>{t("homework.form.priority")}</legend>
          <div className={styles.priorities}>
            {PRIORITIES.map((p: Priority) => (
              <label key={p} className={styles.priority}>
                <input type="radio" name="homework-priority" checked={values.priority === p} onChange={() => setValues((v) => ({ ...v, priority: p }))} disabled={saving} />
                {p === 3 && <span aria-hidden="true">{HIGH_MARK}</span>}
                {t(`homework.form.priority.${p}`)}
              </label>
            ))}
          </div>
        </fieldset>

        {failure !== undefined && <p role="alert" className={styles.error}>{failure}</p>}

        <div className={styles.actions}>
          <Button type="submit" block busy={saving} busyLabel={t("homework.form.saving")}>
            {editing ? t("homework.form.save") : t("homework.form.add")}
          </Button>
          <Button variant="secondary" block onClick={close} disabled={saving}>{t("common.cancel")}</Button>
          {editing && (
            <Button variant="danger" block onClick={() => setConfirm("delete")} disabled={saving}>{t("homework.delete.open")}</Button>
          )}
        </div>
      </form>
    </Sheet>
  );
}
