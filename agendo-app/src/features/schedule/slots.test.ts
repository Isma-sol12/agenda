/* Plages horaires : source honnête (jamais « vérifié » sans vérification), générateur, saisie, cours ↔ plages */
import { describe, expect, it } from "vitest";
import { deleted, make } from "../../../tests/fixtures/domain";
import type { LocalTime } from "../../domain/schemas/common";
import type { LessonSlot } from "../../domain/schemas/student";
import { loadCatalog } from "../../profiles/catalog";
import { checkSlotRows, CUSTOM_SLOTS_KEY, generateSlots, slotBreaks, slotKeyOf, slotsMatching, slotSource, slotSourceText, slotSpanLabel, spanOf } from "./slots";

const catalog = loadCatalog();
const tm = (s: string) => s as LocalTime;
const slot = (name: string, start: string, end: string): LessonSlot => ({ name, start: tm(start), end: tm(end) });

describe("source des plages", () => {
  it("André-Chavanne : plages vérifiées du profil (11, de 8h15 à 17h45)", () => {
    const source = slotSource([], make.profile({ schoolKey: "andre-chavanne" }), catalog);
    expect(source.kind).toBe("verified");
    expect(source.slots).toHaveLength(11);
    expect(source.slots[0]).toEqual({ name: "H1", start: "08:15", end: "09:00" });
    expect(slotSourceText(source)).toBe("Plages horaires vérifiées de Collège et École de commerce André-Chavanne.");
  });

  it("profil non vérifié : proposé mais « à confirmer » ; incomplet : dit comme tel", () => {
    const voltaire = slotSource([], make.profile({ schoolKey: "voltaire" }), catalog);
    expect(voltaire.kind).toBe("unverified");
    expect(slotSourceText(voltaire)).toContain("données des années précédentes, à confirmer");
    const sismondi = slotSource([], make.profile({ schoolKey: "sismondi" }), catalog);
    expect(sismondi.kind).toBe("unverified");
    expect(slotSourceText(sismondi)).toContain("incomplètes et à confirmer");
  });

  it("aucune plage connue (établissement sans horaire, école saisie) : aucune n'est inventée", () => {
    for (const profile of [make.profile({ schoolKey: "calvin" }), make.profile({ schoolKey: undefined, customSchoolName: "Mon école", cantonKey: "other" }), undefined]) {
      const source = slotSource([], profile, catalog);
      expect(source).toEqual({ kind: "none", slots: [] });
      expect(slotSourceText(source)).toContain("saisis-les toi-même");
    }
  });

  it("établissement inconnu du catalogue : aucune plage", () => {
    expect(slotSource([], make.profile({ schoolKey: "ecole-disparue" }), catalog).kind).toBe("none");
  });

  it("plages de l'élève : prioritaires, la plus récente, celles de SON établissement seulement", () => {
    const old = make.lessonSlotSet({ schoolKey: "andre-chavanne", updatedAt: "2026-09-01T08:00:00.000Z" });
    const recent = make.lessonSlotSet({ schoolKey: "andre-chavanne", updatedAt: "2026-10-01T08:00:00.000Z", slots: [slot("H1", "07:50", "08:35")] });
    const other = make.lessonSlotSet({ schoolKey: "voltaire", updatedAt: "2026-11-01T08:00:00.000Z" });
    const trashed = deleted(make.lessonSlotSet({ schoolKey: "andre-chavanne", updatedAt: "2026-12-01T08:00:00.000Z" }));
    const source = slotSource([old, recent, other, trashed], make.profile({ schoolKey: "andre-chavanne" }), catalog);
    expect(source).toMatchObject({ kind: "saved", set: { id: recent.id } });
    expect(slotSourceText(source)).toBe("Tes plages horaires, enregistrées par toi.");
  });

  it("clé : établissement, sinon « custom »", () => {
    expect(slotKeyOf(make.profile({ schoolKey: "voltaire" }))).toBe("voltaire");
    expect(slotKeyOf(undefined)).toBe(CUSTOM_SLOTS_KEY);
  });
});

describe("générateur", () => {
  it("plages régulières H1…Hn", () => {
    const result = generateSlots({ first: "8h15", duration: "45", gap: "5", count: "3" });
    expect(result).toEqual({ ok: true, slots: [slot("H1", "08:15", "09:00"), slot("H2", "09:05", "09:50"), slot("H3", "09:55", "10:40")] });
  });

  it.each([
    [{ first: "8h75", duration: "45", gap: "5", count: "3" }, "Heure de la première plage"],
    [{ first: "8h15", duration: "4", gap: "5", count: "3" }, "Durée"],
    [{ first: "8h15", duration: "x", gap: "5", count: "3" }, "Durée"],
    [{ first: "8h15", duration: "45", gap: "121", count: "3" }, "Entre 2 plages"],
    [{ first: "8h15", duration: "45", gap: "5", count: "0" }, "Nombre de plages : entre 1 et 30"],
    [{ first: "8h15", duration: "45", gap: "5", count: "31" }, "Nombre de plages"],
    [{ first: "22h00", duration: "60", gap: "0", count: "2" }, "minuit"],
  ])("refus clair : %j", (values, message) => {
    const result = generateSlots(values);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toContain(message);
  });
});

describe("saisie plage par plage", () => {
  it("triées dans l'ordre de la journée et renommées H1…Hn", () => {
    expect(checkSlotRows([{ start: "10h10", end: "10h55" }, { start: "8:15", end: "9:00" }])).toEqual({ ok: true, slots: [slot("H1", "08:15", "09:00"), slot("H2", "10:10", "10:55")] });
  });

  it.each([
    [[], "au moins une plage"],
    [Array.from({ length: 31 }, () => ({ start: "8h00", end: "8h45" })), "entre 1 et 30"],
    [[{ start: "8h", end: "" }], "Plage 1 : heure incomplète"],
    [[{ start: "9h", end: "8h" }], "Plage 1 : la fin doit être après le début"],
    [[{ start: "8h", end: "9h" }, { start: "8h30", end: "9h30" }], "Les plages 1 et 2 se chevauchent"],
  ])("refus : %j", (rows, message) => {
    const result = checkSlotRows(rows);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toContain(message);
  });

  it("pauses de 10 minutes ou plus entre deux plages", () => {
    expect(slotBreaks([slot("H1", "08:15", "09:00"), slot("H2", "09:05", "09:50"), slot("H3", "10:10", "10:55")])).toEqual([{ after: 1, minutes: 20 }]);
  });
});

describe("cours ↔ plages", () => {
  const slots = [slot("H1", "08:15", "09:00"), slot("H2", "09:05", "09:50"), slot("H3", "10:10", "10:55")];

  it("de H1 à H2 : 8h15–9h50", () => {
    expect(spanOf(slots, "H1", "H2")).toEqual({ start: "08:15", end: "09:50", slotNames: ["H1", "H2"] });
    expect(spanOf(slots, "H2", "H1")).toBeUndefined();
    expect(spanOf(slots, "H9", "H9")).toBeUndefined();
  });

  it("horaire qui tombe exactement sur des plages ; sinon aucune", () => {
    expect(slotsMatching(slots, tm("09:05"), tm("10:55"))).toEqual(["H2", "H3"]);
    expect(slotsMatching(slots, tm("09:00"), tm("10:55"))).toBeUndefined();
    expect(slotsMatching(slots, tm("10:10"), tm("09:50"))).toBeUndefined();
    expect(slotSpanLabel(["H3", "H4"])).toBe("H3–H4");
    expect(slotSpanLabel(["H5"])).toBe("H5");
  });
});
