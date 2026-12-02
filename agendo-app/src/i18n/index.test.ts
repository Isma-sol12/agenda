import { describe, expect, it } from "vitest";
import fr from "./locales/fr.json";
import { t } from "./index";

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
});
