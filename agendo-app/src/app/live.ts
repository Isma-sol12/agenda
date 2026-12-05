/* =========================================================
   Données « vivantes » pour un écran (lot 3.0)

   useLiveData(db, load) lit les données, puis les relit après chaque
   écriture validée (dans cet onglet ou un autre) : l'écran affiche
   toujours ce qui est réellement enregistré, sans relecture manuelle.
   - Seule la DERNIÈRE lecture lancée est affichée (une lecture lente plus
     ancienne ne remplace jamais une plus récente).
   - Pendant une relecture, les données déjà affichées restent visibles.
   - Rien n'est mis à jour après la fermeture de l'écran.
   - `load` doit être stable (useCallback) : le changer relance la lecture.
   ========================================================= */
import { useCallback, useEffect, useRef, useState } from "react";
import type { ReadyDatabase } from "../db/open";

export type LiveState<T> = { status: "loading" } | { status: "error"; error: unknown } | { status: "ready"; data: T };

export function useLiveData<T>(db: Pick<ReadyDatabase, "subscribe">, load: () => Promise<T>): { state: LiveState<T>; retry: () => void } {
  const [state, setState] = useState<LiveState<T>>({ status: "loading" });
  const latest = useRef(0);
  const active = useRef(true);

  const run = useCallback(async () => {
    latest.current += 1;
    const id = latest.current;
    try {
      const data = await load();
      if (active.current && id === latest.current) setState({ status: "ready", data });
    } catch (error) {
      if (active.current && id === latest.current) setState({ status: "error", error });
    }
  }, [load]);

  useEffect(() => {
    active.current = true;
    void run();
    const unsubscribe = db.subscribe(() => void run());
    return () => {
      active.current = false;
      unsubscribe();
    };
  }, [db, run]);

  const retry = useCallback(() => {
    setState({ status: "loading" });
    void run();
  }, [run]);

  return { state, retry };
}
