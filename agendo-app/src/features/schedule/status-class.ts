/* Classe d'affichage d'un cours selon son état ce jour-là (vues jour et semaine). */
import type { ScheduledCourse } from "../../services/queries/schedule";
import styles from "./Schedule.module.css";

/** Annulé : barré ; parti un autre jour : estompé, en pointillés ; déplacé (ici ou même jour) : bord en pointillés. */
export function statusClass(item: Pick<ScheduledCourse, "status">): string {
  switch (item.status) {
    case "cancelled":
      return styles.cancelled as string;
    case "movedAway":
      return styles.away as string;
    case "moved":
    case "movedHere":
      return styles.moved as string;
    default:
      return "";
  }
}
