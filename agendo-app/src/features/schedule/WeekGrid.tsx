/* =========================================================
   Vue semaine (maquette agendo/21-horaire.html, écran 1)

   Une colonne par jour, hauteur proportionnelle à la durée ; le jour
   actuel est mis en avant, la ligne rouge montre l'heure actuelle. Cours
   finis estompés, cours annulé barré avec une croix, cours déplacé en
   pointillés avec deux flèches (une légende dit ce que ces formes
   signifient), cours A/B d'une semaine inconnue marqué « ? ».

   Lisibilité (correctifs de l'étape 3) :
   - un cours de moins de 30 minutes est DESSINÉ sur 30 minutes (son horaire
     réel reste dit par son nom accessible et sa fiche) : toujours assez de
     place pour une ligne de nom et une ligne de salle ;
   - la salle tient sur une ligne et ne prend jamais la place du nom ;
   - une colonne où des cours se chevauchent prend une largeur minimale par
     cours, et une semaine de plus de cinq jours donne la même largeur à chaque
     jour : la grille défile alors horizontalement, en-tête et colonne des
     heures comprises (même gabarit, donc colonnes toujours alignées). Chaque cours est un bouton dont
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
import { blockLabel, COLUMN_GAP, HOURS_COLUMN, SPACE, gridBounds, gridMarks, itemKey, nowPosition, placeCourses, roomOf, shortDate, timingOf, uncertainFlag, weekColumns, weekdayLabel, type Moment, type WeekView } from "./schedule";
import { statusClass, statusIcon } from "./status-class";
import styles from "./Schedule.module.css";

/** Hauteur d'une heure dans la grille (pixels). */
const HOUR_HEIGHT = 64;
/** Durée minimale dessinée d'un cours (minutes) : 30 min = 32 px, de quoi lire le nom et la salle. */
const MIN_DRAWN_MINUTES = 30;

interface Props {
  week: WeekView;
  now: Moment;
  teachers: readonly Teacher[];
  onOpen: (item: ScheduledCourse, date: LocalDate) => void;
}

export function WeekGrid({ week, now, teachers, onOpen }: Props) {
  const bounds = gridBounds(week.days, MIN_DRAWN_MINUTES);
  const height = ((bounds.end - bounds.start) / 60) * HOUR_HEIGHT;
  const marks = gridMarks(week.days, bounds);
  const nowTop = week.days.some((d) => d.date === now.date) ? nowPosition(now.time, bounds) : undefined;
  const pct = (fraction: number) => `${(fraction * 100).toFixed(3)}%`;
  const placedDays = week.days.map((d) => (d.schedule.kind === "outsideYear" ? [] : placeCourses(d.schedule.courses, bounds, MIN_DRAWN_MINUTES)));
  const columns = weekColumns(placedDays.map((placed) => Math.max(1, ...placed.map((p) => p.lanes))));
  const gridStyle = { gridTemplateColumns: columns.template, columnGap: COLUMN_GAP } as CSSProperties;
  // Légende : seulement les formes présentes cette semaine
  const statuses = week.days.flatMap((d) => (d.schedule.kind === "outsideYear" ? [] : d.schedule.courses.map((item) => statusIcon(item)))).filter((x) => x !== undefined);
  const legend = [
    { icon: "close" as const, text: t("schedule.status.cancelled") },
    { icon: "swap" as const, text: t("schedule.status.moved") },
  ].filter((entry) => statuses.includes(entry.icon));

  return (
    <div className={styles.week}>
      {/* Un seul conteneur défile : l'en-tête, la colonne des heures et la grille bougent ensemble */}
      <div className={styles.weekScroll} data-hscroll="">
        <div className={styles.weekInner} style={{ minWidth: columns.minWidth }}>
          <div className={styles.weekHead} style={gridStyle} aria-hidden="true">
            <span className={styles.corner} />
            {week.days.map((d) => (
              <span key={d.date} className={d.date === now.date ? `${styles.dayHead} ${styles.today}` : styles.dayHead}>
                <small>{weekdayLabel(d.weekday)}</small>
                <b>{Number(d.date.slice(8, 10))}</b>
              </span>
            ))}
          </div>
          <div className={styles.weekBody} style={{ ...gridStyle, height }}>
            <div className={styles.hours} aria-hidden="true">
              {marks.map((m) => (
                <span key={m.label} style={{ top: pct(m.top) }}>{m.label}</span>
              ))}
              {nowTop !== undefined && <b className={styles.nowPill} style={{ top: pct(nowTop) }}>{formatShortTime(now.time)}</b>}
            </div>
            {week.days.map((d, dayIndex) => (
              <section key={d.date} className={styles.column} aria-label={`${weekdayLabel(d.weekday, "long")} ${shortDate(d.date)}`}>
                {d.schedule.kind === "holiday" && <p className={styles.columnNote}>{t("schedule.holidayShort")}</p>}
                {d.schedule.kind !== "outsideYear" && (
                  <ul className={styles.columnList}>
                    {(placedDays[dayIndex] as typeof placedDays[number]).map((p) => {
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
            {nowTop !== undefined && <div className={styles.nowLine} style={{ top: pct(nowTop), left: HOURS_COLUMN + COLUMN_GAP }} aria-hidden="true" />}
          </div>
        </div>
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
