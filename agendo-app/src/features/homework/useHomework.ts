/* =========================================================
   Données de l'onglet Devoirs, lues en direct (étape 3.4)

   Tout le jeu de données (lu en UNE transaction, validé), relu après
   chaque écriture validée, dans cet onglet ou un autre (useLiveData).
   Les groupes dépendent de la date du jour : ils sont calculés à
   l'affichage (passage de minuit compris), pas ici.
   ========================================================= */
import { useCallback } from "react";
import type { ReadyDatabase } from "../../db/open";
import { useLiveData } from "../../app/live";

export function useHomework(db: Pick<ReadyDatabase, "readDataset" | "subscribe">) {
  const load = useCallback(() => db.readDataset(), [db]);
  return useLiveData(db, load);
}
