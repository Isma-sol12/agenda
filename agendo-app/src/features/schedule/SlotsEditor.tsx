/* =========================================================
   Feuille « Plages horaires » (maquette agendo/04-horaire.html, écran 2)

   Générateur (première plage, durée, battement, nombre), puis chaque
   plage reste modifiable, supprimable, et on peut en ajouter. Départ :
   les plages actuelles (enregistrées ou du profil), sinon rien : aucune
   heure n'est supposée. Rien n'est écrit avant « Enregistrer ».
   ========================================================= */
import { useState, type FormEvent } from "react";
import type { ReadyDatabase } from "../../db/open";
import type { LessonSlot } from "../../domain/schemas/student";
import { t } from "../../i18n";
import { Button } from "../../ui/components/Button";
import { Sheet } from "../../ui/components/Sheet";
import { TextField } from "../../ui/components/TextField";
import { TimeField } from "../../ui/components/TimeField";
import { saveSlots } from "./actions";
import { scheduleErrorMessage } from "./course-form";
import { checkSlotRows, generateSlots, type GeneratorValues, type SlotRow } from "./slots";
import type { ScheduleData } from "./useSchedule";
import styles from "./Schedule.module.css";

interface Props {
  db: ReadyDatabase;
  schedule: ScheduleData;
  onClose: () => void;
  onSaved: () => void;
}

/** Nom de la plage d'indice i (H1…). */
const slotName = (i: number) => `H${i + 1}`;
const rowsOf = (slots: readonly LessonSlot[]): SlotRow[] => slots.map((s) => ({ start: s.start, end: s.end }));

export function SlotsEditor({ db, schedule, onClose, onSaved }: Props) {
  const [rows, setRows] = useState<SlotRow[]>(() => rowsOf(schedule.slots.slots));
  const [generator, setGenerator] = useState<GeneratorValues>({ first: "", duration: "", gap: "", count: "" });
  const [generatorError, setGeneratorError] = useState<string>();
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const setRow = (index: number, patch: Partial<SlotRow>) => setRows((list) => list.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  const gen = (patch: Partial<GeneratorValues>) => setGenerator((g) => ({ ...g, ...patch }));

  function generate() {
    const result = generateSlots(generator);
    if (!result.ok) {
      setGeneratorError(result.error);
      return;
    }
    setGeneratorError(undefined);
    setRows(rowsOf(result.slots));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (saving) return;
    const check = checkSlotRows(rows);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setError(undefined);
    setSaving(true);
    try {
      await saveSlots(db, schedule.slotKey, check.slots, schedule.slots.kind === "saved" ? schedule.slots.set : undefined);
      onSaved();
    } catch (e) {
      setError(scheduleErrorMessage(e));
      setSaving(false);
    }
  }

  return (
    <Sheet open title={t("slots.title")} onClose={onClose} dismissible={!saving}>
      <form aria-label={t("slots.title")} onSubmit={(e) => void submit(e)} noValidate className={styles.form}>
        <fieldset className={styles.generator}>
          <legend className={styles.sectionTitle}>{t("slots.generator")}</legend>
          <p className={styles.note}>{t("slots.generatorHint")}</p>
          <div className={styles.pair}>
            <TimeField label={t("slots.first")} value={generator.first} onChange={(first) => gen({ first })} />
            <TextField label={t("slots.count")} value={generator.count} onChange={(e) => gen({ count: e.target.value })} inputMode="numeric" maxLength={3} autoComplete="off" />
          </div>
          <div className={styles.pair}>
            <TextField label={t("slots.duration")} value={generator.duration} onChange={(e) => gen({ duration: e.target.value })} inputMode="numeric" maxLength={3} autoComplete="off" />
            <TextField label={t("slots.gap")} value={generator.gap} onChange={(e) => gen({ gap: e.target.value })} inputMode="numeric" maxLength={3} autoComplete="off" />
          </div>
          {generatorError !== undefined && <p role="alert" className={styles.error}>{generatorError}</p>}
          <Button variant="secondary" onClick={generate} disabled={saving}>{t("slots.generate")}</Button>
        </fieldset>

        <h3 className={styles.sectionTitle}>{t("slots.list")}</h3>
        {rows.length === 0 && <p className={styles.note}>{t("slots.noRows")}</p>}
        <ol className={styles.rows}>
          {rows.map((row, i) => (
            // Les plages n'ont pas d'identifiant : la position sert de clé (ordre stable pendant la saisie)
            <li key={i} className={styles.rowEdit}>
              <span className={styles.rowName}>{slotName(i)}</span>
              <TimeField label={t("slots.start", { n: i + 1 })} value={row.start} onChange={(start) => setRow(i, { start })} hint={false} />
              <TimeField label={t("slots.end", { n: i + 1 })} value={row.end} onChange={(end) => setRow(i, { end })} hint={false} />
              <Button variant="ghost" onClick={() => setRows((list) => list.filter((_, j) => j !== i))} aria-label={t("slots.remove", { n: i + 1 })} disabled={saving}>
                {t("slots.removeShort")}
              </Button>
            </li>
          ))}
        </ol>
        <Button variant="ghost" onClick={() => setRows((list) => [...list, { start: "", end: "" }])} disabled={saving}>{t("slots.addRow")}</Button>

        {error !== undefined && <p role="alert" className={styles.error}>{error}</p>}
        <div className={styles.actions}>
          <Button type="submit" block busy={saving} busyLabel={t("course.saving")}>{t("course.save")}</Button>
          <Button variant="secondary" block onClick={onClose} disabled={saving}>{t("common.cancel")}</Button>
        </div>
      </form>
    </Sheet>
  );
}
