/* Classe d'affichage d'un cours selon son état ce jour-là (vues jour et semaine). */
import type { ScheduledCourse } from "../../services/queries/schedule";
import type { IconName } from "../../ui/components/Icon";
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

/**
 * Forme qui accompagne l'état d'un cours (jamais la couleur seule) : croix pour un cours annulé,
 * deux flèches pour un cours déplacé (ici, même jour ou vers un autre jour).
 */
export function statusIcon(item: Pick<ScheduledCourse, "status">): IconName | undefined {
  switch (item.status) {
    case "cancelled":
      return "close";
    case "moved":
    case "movedAway":
    case "movedHere":
      return "swap";
    default:
      return undefined;
  }
}
