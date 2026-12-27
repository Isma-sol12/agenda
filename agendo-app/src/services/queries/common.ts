/* =========================================================
   Outils communs aux requêtes métier

   Les requêtes sont des fonctions PURES sur un jeu de données déjà
   validé (ReadyDatabase.readDataset()). Elles ne lisent jamais
   l'horloge : la date et l'heure sont toujours passées en paramètre.
   ========================================================= */
import type { CollectionName, CollectionTypes, Dataset } from "../../domain/dataset";
import type { Id, LocalDate } from "../../domain/schemas/common";
import type { AcademicYear } from "../../domain/schemas/academic";
import { isLive } from "../../domain/schemas/sync";
import { isDateInRange } from "../../domain/dates";

/** Enregistrements actifs (non supprimés) d'une collection. */
export function live<K extends CollectionName>(data: Dataset, name: K): Array<CollectionTypes[K]> {
  return (data[name] as Array<CollectionTypes[K]>).filter(isLive);
}

/** Index par identifiant des enregistrements actifs. */
export function liveById<K extends CollectionName>(data: Dataset, name: K): Map<Id, CollectionTypes[K]> {
  return new Map(live(data, name).map((r) => [(r as { id: Id }).id, r]));
}

/** Année scolaire active qui contient la date (les années ne se chevauchent pas). */
export function yearContaining(data: Dataset, date: LocalDate): AcademicYear | undefined {
  return live(data, "years").find((y) => isDateInRange(date, y));
}

export { compareText } from "../../utils/compare";
