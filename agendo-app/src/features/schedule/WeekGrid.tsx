/* =========================================================
   Vue semaine (Horaire validé, décembre 2026)

   Une colonne par jour, des cases égales dans l'ordre des cours : matin en
   haut, après-midi alignée en bas. Chaque case dit la matière et l'heure de
   début ; aujourd'hui est en couleur pleine et entouré, les autres jours en
   teinte claire.
   - Cours à la même heure (semaine A/B inconnue, option…) : ils partagent
     la case, chacun avec son bouton.
   - Annulé ou parti un autre jour : barré, sans fond, et le mot est écrit.
   - Noms entiers tant qu'ils restent lisibles, sinon abrégés partout : la
     taille est mesurée, car le téléphone peut agrandir le texte.
   Chaque cours est un bouton dont le nom accessible dit tout (jour, heure,
   salle, enseignant, état) et commence par le nom affiché (« Maths »),
   pour la commande vocale.
   ========================================================= */
import { useLayoutEffect, useRef, type CSSProperties } from "react";
import type { LocalDate } from "../../domain/schemas/common";
import type { Teacher } from "../../domain/schemas/subject";
import { formatShortTime } from "../../domain/display-time";
import { isAbsent, type ScheduledCourse } from "../../services/queries/schedule";
import { t } from "../../i18n";
import { cellName } from "./course-name";
import { blockLabel, coursesOf, dayCells, dayLabelOf, itemKey, timingOf, uncertainFlag, type Moment, type WeekView } from "./schedule";
import { softColor } from "./subject-color";
import styles from "./Schedule.module.css";

interface Props {
  week: WeekView;
  now: Moment;
  teachers: readonly Teacher[];
  onOpen: (item: ScheduledCourse, date: LocalDate) => void;
}

/** Taille normale d'un nom et plus petite taille acceptée avant d'abréger (pixels). */
const NAME_SIZE = 15;
const NAME_MIN = 12;
/** Hauteur maximale d'une case (pixels) : au-delà, la grille laisse du vide en bas au lieu de s'étirer. */
const ROW_MAX = 92;
/** Marge gauche + droite d'une case (pixels, voir .cell). */
const CELL_PADDING = 8;

/** Une seule taille pour toute la grille : la plus grande où chaque nom tient sur sa ligne. */
export function fitNames(grid: HTMLElement): void {
  const names = [...grid.querySelectorAll<HTMLElement>("[data-fit]")];
  const setSize = (size: number) => grid.style.setProperty("--name", `${size.toFixed(2)}px`);
  const ratio = () => Math.min(1, ...names.map((n) => ((n.parentElement as HTMLElement).clientWidth - CELL_PADDING) / (n.offsetWidth || 1)));
  delete grid.dataset.abbr;
  setSize(NAME_SIZE);
  let k = ratio();
  if (k * NAME_SIZE < NAME_MIN) {
    grid.dataset.abbr = "";
    k = ratio();
  }
  if (k < 1) setSize(NAME_SIZE * k * 0.98);
}

export function WeekGrid({ week, now, teachers, onOpen }: Props) {
  const grid = useRef<HTMLDivElement>(null);
  const today = week.days.findIndex((d) => d.date === now.date);
  const days = week.days.map((d) => {
    const cells = dayCells(coursesOf(d.schedule));
    // Vacances avec un cours déplacé ici : le mot « Vacances » prend la première case
    const noted = d.schedule.kind === "holiday" && coursesOf(d.schedule).length > 0 ? 1 : 0;
    return { ...d, ...cells, noted };
  });
  const morning = Math.max(1, ...days.map((d) => d.morning.length + d.noted));
  const afternoon = Math.max(1, ...days.map((d) => d.afternoon.length));
  // Cases en plus prises par des cours simultanés, le jour où il y en a le plus
  const extra = Math.max(...days.map((d) => coursesOf(d.schedule).length - d.morning.length - d.afternoon.length));

  useLayoutEffect(() => {
    const el = grid.current as HTMLDivElement;
    fitNames(el);
    const observer = new ResizeObserver(() => fitNames(el));
    observer.observe(el);
    const name = el.querySelector("[data-fit]");
    if (name !== null) observer.observe(name); // texte agrandi, police chargée après coup
    return () => observer.disconnect();
  }, [week]);

  const course = (item: ScheduledCourse, date: LocalDate, isToday: boolean) => {
    const name = cellName(item.subject);
    const absent = isAbsent(item);
    const Name = absent ? "s" : "b";
    const word = item.status === "cancelled" ? t("schedule.cell.cancelled") : item.status === "scheduled" ? undefined : t("schedule.cell.moved");
    return (
      <button
        key={itemKey(item)}
        type="button"
        className={[styles.cell, isToday ? styles.full : "", absent ? styles.absent : ""].filter(Boolean).join(" ")}
        style={{ "--c": softColor(item.subject.color) } as CSSProperties}
        onClick={() => onOpen(item, date)}
      >
        <span className={styles.srOnly}>{blockLabel(name.text, date, item, teachers, timingOf(date, item, now))}</span>
        <Name className={name.wrap ? `${styles.cellName} ${styles.wrap}` : styles.cellName} aria-hidden="true" {...(name.wrap ? {} : { "data-fit": "" })}>
          <span className={styles.whole}>{name.text}</span>
          <span className={styles.abbr}>{name.abbr}</span>
        </Name>
        {!absent && <small aria-hidden="true">{formatShortTime(item.start)}{item.weekUncertain && ` ${uncertainFlag(item.course.week)}`}</small>}
        {word !== undefined && <small aria-hidden="true">{word}</small>}
      </button>
    );
  };

  return (
    <div
      ref={grid}
      className={styles.grid}
      style={{ gridTemplateColumns: `repeat(${week.days.length}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${morning}, minmax(auto, 1fr)) 8px repeat(${afternoon}, minmax(auto, 1fr))`, maxHeight: (morning + afternoon + extra) * ROW_MAX }}
    >
      {days.map((d, column) => {
        const isToday = column === today;
        // Un trait fin sépare les jours, sauf autour d'aujourd'hui (déjà entouré)
        const line = column > 0 && !isToday && (today < 0 || column !== today + 1);
        const cell = (items: ScheduledCourse[], row: number) => (
          <li key={itemKey(items[0] as ScheduledCourse)} className={styles.slot} style={{ gridRow: row }}>
            {items.map((item) => course(item, d.date, isToday))}
          </li>
        );
        return (
          <section key={d.date} className={[styles.column, isToday ? styles.ring : "", line ? styles.line : ""].filter(Boolean).join(" ")} aria-label={dayLabelOf(d.date)}>
            {d.schedule.kind === "holiday" && <p className={styles.columnNote} style={{ gridRow: d.noted === 1 ? "1" : "1 / -1" }}>{t("schedule.holidayShort")}</p>}
            <ul className={styles.columnList}>
              {d.morning.map((items, i) => cell(items, i + 1 + d.noted))}
              {d.afternoon.map((items, i) => cell(items, morning + 2 + i))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
