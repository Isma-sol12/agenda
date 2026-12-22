/* =========================================================
   Socle de traduction (lot 1), langue active (lot 4, étape 4.1).
   Le français est la langue de référence : le type des clés en est déduit,
   donc une clé inconnue est une erreur de compilation.
   Un fichier `locales/<code>.json` suffit à ajouter une langue : il est
   trouvé tout seul. Une langue sans fichier n'est jamais activée.
   Les traductions elles-mêmes et le choix de la langue dans Réglages
   viendront après les écrans (étapes 4.4 et 4.5).
   ========================================================= */
import type { Language } from "../domain/schemas/settings";
import fr from "./locales/fr.json";

export type TranslationKey = keyof typeof fr;
type Dictionary = Record<TranslationKey, string>;

const files = import.meta.glob<Partial<Dictionary>>("./locales/*.json", { eager: true, import: "default" });
const dictionaries: Record<string, Partial<Dictionary>> = Object.fromEntries(
  Object.entries(files).map(([path, dictionary]) => [path.slice("./locales/".length, -".json".length), dictionary]),
);

let active: Language = "fr";

/** Langue réellement utilisée (toujours une langue dont le dictionnaire existe). */
export function getLanguage(): Language {
  return active;
}

/** Active une langue si son dictionnaire existe, sinon garde le français ; `<html lang>` dit la vérité. */
export function setLanguage(language: Language): void {
  active = language in dictionaries ? language : "fr";
  document.documentElement.lang = active;
}

/** Traduit une clé ; les variables s'écrivent {nom} dans le texte. Repli : français. */
export function t(key: TranslationKey, values: Record<string, string | number> = {}, locale: string = active): string {
  const text = dictionaries[locale]?.[key] ?? fr[key];
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in values ? String(values[name]) : match,
  );
}

/** Vrai si la clé existe (pour les clés construites à partir des données, ex. une matière du catalogue). */
export function isTranslationKey(key: string): key is TranslationKey {
  return Object.prototype.hasOwnProperty.call(fr, key);
}
