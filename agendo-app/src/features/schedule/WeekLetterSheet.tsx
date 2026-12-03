/* =========================================================
   Feuille « Semaine A ou B ? » (étape 3.3)

   L'élève dit si la semaine affichée est une semaine A ou B ; Agendo ne
   le devine jamais. « Je ne sais pas » efface le réglage : les cours A
   et B sont alors tous affichés et signalés. L'alternance suit ensuite
   le calendrier, une semaine sur deux (vacances comprises).
   ========================================================= */
import { useState } from "react";
import type { ReadyDatabase } from "../../db/open";
import type { LocalDate, WeekLetter } from "../../domain/schemas/common";
import { addDays, mondayOf } from "../../domain/dates";
import { t } from "../../i18n";
import { Button } from "../../ui/components/Button";
import { Sheet } from "../../ui/components/Sheet";
import { setWeekLetter } from "./actions";
import { scheduleErrorMessage } from "./course-form";
import { shortDate } from "./schedule";
import styles from "./Schedule.module.css";

interface Props {
  db: ReadyDatabase;
  /** Un jour de la semaine concernée. */
  date: LocalDate;
  current: WeekLetter | null;
  onClose: () => void;
  onSaved: () => void;
}

export function WeekLetterSheet({ db, date, current, onClose, onSaved }: Props) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const monday = mondayOf(date);
  const range = `${shortDate(monday)} – ${shortDate(addDays(monday, 4))}`;

  async function choose(letter: WeekLetter | undefined) {
    setSaving(true);
    setError(undefined);
    try {
      await setWeekLetter(db, date, letter);
      onSaved();
    } catch (e) {
      setError(scheduleErrorMessage(e));
      setSaving(false);
    }
  }

  return (
    <Sheet open title={t("weekLetter.title")} onClose={onClose} dismissible={!saving}>
      <div className={styles.form}>
        <p className={styles.text}>{t("weekLetter.question", { range })}</p>
        <p className={styles.text}>{current === null ? t("weekLetter.currentUnknown") : t("weekLetter.current", { letter: current })}</p>
        <div className={styles.actions}>
          <Button disabled={saving} onClick={() => void choose("A")}>{t("weekLetter.isA")}</Button>
          <Button disabled={saving} onClick={() => void choose("B")}>{t("weekLetter.isB")}</Button>
          <Button variant="secondary" disabled={saving} onClick={() => void choose(undefined)}>{t("weekLetter.unknown")}</Button>
        </div>
        <p className={styles.note}>{t("weekLetter.rule")}</p>
        {error !== undefined && <p role="alert" className={styles.error}>{error}</p>}
      </div>
    </Sheet>
  );
}
