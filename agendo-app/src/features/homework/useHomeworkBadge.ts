/* =========================================================
   Pastille de l'onglet Devoirs (étape 3.4)

   Nombre de devoirs NON terminés en retard ou à rendre aujourd'hui,
   chacun compté une seule fois (badgeCount). Relu après chaque écriture
   (dans cet onglet ou un autre) et recalculé à minuit (date du jour de
   l'horloge commune). 0 tant que la base n'est pas prête ou en cas
   d'erreur de lecture : la pastille n'invente jamais un nombre.
   ========================================================= */
import { useCallback } from "react";
import { useDatabase } from "../../app/database";
import { useToday } from "../../app/clock";
import { useLiveData } from "../../app/live";
import type { ReadyDatabase } from "../../db/open";
import { emptyDataset } from "../../domain/dataset";
import { badgeCount } from "./homework";

/** Base fictive tant que la vraie n'est pas prête : aucune lecture, aucun abonnement. */
const NOT_READY: Pick<ReadyDatabase, "readDataset" | "subscribe"> = {
  readDataset: () => Promise.resolve(emptyDataset()),
  subscribe: () => () => undefined,
};

export function useHomeworkBadge(): number {
  const state = useDatabase();
  const db = state.status === "ready" ? state : NOT_READY;
  const today = useToday();
  const load = useCallback(() => db.readDataset(), [db]);
  const { state: live } = useLiveData(db, load);
  return live.status === "ready" ? badgeCount(live.data, today) : 0;
}
