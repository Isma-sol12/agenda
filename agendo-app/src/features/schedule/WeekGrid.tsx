/* =========================================================
   Vue semaine (maquette agendo/21-horaire.html, écran 1)

   Une colonne par jour, hauteur proportionnelle à la durée ; le jour
   actuel est mis en avant, la ligne rouge montre l'heure actuelle. Cours
   finis estompés, cours annulé barré avec une croix, cours déplacé en
   pointillés avec deux flèches (une légende dit ce que ces formes
   signifient), cours A/B d'une semaine inconnue marqué « ? ». Les blocs
   courts gardent le nom et la salle (le décor passe après). Chaque cours est un bouton dont
   le nom accessible dit tout (jour, heure, salle, enseignant, état).
   ========================================================= */
import type { CSSProperties } from "react";
import type { LocalDate } from "../../domain/schemas/common";
import type { Teacher } from "../../domain/schemas/subject";
import { formatShortTime } from "../../domain/display-time";
import type { ScheduledCourse } from "../../services/queries/schedule";
import { t } from "../../i18n";
import { Icon } from "../../ui/components/Icon";
import { subjectName } from "../subjects/subjects";
import { blockLabel, SPACE, gridBounds, gridMarks, itemKey, nowPosition, placeCourses, roomOf, shortDate, timingOf, uncertainFlag, weekdayLabel, type Moment, type WeekView } from "./schedule";
import { statusClass, statusIcon } from "./status-class";
import styles from "./Schedule.module.css";

/** Hauteur d'une heure dans la grille (pixels). */
const HOUR_HEIGHT = 64;

interface Props {
  week: WeekView;
  now: Moment;
  teachers: readonly Teacher[];
  onOpen: (item: ScheduledCourse, date: LocalDate) => void;
}

export function WeekGrid({ week, now, teachers, onOpen }: Props) {
  const bounds = gridBounds(week.days);
  const height = ((bounds.end - bounds.start) / 60) * HOUR_HEIGHT;
  const marks = gridMarks(week.days, bounds);
  const nowTop = week.days.some((d) => d.date === now.date) ? nowPosition(now.time, bounds) : undefined;
  const pct = (fraction: number) => `${(fraction * 100).toFixed(3)}%`;
  // Légende : seulement les formes présentes cette semaine
  const statuses = week.days.flatMap((d) => (d.schedule.kind === "outsideYear" ? [] : d.schedule.courses.map((item) => statusIcon(item)))).filter((x) => x !== undefined);
  const legend = [
    { icon: "close" as const, text: t("schedule.status.cancelled") },
    { icon: "swap" as const, text: t("schedule.status.moved") },
  ].filter((entry) => statuses.includes(entry.icon));

  return (
    <div className={styles.week} style={{ "--days": week.days.length } as CSSProperties}>
      <div className={styles.weekHead} aria-hidden="true">
        <span />
        {week.days.map((d) => (
          <span key={d.date} className={d.date === now.date ? `${styles.dayHead} ${styles.today}` : styles.dayHead}>
            <small>{weekdayLabel(d.weekday)}</small>
            <b>{Number(d.date.slice(8, 10))}</b>
          </span>
        ))}
      </div>
      <div className={styles.weekBody} style={{ height }}>
        <div className={styles.hours} aria-hidden="true">
          {marks.map((m) => (
            <span key={m.label} style={{ top: pct(m.top) }}>{m.label}</span>
          ))}
        </div>
        {week.days.map((d) => (
          <section key={d.date} className={styles.column} aria-label={`${weekdayLabel(d.weekday, "long")} ${shortDate(d.date)}`}>
            {d.schedule.kind === "holiday" && <p className={styles.columnNote}>{t("schedule.holidayShort")}</p>}
            {d.schedule.kind !== "outsideYear" && (
              <ul className={styles.columnList}>
                {placeCourses(d.schedule.courses, bounds).map((p) => {
                  const timing = timingOf(d.date, p.item, now);
                  const room = roomOf(p.item);
                  const icon = statusIcon(p.item);
                  const classes = [styles.block, timing === "past" ? styles.past : "", statusClass(p.item)].filter(Boolean).join(" ");
                  return (
                    <li
                      key={itemKey(p.item)}
                      className={styles.blockItem}
                      style={{ top: pct(p.top), height: pct(p.height), left: pct(p.lane / p.lanes), width: pct(1 / p.lanes), "--c": p.item.subject.color } as CSSProperties}
                    >
                      <button type="button" className={classes} onClick={() => onOpen(p.item, d.date)} aria-label={blockLabel(subjectName(p.item.subject), d.date, p.item, teachers, timing)}>
                        <span className={styles.blockIcon} aria-hidden="true">{p.item.subject.icon}</span>
                        <b className={styles.blockName}>{subjectName(p.item.subject)}</b>
                        {/* Espaces : le texte lu à la suite reste « Mathématiques D305 B? » (nom accessible = texte visible) */}
                        {(room !== undefined || p.item.weekUncertain) && (
                          <span className={styles.blockMeta}>
                            {room !== undefined && <>{SPACE}<small className={styles.blockRoom}>{room}</small></>}
                            {p.item.weekUncertain && <>{SPACE}<span className={styles.blockFlag}>{uncertainFlag(p.item.course.week)}</span></>}
                          </span>
                        )}
                      </button>
                      {icon !== undefined && <span className={`${styles.blockStatus} ${icon === "close" ? styles.statusCancelled : styles.statusMoved}`} aria-hidden="true"><Icon name={icon} /></span>}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ))}
        {nowTop !== undefined && (
          <div className={styles.nowLine} style={{ top: pct(nowTop) }} aria-hidden="true">
            <span>{formatShortTime(now.time)}</span>
          </div>
        )}
      </div>
      {legend.length > 0 && (
        <ul className={styles.legend}>
          {legend.map((entry) => (
            <li key={entry.icon}>
              <Icon name={entry.icon} />
              {entry.text}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
