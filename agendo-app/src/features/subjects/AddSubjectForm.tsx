/* =========================================================
   Feuille « Nouvelle matière » : nom, couleur, icône

   - Le texte saisi est gardé en cas d'erreur (rien n'est perdu).
   - Un seul enregistrement à la fois : boutons désactivés et feuille non
     fermable (Échap, voile) pendant l'écriture.
   - Couleurs et icônes : boutons radio accessibles (nom annoncé).
   ========================================================= */
import { useId, useState, type CSSProperties, type FormEvent } from "react";
import type { Color, Icon } from "../../domain/schemas/common";
import { t } from "../../i18n";
import { Button } from "../../ui/components/Button";
import { Sheet } from "../../ui/components/Sheet";
import { TextField } from "../../ui/components/TextField";
import { colorLabel, MAX_SUBJECT_NAME, type SubjectChoices, type SubjectFormValues } from "./subjects";
import type { AddResult } from "./useSubjects";
import styles from "./SubjectsPage.module.css";

interface Props {
  choices: SubjectChoices;
  onSubmit: (values: SubjectFormValues) => Promise<AddResult>;
  onCancel: () => void;
  onSaved: (result: Extract<AddResult, { ok: true }>) => void;
}

export function AddSubjectForm({ choices, onSubmit, onCancel, onSaved }: Props) {
  const id = useId();
  const [name, setName] = useState("");
  const [color, setColor] = useState<Color>(choices.colors[0] as Color);
  const [icon, setIcon] = useState<Icon>(choices.icons[0] as Icon);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(undefined);
    const result = await onSubmit({ name, color, icon });
    setSaving(false);
    if (result.ok) onSaved(result);
    else setError(result.error);
  }

  return (
    <Sheet open title={t("subjects.new")} onClose={onCancel} dismissible={!saving}>
      <form aria-label={t("subjects.new")} onSubmit={(e) => void submit(e)} noValidate>
        <TextField
          label={t("subjects.name")}
          hint={t("subjects.nameHint")}
          {...(error === undefined ? {} : { error })}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("subjects.namePlaceholder")}
          maxLength={MAX_SUBJECT_NAME * 2}
          autoComplete="off"
          autoFocus
        />

        <fieldset className={styles.fieldset}>
          <legend className={styles.label}>{t("subjects.color")}</legend>
          <div className={styles.swatches}>
            {choices.colors.map((c, index) => (
              <label key={c} className={styles.swatch} style={{ "--c": c } as CSSProperties}>
                <input type="radio" name={`${id}-color`} value={c} checked={c === color} onChange={() => setColor(c)} aria-label={colorLabel(c, index)} />
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className={styles.fieldset}>
          <legend className={styles.label}>{t("subjects.icon")}</legend>
          <div className={styles.swatches}>
            {choices.icons.map((i) => (
              <label key={i} className={styles.iconChoice}>
                <input type="radio" name={`${id}-icon`} value={i} checked={i === icon} onChange={() => setIcon(i)} aria-label={i} />
                <span aria-hidden="true">{i}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className={styles.actions}>
          <Button type="submit" block busy={saving} busyLabel={t("subjects.saving")}>{t("subjects.save")}</Button>
          <Button variant="secondary" block onClick={onCancel} disabled={saving}>{t("subjects.cancel")}</Button>
        </div>
      </form>
    </Sheet>
  );
}
