/* =========================================================
   Feuille « Semaine A ou B ? » (étape 3.3)

   L'élève dit si la semaine affichée est une semaine A ou B ; Agendo ne
   le devine jamais. Une fois une lettre connue, la portée est demandée :
   « À partir de cette semaine » (choisi par défaut : les semaines d'avant
   ne changent jamais) ou « Pour toute l'année ». « Je ne sais pas »
   efface le réglage. Chaque enregistrement peut être annulé (message
   « Annuler » : les réglages A/B d'avant reviennent exactement).
   ========================================================= */
import { useState } from "react";
import type { ReadyDatabase } from "../../db/open";
import type { LocalDate, WeekLetter } from "../../domain/schemas/common";
import { addDays, mondayOf } from "../../domain/dates";
import { t } from "../../i18n";
import { Button } from "../../ui/components/Button";
import { ChoiceGroup } from "../../ui/components/ChoiceGroup";
import { Sheet } from "../../ui/components/Sheet";
import { useToast } from "../../ui/components/Toast";
import { restoreWeekLetters, setWeekLetter } from "./actions";
import { scheduleErrorMessage } from "./course-form";
import { shortDate } from "./schedule";
import { hasAlternation, type WeekLetterScope, type WeekLetterSettings } from "./week-letter";
import styles from "./Schedule.module.css";

interface Props {
  db: ReadyDatabase;
  /** Un jour de la semaine concernée. */
  date: LocalDate;
  current: WeekLetter | null;
  /** Réglages A/B actuels. */
  settings: WeekLetterSettings | undefined;
  onClose: () => void;
  onSaved: () => void;
}

export function WeekLetterSheet({ db, date, current, settings, onClose, onSaved }: Props) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const [scope, setScope] = useState<WeekLetterScope>("fromThisWeek");
  const toast = useToast();
  const monday = mondayOf(date);
  const range = `${shortDate(monday)} – ${shortDate(addDays(monday, 4))}`;
  const known = hasAlternation(settings);

  async function choose(letter: WeekLetter | undefined) {
    setSaving(true);
    setError(undefined);
    let previous: WeekLetterSettings;
    try {
      previous = await setWeekLetter(db, date, letter, scope);
    } catch (e) {
      setError(scheduleErrorMessage(e));
      setSaving(false);
      return;
    }
    onSaved();
    const undo = async () => {
      try {
        await restoreWeekLetters(db, previous);
      } catch (e) {
        toast.show(scheduleErrorMessage(e));
      }
    };
    toast.show(letter === undefined ? t("weekLetter.cleared") : t("weekLetter.saved"), { action: { label: t("common.undo"), onAction: undo } });
  }

  const scopes: Array<{ value: WeekLetterScope; label: string; detail: string }> = [
    { value: "fromThisWeek", label: t("weekLetter.scope.fromThisWeek"), detail: t("weekLetter.scope.fromThisWeekDetail") },
    { value: "wholeYear", label: t("weekLetter.scope.wholeYear"), detail: t("weekLetter.scope.wholeYearDetail") },
  ];

  return (
    <Sheet open title={t("weekLetter.title")} onClose={onClose} dismissible={!saving}>
      <div className={styles.form}>
        <p className={styles.text}>{t("weekLetter.question", { range })}</p>
        <p className={styles.text}>{current === null ? t("weekLetter.currentUnknown") : t("weekLetter.current", { letter: current })}</p>
        {known && <ChoiceGroup legend={t("weekLetter.scope")} options={scopes} value={scope} onChange={setScope} />}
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
