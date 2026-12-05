/* =========================================================
   Feuille « Modifier la matière » (étape 3.3)

   Nom, couleur, icône, salle et enseignant ; « Archiver » demande une
   confirmation (rien n'est supprimé). Saisie gardée en cas d'erreur ;
   feuille non fermable pendant l'écriture.
   ========================================================= */
import { useState, type FormEvent } from "react";
import type { ReadyDatabase } from "../../db/open";
import type { Subject, Teacher } from "../../domain/schemas/subject";
import { t } from "../../i18n";
import { Button } from "../../ui/components/Button";
import { Sheet } from "../../ui/components/Sheet";
import { TextField } from "../../ui/components/TextField";
import { MAX_ROOM, MAX_TEACHER } from "../schedule/course-form";
import { AppearanceFields } from "./AppearanceFields";
import { checkSubjectEdit, editValuesOf, updateSubject, type SubjectEditValues } from "./edit";
import { MAX_SUBJECT_NAME, saveErrorMessage, type SubjectChoices } from "./subjects";
import styles from "./SubjectsPage.module.css";

interface Props {
  db: ReadyDatabase;
  subject: Subject;
  teachers: readonly Teacher[];
  choices: SubjectChoices;
  onClose: () => void;
  onSaved: (subject: Subject) => void;
  onArchive: () => void;
}

export function EditSubjectForm({ db, subject, teachers, choices, onClose, onSaved, onArchive }: Props) {
  const [values, setValues] = useState<SubjectEditValues>(() => editValuesOf(subject, teachers));
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<SubjectEditValues>) => setValues((v) => ({ ...v, ...patch }));
  const title = t("subjects.editTitle");

  async function submit(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (saving) return;
    const check = checkSubjectEdit(subject, values);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setError(undefined);
    setSaving(true);
    try {
      onSaved(await updateSubject(db, subject, check.change));
    } catch (e) {
      setError(saveErrorMessage(e));
      setSaving(false);
    }
  }

  return (
    <Sheet open title={title} onClose={onClose} dismissible={!saving}>
      <form aria-label={title} onSubmit={(e) => void submit(e)} noValidate>
        <TextField label={t("subjects.name")} value={values.name} onChange={(e) => set({ name: e.target.value })} maxLength={MAX_SUBJECT_NAME * 2} autoComplete="off" />
        <AppearanceFields choices={choices} color={values.color} icon={values.icon} onColor={(color) => set({ color })} onIcon={(icon) => set({ icon })} />
        <TextField label={t("subjects.room")} hint={t("subjects.roomHint")} value={values.room} onChange={(e) => set({ room: e.target.value })} maxLength={MAX_ROOM * 2} autoComplete="off" />
        <TextField label={t("subjects.teacher")} value={values.teacher} onChange={(e) => set({ teacher: e.target.value })} maxLength={MAX_TEACHER * 2} autoComplete="off" />
        {error !== undefined && <p role="alert" className={styles.error}>{error}</p>}
        <div className={styles.actions}>
          <Button type="submit" block busy={saving} busyLabel={t("subjects.saving")}>{t("subjects.save")}</Button>
          <Button variant="secondary" block onClick={onClose} disabled={saving}>{t("subjects.cancel")}</Button>
          <Button variant="danger" block onClick={onArchive} disabled={saving}>{t("subjects.archive.open")}</Button>
        </div>
      </form>
    </Sheet>
  );
}
