/* =========================================================
   Vue semaine (maquette agendo/21-horaire.html, écran 1)

   Une colonne par jour, hauteur proportionnelle à la durée ; le jour
   actuel est mis en avant, la ligne rouge montre l'heure actuelle. Cours
   finis estompés, cours annulé barré avec une croix, cours déplacé en
   pointillés avec deux flèches (une légende dit ce que ces formes
   signifient), cours A/B d'une semaine inconnue marqué « ? ».

   Lisibilité et toucher (correctifs de l'étape 3) :
   - la hauteur d'un cours est TOUJOURS sa durée réelle (10 minutes = 11 px) ;
   - sa zone à toucher (le bouton) est agrandie à part, jusqu'à 44 px, dans
     l'espace libre autour du dessin (voir touch-zones.ts) : jamais de
     chevauchement, y compris entre cours rapprochés ou simultanés ;
   - le nom puis la salle sont dans le dessin quand il est assez haut (31 px,
     soit 29 minutes) ; sinon dans la zone, au-dessous du dessin (au-dessus s'il
     n'y a pas de place au-dessous), sur deux lignes ou une seule ;
   - la salle tient sur une ligne et ne prend jamais la place du nom ;
   - une colonne où des cours se chevauchent prend une largeur minimale par
     cours, et une semaine de plus de cinq jours donne la même largeur à chaque
     jour : la grille défile alors horizontalement, en-tête et colonne des
     heures comprises (même gabarit, donc colonnes toujours alignées).
   Chaque cours est un bouton dont le nom accessible dit tout (jour, heure,
   salle, enseignant, état).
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
import { touchZones, type LabelSide } from "./touch-zones";
import styles from "./Schedule.module.css";

/** Hauteur d'une heure dans la grille (pixels). */
const HOUR_HEIGHT = 64;

/** Diamètre de la pastille d'état (pixels, voir `.blockStatus`) : elle reste dans la zone à toucher, donc sur de l'espace libre. */
const STATUS_SIZE = 16;

/** Position du texte déporté : une ligne juste au-dessous du dessin, ou juste au-dessus s'il n'y a pas de place au-dessous. */
function outsideStyle(side: Exclude<LabelSide, "inside" | "none">, up: number, drawn: number, zoneHeight: number): CSSProperties {
  return side === "below" ? { top: `${Number((up + drawn + 1).toFixed(2))}px` } : { bottom: `${Number((zoneHeight - up + 1).toFixed(2))}px` };
}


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
  const px = (value: number) => `${Number(value.toFixed(2))}px`;
  const placedDays = week.days.map((d) => (d.schedule.kind === "outsideYear" ? [] : placeCourses(d.schedule.courses, bounds)));
  // Zones à toucher de chaque jour : le dessin garde la durée réelle, la zone est agrandie à part
  const zonesByDay = placedDays.map((placed) => touchZones(placed.map((p) => ({ top: p.top * height, height: p.height * height, left: p.lane / p.lanes, right: (p.lane + 1) / p.lanes })), height));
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
                    {(placedDays[dayIndex] as typeof placedDays[number]).map((p, index) => {
                      const timing = timingOf(d.date, p.item, now);
                      const room = roomOf(p.item);
                      const icon = statusIcon(p.item);
                      const zone = (zonesByDay[dayIndex] as typeof zonesByDay[number])[index] as typeof zonesByDay[number][number];
                      const drawn = p.height * height; // hauteur réelle du cours
                      const zoneHeight = drawn + zone.up + zone.down;
                      const classes = [styles.block, timing === "past" ? styles.past : "", statusClass(p.item)].filter(Boolean).join(" ");
                      const text = (
                        <>
                          <span className={styles.blockIcon} aria-hidden="true">{p.item.subject.icon}</span>
                          <b className={styles.blockName}>{subjectName(p.item.subject)}</b>
                          {/* Espaces : le texte lu à la suite reste « Mathématiques D305 B? » (nom accessible = texte visible) */}
                          {(room !== undefined || p.item.weekUncertain) && (
                            <span className={styles.blockMeta}>
                              {room !== undefined && <>{SPACE}<small className={styles.blockRoom}>{room}</small></>}
                              {p.item.weekUncertain && <>{SPACE}<span className={styles.blockFlag}>{uncertainFlag(p.item.course.week)}</span></>}
                            </span>
                          )}
                        </>
                      );
                      return (
                        <li
                          key={itemKey(p.item)}
                          className={styles.blockItem}
                          style={{ top: px(p.top * height - zone.up), height: px(zoneHeight), left: pct(p.lane / p.lanes), width: pct(1 / p.lanes), "--c": p.item.subject.color } as CSSProperties}
                        >
                          <button type="button" className={styles.zone} onClick={() => onOpen(p.item, d.date)} aria-label={blockLabel(subjectName(p.item.subject), d.date, p.item, teachers, timing)}>
                            {/* Dessin : durée réelle du cours (décalé de la hauteur ajoutée au-dessus de la zone) */}
                            <span className={classes} style={{ top: px(zone.up), height: px(drawn) }}>{zone.label === "inside" && <span className={styles.blockBody}>{text}</span>}</span>
                            {zone.label !== "inside" && zone.label !== "none" && (
                              <span
                                className={[styles.blockOutside, zone.lines === 2 ? styles.outsideTwo : "", icon === undefined ? "" : styles.outsideStatus, timing === "past" ? styles.past : "", p.item.status === "cancelled" ? styles.cancelled : ""].filter(Boolean).join(" ")}
                                style={outsideStyle(zone.label, zone.up, drawn, zoneHeight)}
                              >
                                {text}
                              </span>
                            )}
                          </button>
                          {icon !== undefined && (
                            <span
                              className={`${styles.blockStatus} ${icon === "close" ? styles.statusCancelled : styles.statusMoved}`}
                              style={{ top: px(Math.max(0, Math.min(zone.up - 5, zoneHeight - STATUS_SIZE))) }}
                              aria-hidden="true"
                            >
                              <Icon name={icon} />
                            </span>
                          )}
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
