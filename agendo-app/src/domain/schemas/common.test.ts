/* Tests des types de base : chaque schéma accepte le bon format et refuse tout le reste */
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import {
  CentiSchema,
  ColorSchema,
  IconSchema,
  IdSchema,
  LocalDateSchema,
  LocalTimeSchema,
  MAX_CENTI,
  TimestampSchema,
  WeekPatternSchema,
  isValidIcon,
  isValidLocalDate,
  isValidTimestamp,
} from "./common";

const ok = (schema: { safeParse: (v: unknown) => { success: boolean } }, v: unknown) => schema.safeParse(v).success;

describe("IdSchema", () => {
  it("accepte un UUID v4 en minuscules", () => {
    expect(ok(IdSchema, "3f0c1f5e-8a4b-4c2d-9e7f-0a1b2c3d4e5f")).toBe(true);
    expect(ok(IdSchema, crypto.randomUUID())).toBe(true);
  });
  it.each([
    ["vide", ""],
    ["majuscules", "3F0C1F5E-8A4B-4C2D-9E7F-0A1B2C3D4E5F"],
    ["version 1", "3f0c1f5e-8a4b-1c2d-9e7f-0a1b2c3d4e5f"],
    ["variante invalide", "3f0c1f5e-8a4b-4c2d-7e7f-0a1b2c3d4e5f"],
    ["ancien format de l'app racine", "1733150000000abc"],
    ["espaces", " 3f0c1f5e-8a4b-4c2d-9e7f-0a1b2c3d4e5f"],
    ["HTML", "<script>alert(1)</script>"],
  ])("refuse : %s", (_, v) => expect(ok(IdSchema, v)).toBe(false));
  it("refuse ce qui n'est pas une chaîne", () => {
    for (const v of [null, undefined, 42, {}, []]) expect(ok(IdSchema, v)).toBe(false);
  });
});

describe("LocalDateSchema", () => {
  it.each(["2026-12-04", "2024-02-29", "2000-02-29", "1900-01-01", "2199-12-31"])("accepte %s", (v) =>
    expect(ok(LocalDateSchema, v)).toBe(true),
  );
  it.each([
    "2026-02-30", // n'existe pas
    "2025-02-29", // année non bissextile
    "1900-02-29", // 1900 n'est pas bissextile
    "2026-13-01",
    "2026-00-10",
    "2026-01-00",
    "2026-1-5",
    "26-01-05",
    "2026/01/05",
    "2026-01-05T00:00",
    " 2026-01-05",
    "1899-12-31", // hors bornes
    "2200-01-01",
    "",
  ])("refuse %s", (v) => expect(ok(LocalDateSchema, v)).toBe(false));
  it("refuse un objet Date", () => expect(ok(LocalDateSchema, new Date())).toBe(false));
  it("propriété : toute date produite par le calendrier est acceptée", () => {
    fc.assert(
      fc.property(fc.date({ min: new Date("1900-01-01T00:00:00Z"), max: new Date("2199-12-31T00:00:00Z"), noInvalidDate: true }), (d) =>
        isValidLocalDate(d.toISOString().slice(0, 10)),
      ),
    );
  });
});

describe("LocalTimeSchema", () => {
  it.each(["00:00", "08:00", "12:59", "23:59"])("accepte %s", (v) => expect(ok(LocalTimeSchema, v)).toBe(true));
  it.each(["24:00", "23:60", "8:00", "08:0", "08h00", "08:00:00", "", "-1:00", "ab:cd"])("refuse %s", (v) =>
    expect(ok(LocalTimeSchema, v)).toBe(false),
  );
});

describe("TimestampSchema", () => {
  it("accepte la forme exacte de toISOString", () => {
    expect(isValidTimestamp("2026-12-02T14:05:00.000Z")).toBe(true);
    expect(isValidTimestamp(new Date().toISOString())).toBe(true);
  });
  it.each([
    "2026-12-02T14:05:00Z", // sans millisecondes
    "2026-12-02T14:05:00.000+01:00", // pas en UTC
    "2026-12-02 14:05:00.000Z",
    "2026-02-30T10:00:00.000Z", // date impossible
    "2026-12-02T25:00:00.000Z", // heure impossible
    "2026-12-02T23:60:00.000Z",
    "1899-12-31T10:00:00.000Z", // hors bornes
    "",
  ])("refuse %s", (v) => expect(ok(TimestampSchema, v)).toBe(false));
});

describe("CentiSchema", () => {
  it.each([0, 1, 450, 600, MAX_CENTI])("accepte %d", (v) => expect(ok(CentiSchema, v)).toBe(true));
  it.each([-1, 4.5, 450.0001, MAX_CENTI + 1, Number.NaN, Number.POSITIVE_INFINITY, "450", null])("refuse %s", (v) =>
    expect(ok(CentiSchema, v)).toBe(false),
  );
});

describe("ColorSchema", () => {
  it.each(["#7c5cff", "#7C5CFF", "#000000", "#ffffff"])("accepte %s", (v) => expect(ok(ColorSchema, v)).toBe(true));
  it.each([
    "#fff", // format court
    "7c5cff",
    "#7c5cff00", // avec transparence
    "#12345g",
    "red",
    "rgb(0,0,0)",
    "var(--violet)",
    // Fichiers piégés de l'audit (faille S1) : injection de CSS ou de HTML par la couleur
    "#000000;background:url(https://evil.example/x)",
    'red" onmouseover="alert(1)',
    "#000000</style><script>alert(1)</script>",
    "",
  ])("refuse %s", (v) => expect(ok(ColorSchema, v)).toBe(false));
});

describe("IconSchema", () => {
  it.each([
    ["simple", "📚"],
    ["avec sélecteur", "✏️"],
    ["teinte de peau", "👍🏽"],
    ["séquence ZWJ", "👩‍🔬"],
    ["famille", "👨‍👩‍👧‍👦"],
    ["drapeau", "🇨🇭"],
    ["drapeau à balises", "🏴󠁧󠁢󠁥󠁮󠁧󠁿"],
    ["touche", "1️⃣"],
  ])("accepte un émoji : %s", (_, v) => expect(isValidIcon(v)).toBe(true));
  it.each([
    ["vide", ""],
    ["deux émojis", "📚📚"],
    ["émoji et texte", "📚a"],
    ["lettre", "a"],
    ["chiffre seul", "1"],
    ["dièse seul", "#"],
    ["sélecteur seul", "\uFE0F"],
    ["ZWJ seul", "\u200D"],
    ["espace", " "],
    ["émoji et espace", "📚 "],
    ["retour à la ligne", "📚\n"],
    ["trop long", "👍🏽".repeat(1) + "\u200D👍🏽".repeat(8)],
    // Fichiers piégés de l'audit (faille S1) : HTML dans l'icône d'une matière
    ["HTML img", '<img src=x onerror="alert(1)">'],
    ["HTML script", "<script>alert(1)</script>"],
    ["émoji suivi de HTML", "📚<b>"],
    ["guillemet", '"'],
  ])("refuse : %s", (_, v) => expect(ok(IconSchema, v)).toBe(false));
  it("refuse ce qui n'est pas une chaîne", () => expect(ok(IconSchema, 128218)).toBe(false));
  it("propriété : aucune chaîne contenant < > \" ' & n'est acceptée", () => {
    fc.assert(
      fc.property(fc.string({ unit: "grapheme", maxLength: 6 }), fc.constantFrom("<", ">", '"', "'", "&"), (s, bad) =>
        !isValidIcon(s + bad) && !isValidIcon(bad + s),
      ),
    );
  });
});

describe("WeekPatternSchema", () => {
  it("accepte AB, A et B uniquement", () => {
    for (const v of ["AB", "A", "B"]) expect(ok(WeekPatternSchema, v)).toBe(true);
    for (const v of ["", "a", "BA", "C", null]) expect(ok(WeekPatternSchema, v)).toBe(false);
  });
});
