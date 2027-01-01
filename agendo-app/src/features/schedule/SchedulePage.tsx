/* =========================================================
   Onglet Horaire (étape 3.3 ; présentation validée en décembre 2026)

   Vue jour (à l'ouverture) : on glisse d'un jour à l'autre. Vue semaine :
   grille, flèches ou balayage pour changer de semaine, toucher un jour
   l'ouvre. Toucher un cours ouvre sa fiche (annulé ou déplacé ce jour-là,
   modifier, supprimer) et ses devoirs (étape 3.4.4) : la feuille d'un
   devoir, ouverte depuis la fiche, y ramène une fois fermée, avec son
   message (et « Annuler ») dans la fiche.
   - Le jour affiché SUIT la date du téléphone tant que l'élève n'a pas
     navigué : à minuit, l'horaire passe seul au jour suivant.
   - Semaine A/B inconnue : les cours A et B sont tous affichés et
     marqués « A? » / « B? » ; rien n'est deviné.
   - Plages ou vacances non vérifiées : toujours signalées.
   ========================================================= */
import { forwardRef, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type TouchEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { useDatabase } from "../../app/database";
import { useNow, useToday } from "../../app/clock";
import { RescueNotice } from "../../app/RescueNotice";
import type { ReadyDatabase } from "../../db/open";
import { addDays } from "../../domain/dates";
import type { LocalDate, WeekLetter } from "../../domain/schemas/common";
import { localTimeOf } from "../../domain/times";
import type { ScheduledCourse } from "../../services/queries/schedule";
import { live } from "../../services/queries/common";
import { t } from "../../i18n";
import { Button } from "../../ui/components/Button";
import { Icon } from "../../ui/components/Icon";
import { EmptyState, ErrorState, LoadingState } from "../../ui/components/States";
import { useToast } from "../../ui/components/Toast";
import { restoreWeekLetters, setWeekLetter } from "./actions";
import { CoursePanels, type CoursePanel } from "./CoursePanels";
import { scheduleErrorMessage } from "./course-form";
import { DayView, type DayViewHandle } from "./DayView";
import { dayInWeek, dayLabelOf, longDate, shortDate, weekdayLabel, weekdayOf, weekRangeLabel, weekView, type Moment, type WeekDay } from "./schedule";
import { isHolidayWeek, otherLetter, resumptionNotice, type Resumption, type WeekLetterSettings } from "./week-letter";
import { useSchedule, type ScheduleData } from "./useSchedule";
import { WeekGrid } from "./WeekGrid";
import { WeekLetterSheet } from "./WeekLetterSheet";
import styles from "./Schedule.module.css";

export const SCHEDULE_SETTINGS_PATH = "/schedule/settings";
/** Distance minimale d'un balayage horizontal (pixels). */
const SWIPE_MIN = 60;

export function SchedulePage() {
  const db = useDatabase();
  return (
    <section className={styles.page} data-look="horaire" aria-labelledby="page-title">
      {db.status === "loading" && <Plain><LoadingState label={t("db.opening")} /></Plain>}
      {db.status === "rescue" && <Plain><RescueNotice rescue={db} /></Plain>}
      {db.status === "ready" && <ScheduleContent db={db} />}
    </section>
  );
}

/** Horaire pas encore affichable (chargement, erreur, aucune année…) : titre et message. */
function Plain({ children }: { children: ReactNode }) {
  return (
    <div className={styles.plain}>
      <div className={styles.top}>
        <h1 id="page-title" className={styles.title}>{t("nav.schedule")}</h1>
        <Actions />
      </div>
      {children}
    </div>
  );
}

function Actions({ onAdd }: { onAdd?: (() => void) | undefined }) {
  return (
    <div className={styles.headerActions}>
      {onAdd !== undefined && (
        <button type="button" className={styles.round} onClick={onAdd} aria-label={t("course.add")}>
          <Icon name="plus" />
        </button>
      )}
      <Link to={SCHEDULE_SETTINGS_PATH} className={styles.round} aria-label={t("schedule.settings.open")}>
        <Icon name="settings" />
      </Link>
    </div>
  );
}

export type View = "week" | "day";

type Panel = CoursePanel | { kind: "weekLetter" } | undefined;

function ScheduleContent({ db }: { db: ReadyDatabase }) {
  const { state, retry } = useSchedule(db);
  const now = useNow();
  const today = useToday();
  const [params, setParams] = useSearchParams();
  const view: View = params.get("view") === "week" ? "week" : "day";
  // undefined : on suit la date du téléphone (minuit compris)
  const [chosen, setChosen] = useState<LocalDate>();
  const [panel, setPanel] = useState<Panel>();
  const toast = useToast();
  const touch = useRef<{ x: number; y: number }>(undefined);
  const pager = useRef<DayViewHandle>(null);
  const strip = useRef<HTMLDivElement>(null);

  if (state.status === "loading") return <Plain><LoadingState label={t("schedule.loading")} /></Plain>;
  if (state.status === "error") return <Plain><ErrorState message={t("schedule.error.load")} onRetry={retry} /></Plain>;

  const schedule: ScheduleData = state.data;
  const moment: Moment = { date: today, time: localTimeOf(now) };
  const date = chosen ?? today;
  const week = weekView(schedule.data, date);
  const shownDate = view === "day" ? dayInWeek(week, date) : date;
  const close = () => setPanel(undefined);
  const addCourse = schedule.year === undefined || schedule.subjects.length === 0 ? undefined : () => setPanel({ kind: "form", weekday: view === "day" ? weekdayOf(shownDate) : undefined });

  const setView = (next: View) => setParams(next === "week" ? { view: "week" } : {}, { replace: true });
  const goTo = (day: LocalDate) => setChosen(day === today ? undefined : day);
  const step = (direction: 1 | -1) => goTo(addDays(date, 7 * direction));
  const openDay = (day: LocalDate, index: number) => {
    if (view === "day") {
      pager.current?.goTo(index); // le défilement change ensuite le jour choisi (voir DayView)
      return;
    }
    goTo(day);
    setView("day");
  };

  // Vue semaine : un balayage horizontal change de semaine, comme les flèches
  const onTouchStart = (e: TouchEvent) => {
    const p = e.touches[0];
    touch.current = p === undefined ? undefined : { x: p.clientX, y: p.clientY };
  };
  const onTouchEnd = (e: TouchEvent) => {
    const start = touch.current;
    const p = e.changedTouches[0];
    touch.current = undefined;
    if (start === undefined || p === undefined) return;
    const dx = p.clientX - start.x;
    if (Math.abs(dx) >= SWIPE_MIN && Math.abs(dx) > Math.abs(p.clientY - start.y)) step(dx < 0 ? 1 : -1);
  };

  const allCourses = live(schedule.data, "courses");
  const hasCourses = schedule.year !== undefined && allCourses.some((c) => c.yearId === schedule.year?.id);

  /** Reprise après des vacances : l'élève confirme ou corrige la lettre (correction datée, annulable). */
  async function confirmResumption(monday: LocalDate, letter: WeekLetter) {
    let previous: WeekLetterSettings;
    try {
      previous = await setWeekLetter(db, monday, letter, "fromThisWeek");
    } catch (error) {
      toast.show(scheduleErrorMessage(error));
      return;
    }
    toast.show(t("weekLetter.resumption.done", { date: shortDate(monday), letter }), {
      action: {
        label: t("common.undo"),
        onAction: async () => {
          try {
            await restoreWeekLetters(db, previous);
          } catch (error) {
            toast.show(scheduleErrorMessage(error));
          }
        },
      },
    });
  }

  const notices = <Notices schedule={schedule} weekUncertain={week.uncertain} resumption={resumptionNotice(schedule.data, today, shownDate)} onWeekLetter={() => setPanel({ kind: "weekLetter" })} onResumption={confirmResumption} />;

  if (schedule.year === undefined) {
    return <Plain>{notices}<EmptyState title={t("schedule.noYear.title")} text={t("schedule.noYear.text")} action={<Link className={styles.textLink} to="/settings">{t("schedule.noYear.action")}</Link>} /></Plain>;
  }
  if (schedule.subjects.length === 0 && !hasCourses) {
    return <Plain>{notices}<EmptyState title={t("schedule.noSubjects.title")} text={t("schedule.noSubjects.text")} action={<Link className={styles.textLink} to="/subjects">{t("schedule.noSubjects.action")}</Link>} /></Plain>;
  }
  // Sans cours, il y a forcément des matières (sinon l'état « aucune matière ») : ajout possible
  const empty = hasCourses ? undefined : <EmptyState title={t("schedule.empty.title")} text={t("schedule.empty.text")} action={<Button onClick={addCourse}>{t("course.add")}</Button>} />;
  const openDetail = (item: ScheduledCourse, day: LocalDate) => setPanel({ kind: "detail", item, date: day });

  return (
    <>
      <div className={styles.head}>
        <h1 id="page-title" className={styles.srOnly}>{t("nav.schedule")}</h1>
        <div className={styles.top}>
          <div className={styles.topMain}>
            <div className={styles.segmented} data-view={view} role="group" aria-label={t("schedule.view.label")}>
              <i aria-hidden="true" />
              <button type="button" aria-pressed={view === "day"} onClick={() => setView("day")}>{t("schedule.view.day")}</button>
              <button type="button" aria-pressed={view === "week"} onClick={() => setView("week")}>{t("schedule.view.week")}</button>
            </div>
            {view === "week" && <WeekBadge letter={week.weekLetter} holiday={isHolidayWeek(schedule.data, week.monday)} onClick={() => setPanel({ kind: "weekLetter" })} />}
          </div>
          <Actions onAdd={addCourse} />
        </div>
        <div className={styles.titleRow}>
          <FittedTitle text={view === "week" ? weekRangeLabel(week) : longDate(shownDate)} />
          {view === "week" && (
            <>
              <button type="button" className={styles.round} onClick={() => step(-1)} aria-label={t("schedule.previousWeek")}><Icon name="chevron-left" /></button>
              <button type="button" className={styles.round} onClick={() => step(1)} aria-label={t("schedule.nextWeek")}><Icon name="chevron-right" /></button>
            </>
          )}
        </div>
      </div>
      <DayStrip ref={strip} days={week.days} today={today} selected={view === "day" ? shownDate : undefined} onOpen={openDay} />
      <div className={styles.stage}>
        {view === "week" ? (
          <div className={styles.weekPane} data-shrinks-bar="" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
            {notices}
            {week.days.every((d) => d.schedule.kind === "outsideYear") && <p className={styles.dayNote}>{t("schedule.outsideYearWeek")}</p>}
            {empty ?? <WeekGrid week={week} now={moment} teachers={schedule.allTeachers} onOpen={openDetail} />}
          </div>
        ) : (
          <DayView
            handle={pager}
            week={week}
            date={shownDate}
            now={moment}
            teachers={schedule.allTeachers}
            notices={notices}
            empty={empty}
            onSelectDay={goTo}
            onProgress={(position) => strip.current?.style.setProperty("--at", String(position))}
            onOpen={openDetail}
          />
        )}
      </div>

      {panel !== undefined && panel.kind !== "weekLetter" && <CoursePanels db={db} schedule={schedule} panel={panel} now={now} today={today} onChange={setPanel} />}
      {panel?.kind === "weekLetter" && <WeekLetterSheet db={db} date={shownDate} current={week.weekLetter} settings={schedule.data.settings} onClose={close} onSaved={close} />}
    </>
  );
}

function WeekBadge({ letter, holiday, onClick }: { letter: "A" | "B" | null; holiday: boolean; onClick: () => void }) {
  const [label, short] = holiday
    ? [t("schedule.week.holiday"), t("schedule.week.holiday")]
    : letter === null
      ? [t("schedule.week.unknown"), t("schedule.week.unknownShort")]
      : [t("schedule.week.letter", { letter }), t("schedule.week.letterShort", { letter })];
  return (
    <button type="button" className={styles.badge} onClick={onClick}>
      <span className={styles.srOnly}>{t("schedule.week.change", { label })}</span>
      <span aria-hidden="true">{short}</span>
    </button>
  );
}

/** Titre toujours sur une ligne : réduit s'il est plus large que sa place (texte agrandi, petit écran). */
function FittedTitle({ text }: { text: string }) {
  const box = useRef<HTMLHeadingElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const h = box.current as HTMLHeadingElement;
    const span = line.current as HTMLSpanElement;
    const fit = () => {
      const k = h.clientWidth / (span.offsetWidth || 1); // offsetWidth ignore la réduction déjà appliquée
      span.style.transform = k < 1 ? `scale(${k.toFixed(3)})` : "";
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(h);
    observer.observe(span);
    return () => observer.disconnect();
  }, [text]);
  return <h2 ref={box} className={styles.dateTitle}><span ref={line}>{text}</span></h2>;
}

interface DayStripProps {
  days: readonly WeekDay[];
  today: LocalDate;
  /** Jour affiché ; absent en vue semaine, où aujourd'hui est marqué. */
  selected: LocalDate | undefined;
  onOpen: (date: LocalDate, index: number) => void;
}

/** Jours de la semaine ; le fond noir suit le doigt (--at, voir DayView). */
const DayStrip = forwardRef<HTMLDivElement, DayStripProps>(function DayStrip({ days, today, selected, onOpen }, ref) {
  const marked = days.findIndex((d) => d.date === (selected ?? today));
  return (
    <div
      ref={ref}
      className={selected === undefined ? `${styles.strip} ${styles.stripWeek}` : styles.strip}
      style={{ "--n": days.length, ...(selected === undefined ? { "--at": marked } : {}) } as CSSProperties}
      role="group"
      aria-label={t("schedule.days")}
    >
      {marked >= 0 && <i className={styles.dot} aria-hidden="true" />}
      {days.map((d, i) => {
        const short = weekdayLabel(d.weekday, "medium");
        const number = Number(d.date.slice(8, 10));
        return (
          <button
            key={d.date}
            type="button"
            className={i === marked ? styles.marked : undefined}
            {...(selected === undefined ? {} : { "aria-pressed": i === marked })}
            {...(d.date === today ? { "aria-current": "date" as const } : {})}
            // Commence par le texte visible (WCAG 2.5.3, commande vocale), puis la date complète
            aria-label={`${short} ${String(number)} (${dayLabelOf(d.date)})`}
            onClick={() => onOpen(d.date, i)}
          >
            <small aria-hidden="true">{short}</small>
            <span aria-hidden="true">{number}</span>
          </button>
        );
      })}
    </div>
  );
});

interface NoticesProps {
  schedule: ScheduleData;
  weekUncertain: boolean;
  resumption: Resumption | undefined;
  onWeekLetter: () => void;
  onResumption: (monday: LocalDate, letter: WeekLetter) => Promise<void>;
}

function Notices({ schedule, weekUncertain, resumption, onWeekLetter, onResumption }: NoticesProps) {
  const unverified = schedule.slots.kind === "unverified";
  const [busy, setBusy] = useState(false);
  if (!weekUncertain && !unverified && resumption === undefined) return null;
  const answer = async (monday: LocalDate, letter: WeekLetter) => {
    setBusy(true);
    await onResumption(monday, letter);
    setBusy(false);
  };
  return (
    <ul className={styles.notices} aria-label={t("schedule.notices")}>
      {resumption !== undefined && (
        <li className={styles.notice}>
          <p>{t("weekLetter.resumption.text", { label: resumption.holiday.label, date: shortDate(resumption.monday), letter: resumption.letter })}</p>
          <div className={styles.inlineActions}>
            <Button variant="secondary" disabled={busy} onClick={() => void answer(resumption.monday, resumption.letter)}>{t("weekLetter.resumption.yes", { letter: resumption.letter })}</Button>
            <Button variant="secondary" disabled={busy} onClick={() => void answer(resumption.monday, otherLetter(resumption.letter))}>{t("weekLetter.resumption.no", { letter: otherLetter(resumption.letter) })}</Button>
          </div>
        </li>
      )}
      {weekUncertain && (
        <li className={styles.notice}>
          <p>{t("schedule.uncertain.text")}</p>
          <Button variant="secondary" onClick={onWeekLetter}>{t("schedule.uncertain.action")}</Button>
        </li>
      )}
      {unverified && (
        <li className={styles.notice}>
          <p>{t("schedule.slotsUnverified")}</p>
          <Link className={styles.textLink} to={SCHEDULE_SETTINGS_PATH}>{t("schedule.slotsUnverifiedAction")}</Link>
        </li>
      )}
    </ul>
  );
}
