import { afterEach, describe, expect, it } from "vitest";
import fr from "./locales/fr.json";
import { getLanguage, isTranslationKey, setLanguage, t } from "./index";
import { LanguageSchema } from "../domain/schemas/settings";
import { loadCatalog } from "../profiles/catalog";

const mockupFr = JSON.parse(Object.values(import.meta.glob("../../../agendo/langues/fr.json", { eager: true, query: "?raw", import: "default" }))[0] as string) as Record<string, string>;

describe("i18n (socle)", () => {
  it("renvoie le texte français d'une clé", () => {
    expect(t("nav.today")).toBe("Aujourd'hui");
  });
  it("remplace les variables connues", () => {
    expect(t("app.version", { version: "0.1.0" })).toBe("Version 0.1.0");
  });
  it("laisse visible une variable non fournie (plutôt que d'afficher « undefined »)", () => {
    expect(t("app.version")).toBe("Version {version}");
  });
  it("se replie sur le français pour une langue inconnue", () => {
    expect(t("nav.grades", {}, "xx")).toBe("Moyennes");
  });
  it("n'a aucune valeur vide", () => {
    for (const [key, value] of Object.entries(fr)) expect(value.trim(), key).not.toBe("");
  });
  it("isTranslationKey : clés existantes seulement (aucune clé héritée de l'objet)", () => {
    expect(isTranslationKey("nav.today")).toBe(true);
    expect(isTranslationKey("subject.catalog.inconnue")).toBe(false);
    expect(isTranslationKey("toString")).toBe(false);
    expect(isTranslationKey("__proto__")).toBe(false);
  });
});

describe("noms des matières du catalogue", () => {
  it("chaque matière proposée par un type d'école a un nom", () => {
    const keys = new Set([...loadCatalog().schoolTypes.values()].flatMap((type) => [...type.subjects, ...type.options].map((s) => s.key)));
    for (const key of keys) expect(isTranslationKey(`subject.catalog.${key}`), key).toBe(true);
  });
  it("noms identiques aux fichiers de langues validés (agendo/langues/fr.json)", () => {
    const names = Object.entries(fr).filter(([k]) => k.startsWith("subject.catalog."));
    expect(names).toHaveLength(22);
    for (const [key, value] of names) expect(value, key).toBe(mockupFr[`matiere.${key.slice("subject.catalog.".length)}`]);
  });
});

const localeFiles = import.meta.glob<Record<string, string>>("./locales/*.json", { eager: true, import: "default" });

const variablesOf = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");

/** Écarts d'un dictionnaire avec la référence française : clés manquantes ou en trop, variables différentes, textes vides. */
function dictionaryIssues(reference: Record<string, string>, candidate: Record<string, string>): string[] {
  const issues: string[] = [];
  for (const [key, source] of Object.entries(reference)) {
    const text = candidate[key];
    if (text === undefined) issues.push(`manquante : ${key}`);
    else if (text.trim() === "") issues.push(`vide : ${key}`);
    else if (variablesOf(text) !== variablesOf(source)) issues.push(`variables : ${key}`);
  }
  for (const key of Object.keys(candidate)) if (!Object.hasOwn(reference, key)) issues.push(`en trop : ${key}`);
  return issues;
}

describe("parité des langues", () => {
  it.each(Object.entries(localeFiles))("%s : langue connue, mêmes clés et mêmes variables que le français, aucun texte vide", (path, dictionary) => {
    const code = path.slice("./locales/".length, -".json".length);
    expect(LanguageSchema.options as readonly string[], `langue inconnue : ${code}`).toContain(code);
    expect(dictionaryIssues(fr, dictionary)).toEqual([]);
  });

  it("le contrôle repère une clé manquante, une clé en trop, une variable renommée et un texte vide", () => {
    const reference = { a: "Bonjour {name}", b: "Salut" };
    expect(dictionaryIssues(reference, { a: "Hello {name}", b: "Hi" })).toEqual([]);
    expect(dictionaryIssues(reference, { a: "Hello {name}" })).toEqual(["manquante : b"]);
    expect(dictionaryIssues(reference, { a: "Hello {name}", b: "Hi", c: "Extra" })).toEqual(["en trop : c"]);
    expect(dictionaryIssues(reference, { a: "Hello {nom}", b: "Hi" })).toEqual(["variables : a"]);
    expect(dictionaryIssues(reference, { a: "Hello {name}", b: "  " })).toEqual(["vide : b"]);
  });
});

describe("langue active", () => {
  afterEach(() => setLanguage("fr"));

  it("français au départ, et <html lang> le dit", () => {
    expect(getLanguage()).toBe("fr");
    setLanguage("fr");
    expect(document.documentElement.lang).toBe("fr");
  });
  it("une langue sans dictionnaire n'est pas activée : le français reste affiché et déclaré", () => {
    setLanguage("de");
    expect(getLanguage()).toBe("fr");
    expect(document.documentElement.lang).toBe("fr");
    expect(t("nav.today")).toBe("Aujourd'hui");
  });
  it("une langue passée à t() l'emporte sur la langue active (repli français si elle n'a pas de texte)", () => {
    expect(t("nav.today", {}, "fr")).toBe("Aujourd'hui");
    expect(t("nav.today", {}, "de")).toBe("Aujourd'hui");
  });
});
