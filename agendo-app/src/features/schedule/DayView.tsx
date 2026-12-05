/* =========================================================
   Vue jour (maquette agendo/21-horaire.html, écran 2)

   Bande des jours de la semaine, puis les cours du jour détaillés
   (heure, salle, enseignant, état), les pauses et la ligne
   « maintenant ». Heure, salle et enseignant sont présentés de la même
   façon qu'en fiche (icône + texte). Vacances, jour hors de l'année scolaire et jour sans
   cours sont dits clairement.
   ========================================================= */
import { Fragment, type CSSProperties } from "react";
import type { LocalDate } from "../../domain/schemas/common";
import type { Teacher } from "../../domain/schemas/subject";
import { formatShortTime, formatTimeRange } from "../../domain/display-time";
import { isAbsent, type ScheduledCourse } from "../../services/queries/schedule";
import { t } from "../../i18n";
import { Icon } from "../../ui/components/Icon";
import { subjectName } from "../subjects/subjects";
import { courseBadges, courseLabel, SPACE, dayEntries, itemKey, roomOf, shortDate, teacherOf, timingOf, weekdayLabel, type DayEntry, type Moment, type WeekView } from "./schedule";
import { statusClass, statusIcon } from "./status-class";
import styles from "./Schedule.module.css";

interface Props {
  week: WeekView;
  date: LocalDate;
  now: Moment;
  teachers: readonly Teacher[];
  onSelectDay: (date: LocalDate) => void;
  onOpen: (item: ScheduledCourse) => void;
}

const dayNumber = (date: LocalDate) => Number(date.slice(8, 10));

/**
 * « Lu 30 (lundi 30 nov.) » : commence par le texte visible du bouton (WCAG 2.5.3,
 * commande vocale « Lu 30 »), suivi de la date complète pour les lecteurs d'écran.
 */
function stripLabel(weekday: number, date: LocalDate): string {
  return `${weekdayLabel(weekday)} ${dayNumber(date)} (${dayTitle(weekday, date)})`;
}

export function DayView({ week, date, now, teachers, onSelectDay, onOpen }: Props) {
  const day = week.days.find((d) => d.date === date) as WeekView["days"][number];
  return (
    <>
      <div className={styles.strip} role="group" aria-label={t("schedule.days")}>
        {week.days.map((d) => (
          <button
            key={d.date}
            type="button"
            className={d.date === now.date ? `${styles.stripDay} ${styles.today}` : styles.stripDay}
            aria-pressed={d.date === date}
            aria-label={stripLabel(d.weekday, d.date)}
            {...(d.date === now.date ? { "aria-current": "date" as const } : {})}
            onClick={() => onSelectDay(d.date)}
          >
            <small aria-hidden="true">{weekdayLabel(d.weekday)}</small>
            {SPACE}
            <b aria-hidden="true">{dayNumber(d.date)}</b>
          </button>
        ))}
      </div>

      <h2 className={styles.dayTitle}>{dayTitle(day.weekday, date)}</h2>
      {day.schedule.kind === "outsideYear" && <p className={styles.dayNote}>{t("schedule.outsideYear")}</p>}
      {day.schedule.kind === "holiday" && (
        <p className={styles.dayNote}>{t("schedule.holiday", { label: day.schedule.holidays.map((h) => h.label).join(", ") })}</p>
      )}
      {day.schedule.kind === "school" && day.schedule.courses.length === 0 && <p className={styles.dayNote}>{t("schedule.noCourse")}</p>}
      {day.schedule.kind !== "outsideYear" && day.schedule.courses.length > 0 && (
        <ol className={styles.dayList}>
          {withNow(dayEntries(day.schedule.courses), date, now).map((entry) => {
            if (entry.kind === "now") {
              return (
                <li key="now" className={styles.nowMarker}>
                  <span>{t("schedule.now", { time: formatShortTime(now.time) })}</span>
                </li>
              );
            }
            if (entry.kind === "break") {
              return (
                <li key={`break-${entry.start}`} className={styles.breakItem}>
                  <Icon name="coffee" />
                  <span>{t("schedule.break", { minutes: entry.minutes })}</span>
                </li>
              );
            }
            const item = entry.item;
            const timing = timingOf(date, item, now);
            const badges = courseBadges(item, timing);
            const icon = statusIcon(item);
            const room = roomOf(item);
            const teacher = teacherOf(item, teachers);
            const classes = [styles.dayCard, timing === "past" ? styles.past : "", statusClass(item), timing === "current" && !isAbsent(item) ? styles.current : ""].filter(Boolean).join(" ");
            return (
              <li key={itemKey(item)} style={{ "--c": item.subject.color } as CSSProperties}>
                <button type="button" className={classes} onClick={() => onOpen(item)} aria-label={courseLabel(subjectName(item.subject), date, item, teachers, timing)}>
                  <span className={styles.dayIcon} aria-hidden="true">{item.subject.icon}</span>
                  <span className={styles.dayText}>
                    <b className={styles.dayName}>{subjectName(item.subject)}</b>
                    {SPACE}
                    <small className={styles.dayInfo}>
                      <span><Icon name="clock" />{formatTimeRange(item.start, item.end)}</span>
                      {room !== undefined && <>{SPACE}<span><Icon name="pin" />{room}</span></>}
                      {teacher !== undefined && <>{SPACE}<span><Icon name="person" />{teacher}</span></>}
                    </small>
                  </span>
                  {badges.length > 0 && (
                    <span className={styles.badges}>
                      {badges.map((b, index) => (
                        <Fragment key={b}>
                          {SPACE}
                          {/* Le premier badge d'un cours annulé ou déplacé dit cet état : une forme l'accompagne */}
                          <span className={styles.pill}>{index === 0 && icon !== undefined && <Icon name={icon} />}{b}</span>
                        </Fragment>
                      ))}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}

/** « lundi 30 nov. » */
function dayTitle(weekday: number, date: LocalDate): string {
  return `${weekdayLabel(weekday, "long")} ${shortDate(date)}`;
}

type Entry = DayEntry | { kind: "now" };

/** Ligne « maintenant » aujourd'hui, entre deux cours (un cours en cours porte déjà l'étiquette). */
function withNow(entries: DayEntry[], date: LocalDate, now: Moment): Entry[] {
  if (date !== now.date) return entries;
  const courses = entries.flatMap((e) => (e.kind === "course" ? [e.item] : []));
  if (courses.some((c) => !isAbsent(c) && timingOf(date, c, now) === "current")) return entries;
  const index = entries.findIndex((e) => (e.kind === "course" ? e.item.start : e.start) > now.time);
  const at = index < 0 ? entries.length : index;
  return [...entries.slice(0, at), { kind: "now" }, ...entries.slice(at)];
}
