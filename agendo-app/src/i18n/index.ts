/* =========================================================
   Socle de traduction (lot 1).
   Le français est la langue de référence : le type des clés en est déduit,
   donc une clé inconnue est une erreur de compilation.
   Les 5 autres langues, les pluriels et le changement de langue
   arrivent au lot 4.
   ========================================================= */
import fr from "./locales/fr.json";

export type TranslationKey = keyof typeof fr;
type Dictionary = Record<TranslationKey, string>;

const dictionaries: Record<string, Partial<Dictionary>> = { fr };

/** Traduit une clé ; les variables s'écrivent {nom} dans le texte. Repli : français. */
export function t(key: TranslationKey, values: Record<string, string | number> = {}, locale = "fr"): string {
  const text = dictionaries[locale]?.[key] ?? fr[key];
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in values ? String(values[name]) : match,
  );
}

/** Vrai si la clé existe (pour les clés construites à partir des données, ex. une matière du catalogue). */
export function isTranslationKey(key: string): key is TranslationKey {
  return Object.prototype.hasOwnProperty.call(fr, key);
}
