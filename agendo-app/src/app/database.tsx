/* =========================================================
   Accès de l'interface à la base locale

   La base est ouverte UNE fois, au démarrage (main.tsx), hors du rendu
   React : le mode strict ne peut pas l'ouvrir deux fois. Les écrans la
   lisent avec useDatabase() : « loading », « ready » (dépôts validés)
   ou « rescue » (mode secours : rien n'est écrit, export brut proposé).
   L'interface ne parle jamais à Dexie : seulement aux dépôts.
   ========================================================= */
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { OpenResult } from "../db/open";

export type DatabaseState = { status: "loading" } | OpenResult;

const DatabaseContext = createContext<DatabaseState | undefined>(undefined);

/** Fournit l'état de la base ; `opening` est la promesse d'ouverture (jamais rejetée : voir openAgendoDatabase). */
export function DatabaseProvider({ opening, children }: { opening: Promise<OpenResult>; children: ReactNode }) {
  const [state, setState] = useState<DatabaseState>({ status: "loading" });
  useEffect(() => {
    let active = true;
    void opening.then((result) => {
      if (active) setState(result);
    });
    return () => {
      active = false;
    };
  }, [opening]);
  return <DatabaseContext.Provider value={state}>{children}</DatabaseContext.Provider>;
}

export function useDatabase(): DatabaseState {
  const state = useContext(DatabaseContext);
  if (state === undefined) throw new Error("useDatabase() doit être utilisé dans <DatabaseProvider>");
  return state;
}
