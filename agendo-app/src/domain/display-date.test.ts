/* Dates au format suisse JJ.MM.AAAA : seul l'affichage change, la base garde AAAA-MM-JJ ; jamais d'inversion jour/mois */
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { fromDayNumber, toDayNumber } from "./dates";
import type { LocalDate } from "./schemas/common";
import { dateFieldText, dateFieldValue, formatDisplayDate, formatDisplayInstant, formatDisplayTime, parseDisplayDate } from "./display-date";

const d = (s: string) => s as LocalDate;

describe("affichage JJ.MM.AAAA", () => {
  it("jour, puis mois, puis année, avec des zéros", () => {
    expect(formatDisplayDate(d("2026-08-24"))).toBe("24.08.2026");
    expect(formatDisplayDate(d("2027-03-05"))).toBe("05.03.2027");
    expect(formatDisplayDate(d("2027-12-01"))).toBe("01.12.2027");
  });
});

describe("saisie : toujours jour d'abord", () => {
  it("formats acceptés → date de la base (AAAA-MM-JJ)", () => {
    for (const text of ["24.08.2026", "24.8.2026", "24/08/2026", "24-08-2026", "24,08,2026", "24 08 2026", "24082026", "  24.08.2026 "]) {
      expect(parseDisplayDate(text), text).toBe("2026-08-24");
    }
    expect(parseDisplayDate("5.3.2027")).toBe("2027-03-05");
  });

  it("anti-inversion : 05.03.2027 est le 5 mars, jamais le 3 mai", () => {
    expect(parseDisplayDate("05.03.2027")).toBe("2027-03-05");
    expect(parseDisplayDate("03.05.2027")).toBe("2027-05-03");
    expect(parseDisplayDate("12.01.2027")).toBe("2027-01-12");
    expect(parseDisplayDate("01.12.2027")).toBe("2027-12-01");
  });

  it("une date à l'américaine (mois d'abord) impossible en Suisse est refusée, jamais retournée", () => {
    expect(parseDisplayDate("08.24.2026")).toBeUndefined(); // 24e mois
    expect(parseDisplayDate("01.13.2027")).toBeUndefined();
    expect(parseDisplayDate("08/24/2026")).toBeUndefined();
  });

  it("dates impossibles ou incomplètes refusées (jamais corrigées en silence)", () => {
    for (const text of ["31.02.2027", "29.02.2027", "00.05.2027", "32.01.2027", "24.00.2026", "24.08.26", "24.08", "", "abc", "24.08.2026x", "2026-08-24x", "240826"]) {
      expect(parseDisplayDate(text), text).toBeUndefined();
    }
    expect(parseDisplayDate("29.02.2028")).toBe("2028-02-29");
  });

  it("aller-retour exact pour chaque jour de 1990 à 2100 (aucune inversion possible)", () => {
    const first = toDayNumber(d("1990-01-01"));
    const last = toDayNumber(d("2100-12-31"));
    fc.assert(
      fc.property(fc.integer({ min: first, max: last }), (n) => {
        const date = fromDayNumber(n);
        const text = formatDisplayDate(date);
        expect(text.slice(0, 2)).toBe(date.slice(8, 10));
        expect(text.slice(3, 5)).toBe(date.slice(5, 7));
        expect(parseDisplayDate(text)).toBe(date);
        expect(parseDisplayDate(text.replaceAll(".", ""))).toBe(date);
      }),
      { numRuns: 2000 },
    );
  });
});

describe("valeur d'un champ de formulaire", () => {
  it("date complète → AAAA-MM-JJ ; saisie en cours → texte gardé", () => {
    expect(dateFieldValue("24.08.2026")).toBe("2026-08-24");
    expect(dateFieldValue("24.08.20")).toBe("24.08.20");
    expect(dateFieldValue("")).toBe("");
  });
  it("affichage : date de la base en JJ.MM.AAAA, texte en cours tel quel", () => {
    expect(dateFieldText("2026-08-24")).toBe("24.08.2026");
    expect(dateFieldText("24.08.20")).toBe("24.08.20");
    expect(dateFieldText("")).toBe("");
  });
});

describe("date et heure d'un horodatage (heure de l'appareil)", () => {
  it("JJ.MM.AAAA et HH:MM, jour avant mois", () => {
    const instant = new Date(2027, 2, 5, 7, 4);
    expect(formatDisplayTime(instant)).toBe("07:04");
    expect(formatDisplayInstant(instant.toISOString())).toEqual({ date: "05.03.2027", time: "07:04" });
    expect(formatDisplayInstant(new Date(2026, 11, 24, 23, 59).toISOString())).toEqual({ date: "24.12.2026", time: "23:59" });
  });
});
