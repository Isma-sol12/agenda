import { describe, expect, it } from "vitest";
import fr from "./locales/fr.json";
import { isTranslationKey, t } from "./index";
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
