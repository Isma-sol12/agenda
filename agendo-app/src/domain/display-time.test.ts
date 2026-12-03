/* Heures affichées « 8h15 » et saisies sur 24 heures (étape 3.3) */
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { formatShortTime, formatTimeRange, parseDisplayTime, timeFieldText, timeFieldValue } from "./display-time";
import { fromMinutes, parseLocalTime } from "./times";

const t = parseLocalTime;

describe("affichage", () => {
  it("« 08:15 » → « 8h15 », « 13:05 » → « 13h05 », minuit « 0h00 »", () => {
    expect(formatShortTime(t("08:15"))).toBe("8h15");
    expect(formatShortTime(t("13:05"))).toBe("13h05");
    expect(formatShortTime(t("00:00"))).toBe("0h00");
    expect(formatTimeRange(t("08:15"), t("09:50"))).toBe("8h15–9h50");
  });
});

describe("saisie", () => {
  it.each([
    ["8h15", "08:15"],
    ["8H15", "08:15"],
    ["8:15", "08:15"],
    ["08.15", "08:15"],
    ["8,15", "08:15"],
    ["8 h 15", "08:15"],
    ["815", "08:15"],
    ["0815", "08:15"],
    ["13h30", "13:30"],
    ["8h", "08:00"],
    ["23:59", "23:59"],
    ["0h00", "00:00"],
  ])("« %s » → %s", (text, expected) => {
    expect(parseDisplayTime(text)).toBe(expected);
  });

  it.each(["", "8", "81", "24h00", "8h60", "8h5", "8:15 PM", "abc", "12345", "1h015"])("« %s » refusé, jamais corrigé", (text) => {
    expect(parseDisplayTime(text)).toBeUndefined();
  });

  it("aller-retour exact affichage → saisie pour toutes les minutes de la journée", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1439 }), (m) => {
        const time = fromMinutes(m);
        expect(parseDisplayTime(formatShortTime(time))).toBe(time);
      }),
    );
  });

  it("valeur de formulaire : l'heure dès qu'elle est valide, sinon le texte ; texte du champ", () => {
    expect(timeFieldValue("10h10")).toBe("10:10");
    expect(timeFieldValue("10h1")).toBe("10h1");
    expect(timeFieldText("10:10")).toBe("10h10");
    expect(timeFieldText("10h1")).toBe("10h1");
    expect(timeFieldText("")).toBe("");
  });
});
