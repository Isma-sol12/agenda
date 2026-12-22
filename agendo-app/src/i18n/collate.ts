/* =========================================================
   Tri des noms pour l'affichage (matières, devoirs, établissements) :
   suit la langue active, sans tenir compte des accents ni de la casse,
   et lit les nombres comme des nombres (« 2 » avant « 10 »).
   Les dates, heures et identifiants se trient avec compareText (utils).
   ========================================================= */
import { getLanguage } from "./index";

const collators = new Map<string, Intl.Collator>();

export function compareNames(a: string, b: string): number {
  const language = getLanguage();
  let collator = collators.get(language);
  if (collator === undefined) {
    collator = new Intl.Collator(language, { sensitivity: "base", numeric: true });
    collators.set(language, collator);
  }
  return collator.compare(a, b);
}
