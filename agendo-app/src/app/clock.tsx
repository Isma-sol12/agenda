/* =========================================================
   Heure courante pour l'interface (lot 3.0)

   - Une seule horloge pour toute l'app, mise à jour au début de chaque
     minute : « cours en cours », « aujourd'hui » et « en retard » changent
     ensemble, sans recharger la page (minuit compris).
   - Au retour dans l'app (iPhone : l'app reprend après avoir dormi en
     arrière-plan), l'heure est relue immédiatement.
   - Les tests fournissent leur propre horloge (now) : aucune date réelle.
   - Les requêtes métier restent pures : elles reçoivent cette date.
   ========================================================= */
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { localDateOf } from "../domain/dates";
import type { LocalDate } from "../domain/schemas/common";

const MINUTE_MS = 60_000;

const ClockContext = createContext<Date | undefined>(undefined);

const systemNow = () => new Date();

export function ClockProvider({ now = systemNow, children }: { now?: () => Date; children: ReactNode }) {
  const [current, setCurrent] = useState(now);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      const date = now();
      setCurrent(date);
      // Prochain début de minute (+ 50 ms de marge contre un réveil légèrement en avance)
      timer = setTimeout(tick, MINUTE_MS - (date.getTime() % MINUTE_MS) + 50);
    };
    const wake = () => {
      if (document.visibilityState !== "visible") return;
      clearTimeout(timer);
      tick();
    };
    tick();
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("focus", wake);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("focus", wake);
    };
  }, [now]);

  return <ClockContext.Provider value={current}>{children}</ClockContext.Provider>;
}

/** Instant courant (à la minute près). */
export function useNow(): Date {
  const now = useContext(ClockContext);
  if (now === undefined) throw new Error("useNow() doit être utilisé dans <ClockProvider>");
  return now;
}

/** Date du jour sur cet appareil (AAAA-MM-JJ, fuseau de l'appareil). */
export function useToday(): LocalDate {
  // Une chaîne : même valeur toute la journée, donc pas de nouvelle lecture à chaque minute
  return localDateOf(useNow());
}
