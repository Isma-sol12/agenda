/* =========================================================
   Vue jour (Horaire validé, décembre 2026)

   Les jours de la semaine côte à côte : on glisse de l'un à l'autre. Le
   cours en cours (sinon le prochain) est une grande carte de la couleur
   de sa matière, puis « Ensuite » et « Déjà passé ».
   - Le jour choisi SUIT le défilement : toucher un jour fait défiler, et
     c'est le défilement qui change le jour (jamais les deux à la fois).
   - Les jours hors de l'écran sont inertes et cachés des lecteurs d'écran.
   ========================================================= */
import { useImperativeHandle, useLayoutEffect, useRef, type CSSProperties, type ReactNode, type Ref } from "react";
import { formatShortTime } from "../../domain/display-time";
import type { LocalDate } from "../../domain/schemas/common";
import type { Teacher } from "../../domain/schemas/subject";
import { isAbsent, type ScheduledCourse } from "../../services/queries/schedule";
import { t } from "../../i18n";
import { subjectName } from "../subjects/subjects";
import { courseBadges, courseLabel, coursesOf, dayLabelOf, itemKey, roomOf, splitDay, timingOf, type Moment, type WeekDay, type WeekView } from "./schedule";
import { SubjectIcon } from "./SubjectIcon";
import { softColor } from "./subject-color";
import styles from "./Schedule.module.css";

export interface DayViewHandle {
  /** Fait défiler jusqu'au jour (rang dans la semaine). */
  goTo: (index: number) => void;
}

interface Props {
  handle: Ref<DayViewHandle>;
  week: WeekView;
  date: LocalDate;
  now: Moment;
  teachers: readonly Teacher[];
  /** Avertissements, montrés en haut de chaque jour (ils défilent avec les cours). */
  notices: ReactNode;
  /** Remplace les cours tant que l'horaire est vide. */
  empty: ReactNode;
  onSelectDay: (date: LocalDate) => void;
  /** Position du défilement, en jours (1,5 = entre le deuxième et le troisième). */
  onProgress: (position: number) => void;
  onOpen: (item: ScheduledCourse, date: LocalDate) => void;
}

export function DayView({ handle, week, date, now, teachers, notices, empty, onSelectDay, onProgress, onOpen }: Props) {
  const pager = useRef<HTMLDivElement>(null);
  const index = week.days.findIndex((d) => d.date === date);
  /** Jour où en est le défilement : s'aligner dessus l'arrêterait en route quand le téléphone est lent. */
  const scrolledTo = useRef(-1);

  const position = () => {
    const el = pager.current as HTMLDivElement;
    return Math.max(0, Math.min(week.days.length - 1, el.scrollLeft / (el.clientWidth || 1)));
  };

  useImperativeHandle(handle, () => ({
    goTo: (i) => {
      const el = pager.current as HTMLDivElement;
      el.scrollTo({ left: i * el.clientWidth }); // glissé animé en CSS, sauf « réduire les animations »
    },
  }));

  // Jour changé sans défilement (ouverture, minuit, autre semaine) ou écran tourné : on s'aligne sans animation
  useLayoutEffect(() => {
    const el = pager.current as HTMLDivElement;
    let aligned = scrolledTo.current === index ? el.clientWidth : -1; // largeur pour laquelle le jour est en place
    const align = () => {
      if (el.clientWidth !== aligned && Math.round(position()) !== index) el.scrollTo({ left: index * el.clientWidth, behavior: "instant" });
      aligned = el.clientWidth;
      onProgress(position());
    };
    align();
    const observer = new ResizeObserver(align);
    observer.observe(el);
    return () => observer.disconnect();
    // `position` et `onProgress` ne lisent que des références
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, week.monday, week.days.length]);

  function onScroll() {
    const at = position();
    onProgress(at);
    const next = Math.round(at);
    scrolledTo.current = next;
    if (next === index) return;
    ((pager.current as HTMLDivElement).children[next] as HTMLElement).scrollTop = 0;
    onSelectDay((week.days[next] as WeekDay).date);
  }

  return (
    <div className={styles.pager} ref={pager} onScroll={onScroll}>
      {week.days.map((day, i) => (
        <section key={day.date} className={styles.day} aria-label={dayLabelOf(day.date)} data-shrinks-bar="" {...(i === index ? {} : { "aria-hidden": true, inert: "" })}>
          {notices}
          {empty ?? <DayCourses day={day} now={now} teachers={teachers} onOpen={onOpen} />}
        </section>
      ))}
    </div>
  );
}

function DayCourses({ day, now, teachers, onOpen }: { day: WeekDay } & Pick<Props, "now" | "teachers" | "onOpen">) {
  const courses = coursesOf(day.schedule);
  const { first, next, done } = splitDay(courses, day.date, now);
  const row = (item: ScheduledCourse) => <CourseRow key={itemKey(item)} item={item} date={day.date} now={now} teachers={teachers} onOpen={onOpen} />;
  return (
    <>
      {day.schedule.kind === "outsideYear" && <p className={styles.dayNote}>{t("schedule.outsideYear")}</p>}
      {day.schedule.kind === "holiday" && <p className={styles.dayNote}>{t("schedule.holiday", { label: day.schedule.holidays.map((h) => h.label).join(", ") })}</p>}
      {day.schedule.kind === "school" && courses.length === 0 && <p className={styles.dayNote}>{t("schedule.noCourse")}</p>}
      {first !== undefined && <BigCourse item={first} date={day.date} now={now} teachers={teachers} onOpen={onOpen} />}
      {next.length > 0 && (
        <>
          <h3 className={styles.groupTitle}>{t("schedule.next")}</h3>
          <ol className={styles.courses}>{next.map(row)}</ol>
        </>
      )}
      {done.length > 0 && (
        <>
          {/* Journée finie : la liste parle d'elle-même */}
          {first !== undefined && <h3 className={styles.groupTitle}>{t("schedule.done")}</h3>}
          <ol className={styles.courses}>{done.map(row)}</ol>
        </>
      )}
    </>
  );
}

interface CourseProps extends Pick<Props, "now" | "teachers" | "onOpen"> {
  item: ScheduledCourse;
  date: LocalDate;
}

/** « Salle B204 », mais « Aula », « Atelier 3 » tels quels : on ne préfixe que les simples numéros. */
function roomText(room: string): string {
  return /^\S*\d\S*$/.test(room) ? t("schedule.roomNamed", { room }) : room;
}

export function BigCourse({ item, date, now, teachers, onOpen }: CourseProps) {
  const timing = timingOf(date, item, now);
  const name = subjectName(item.subject);
  const room = roomOf(item);
  // « En cours » est déjà dit par « jusqu'à … »
  const states = courseBadges(item, "upcoming");
  return (
    <button type="button" className={styles.big} style={{ "--c": softColor(item.subject.color) } as CSSProperties} onClick={() => onOpen(item, date)}>
      <span className={styles.srOnly}>{courseLabel(name, date, item, teachers, timing)}</span>
      <SubjectIcon icon={item.subject.icon} />
      <BigName name={name} />
      {states.length > 0 && <small className={styles.bigState} aria-hidden="true">{states.join(", ")}</small>}
      <span className={styles.bigFoot} aria-hidden="true">
        <span>{room !== undefined && roomText(room)}</span>
        <span>{timing === "current" ? t("schedule.until", { time: formatShortTime(item.end) }) : formatShortTime(item.start)}</span>
      </span>
    </button>
  );
}

/** Taille normale du nom sur la grande carte (pixels, voir .bigName). */
const BIG_NAME = 40;

/** Un mot n'est jamais coupé : le nom rapetisse jusqu'à ce que son mot le plus long tienne. */
function BigName({ name }: { name: string }) {
  const text = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = text.current as HTMLElement;
    const card = el.parentElement as HTMLElement;
    const fit = () => {
      el.style.fontSize = "";
      const k = el.clientWidth / el.scrollWidth;
      if (k < 1) el.style.fontSize = `${String(BIG_NAME * k * 0.98)}px`;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(card); // écran tourné
    observer.observe(el.firstElementChild as HTMLElement); // texte agrandi, police chargée après coup
    return () => observer.disconnect();
  }, [name]);
  return <b ref={text} className={styles.bigName} aria-hidden="true"><span>{name}</span></b>;
}

export function CourseRow({ item, date, now, teachers, onOpen }: CourseProps) {
  const timing = timingOf(date, item, now);
  const name = subjectName(item.subject);
  const quiet = timing === "past" || isAbsent(item);
  return (
    <li style={{ "--c": softColor(item.subject.color) } as CSSProperties}>
      <button type="button" className={quiet ? `${styles.course} ${styles.quiet}` : styles.course} onClick={() => onOpen(item, date)}>
        <span className={styles.srOnly}>{courseLabel(name, date, item, teachers, timing)}</span>
        <span className={styles.tile} aria-hidden="true"><SubjectIcon icon={item.subject.icon} /></span>
        <span className={styles.courseText} aria-hidden="true">
          {isAbsent(item) ? <s>{name}</s> : <b>{name}</b>}
          <small>{[formatShortTime(item.start), ...courseBadges(item, timing)].join(", ")}</small>
        </span>
        <span className={styles.courseRoom} aria-hidden="true">{roomOf(item)}</span>
      </button>
    </li>
  );
}
