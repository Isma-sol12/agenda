/* =========================================================
   Réglages de l'horaire (#/schedule/settings) — étape 3.3

   - Semaine A/B : choisie par l'élève, modifiable, jamais devinée.
   - Plages horaires : d'où elles viennent (enregistrées, profil
     vérifié, profil à confirmer, aucune), confirmer celles du profil,
     les modifier ou les saisir librement, revenir à celles du profil.
   - Vacances : saisies par l'élève ; Agendo ne connaît aucune date
     officielle et n'en invente pas.
   ========================================================= */
import { useState } from "react";
import { Link } from "react-router";
import { useDatabase } from "../../app/database";
import { useToday } from "../../app/clock";
import { RescueNotice } from "../../app/RescueNotice";
import type { ReadyDatabase } from "../../db/open";
import { weekLetterOf } from "../../domain/dates";
import { formatDisplayDate } from "../../domain/display-date";
import { formatTimeRange } from "../../domain/display-time";
import type { Holiday } from "../../domain/schemas/academic";
import type { LocalDate } from "../../domain/schemas/common";
import { live } from "../../services/queries/common";
import { t } from "../../i18n";
import { Button } from "../../ui/components/Button";
import { Card } from "../../ui/components/Card";
import { ErrorState, LoadingState } from "../../ui/components/States";
import { useToast } from "../../ui/components/Toast";
import { compareText } from "../../utils/compare";
import { removeHoliday, removeWeekCorrection, resetSlots, restoreHoliday, restoreWeekLetters, saveSlots } from "./actions";
import { scheduleErrorMessage } from "./course-form";
import { HolidayForm } from "./HolidayForm";
import { slotBreaks, slotSourceText } from "./slots";
import { SlotsEditor } from "./SlotsEditor";
import { useSchedule, type ScheduleData } from "./useSchedule";
import { WeekLetterSheet } from "./WeekLetterSheet";
import { alternationOf, sortedCorrections, type WeekLetterSettings } from "./week-letter";
import styles from "./Schedule.module.css";

const BACK_ICON = "←";

export function ScheduleSettingsPage() {
  const db = useDatabase();
  return (
    <section aria-labelledby="page-title">
      <Link to="/schedule" className={styles.back}>
        <span aria-hidden="true">{BACK_ICON}</span>
        {t("schedule.settings.back")}
      </Link>
      <h1 id="page-title" className={styles.title}>{t("schedule.settings.title")}</h1>
      {db.status === "loading" && <LoadingState label={t("db.opening")} />}
      {db.status === "rescue" && <RescueNotice rescue={db} />}
      {db.status === "ready" && <SettingsContent db={db} />}
    </section>
  );
}

type Panel = "weekLetter" | "slots" | "holiday" | undefined;

function SettingsContent({ db }: { db: ReadyDatabase }) {
  const { state, retry } = useSchedule(db);
  const today = useToday();
  const toast = useToast();
  const [panel, setPanel] = useState<Panel>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  if (state.status === "loading") return <LoadingState label={t("schedule.loading")} />;
  if (state.status === "error") return <ErrorState message={t("schedule.error.load")} onRetry={retry} />;
  const schedule: ScheduleData = state.data;
  const { slots } = schedule;
  const letter = weekLetterOf(today, alternationOf(schedule.data.settings));
  const corrections = sortedCorrections(schedule.data.settings?.weekLetterCorrections);
  const holidays = live(schedule.data, "holidays").sort((a, b) => compareText(a.start, b.start));
  const close = () => setPanel(undefined);
  const breaks = new Map(slotBreaks(slots.slots).map((b) => [b.after, b.minutes]));

  async function run(action: () => Promise<unknown>, message: string, undo?: () => Promise<void>) {
    setBusy(true);
    setError(undefined);
    try {
      await action();
      const onAction = async () => {
        try {
          await (undo as () => Promise<void>)();
        } catch (e) {
          toast.show(scheduleErrorMessage(e));
        }
      };
      toast.show(message, undo === undefined ? {} : { action: { label: t("common.undo"), onAction } });
    } catch (e) {
      setError(scheduleErrorMessage(e));
    }
    setBusy(false);
  }

  const removeCorrection = async (from: LocalDate) => {
    let previous: WeekLetterSettings | undefined;
    await run(
      async () => {
        previous = await removeWeekCorrection(db, from);
      },
      t("weekLetter.correctionRemoved", { date: formatDisplayDate(from) }),
      () => restoreWeekLetters(db, previous as WeekLetterSettings),
    );
  };
  const remove = (holiday: Holiday) => run(() => removeHoliday(db, holiday.id), t("holiday.removed", { label: holiday.label }), () => restoreHoliday(db, holiday.id));

  return (
    <div className={styles.stack}>
      {error !== undefined && <p role="alert" className={styles.error}>{error}</p>}

      <Card>
        <h2 className={styles.cardTitle}>{t("schedule.settings.week")}</h2>
        <p className={styles.text}>{letter === null ? t("weekLetter.currentUnknown") : t("weekLetter.current", { letter })}</p>
        <p className={styles.note}>{t("weekLetter.rule")}</p>
        {corrections.length > 0 && (
          <>
            <h3 className={styles.sectionTitle}>{t("weekLetter.corrections")}</h3>
            <ul className={styles.holidayList}>
              {corrections.map((c) => (
                <li key={c.from} className={styles.holiday}>
                  <span>
                    <b>{t("weekLetter.correction", { date: formatDisplayDate(c.from), letter: c.letter })}</b>
                  </span>
                  <Button variant="ghost" disabled={busy} onClick={() => void removeCorrection(c.from)} aria-label={t("weekLetter.removeCorrection", { date: formatDisplayDate(c.from) })}>{t("weekLetter.removeShort")}</Button>
                </li>
              ))}
            </ul>
          </>
        )}
        <Button variant="secondary" disabled={busy} onClick={() => setPanel("weekLetter")}>{t("schedule.settings.weekChange")}</Button>
      </Card>

      <Card>
        <h2 className={styles.cardTitle}>{t("slots.title")}</h2>
        <p className={slots.kind === "unverified" ? styles.notice : styles.text}>{slotSourceText(slots)}</p>
        {slots.slots.length > 0 && (
          <ol className={styles.slotList} aria-label={t("slots.title")}>
            {slots.slots.map((s, i) => (
              <li key={s.name}>
                <span className={styles.slotRow}>
                  <b>{s.name}</b>
                  <span>{formatTimeRange(s.start, s.end)}</span>
                </span>
                {breaks.has(i) && <span className={styles.slotBreak}>{t("schedule.break", { minutes: breaks.get(i) as number })}</span>}
              </li>
            ))}
          </ol>
        )}
        <div className={styles.actions}>
          {slots.kind === "unverified" && (
            <Button disabled={busy} onClick={() => void run(() => saveSlots(db, schedule.slotKey, slots.slots), t("slots.confirmed"))}>{t("slots.confirm")}</Button>
          )}
          <Button variant="secondary" disabled={busy} onClick={() => setPanel("slots")}>{slots.kind === "none" ? t("slots.enter") : t("slots.edit")}</Button>
          {slots.kind === "saved" && (
            <Button variant="ghost" disabled={busy} onClick={() => void run(() => resetSlots(db, slots.set), t("slots.reset.done"))}>{t("slots.reset")}</Button>
          )}
        </div>
      </Card>

      <Card>
        <h2 className={styles.cardTitle}>{t("holiday.title")}</h2>
        <p className={styles.text}>{t("holiday.intro")}</p>
        {holidays.length === 0 ? (
          <p className={styles.note}>{t("holiday.none")}</p>
        ) : (
          <ul className={styles.holidayList}>
            {holidays.map((h) => (
              <li key={h.id} className={styles.holiday}>
                <span>
                  <b>{h.label}</b>
                  <small>{t("holiday.range", { start: formatDisplayDate(h.start), end: formatDisplayDate(h.end) })}</small>
                  <small>{h.source === "manual" ? t("holiday.sourceManual") : t("holiday.sourceProfile")}</small>
                </span>
                <Button variant="ghost" disabled={busy} onClick={() => void remove(h)} aria-label={t("holiday.remove", { label: h.label })}>{t("holiday.removeShort")}</Button>
              </li>
            ))}
          </ul>
        )}
        <Button variant="secondary" disabled={busy} onClick={() => setPanel("holiday")}>{t("holiday.add")}</Button>
      </Card>

      {panel === "weekLetter" && <WeekLetterSheet db={db} date={today} current={letter} settings={schedule.data.settings} onClose={close} onSaved={close} />}
      {panel === "slots" && <SlotsEditor db={db} schedule={schedule} onClose={close} onSaved={() => { close(); toast.show(t("slots.saved")); }} />}
      {panel === "holiday" && <HolidayForm db={db} onClose={close} onSaved={(h) => { close(); toast.show(t("holiday.added", { label: h.label })); }} />}
    </div>
  );
}
