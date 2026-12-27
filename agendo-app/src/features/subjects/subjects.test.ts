/* Tests de la logique de l'onglet Matières : choix, noms, tri, brouillon, messages d'erreur */
import { describe, expect, it } from "vitest";
import { deleted, make, uuid } from "../../../tests/fixtures/domain";
import { RepositoryError } from "../../db/errors";
import { ColorSchema, IconSchema, type Color, type Icon } from "../../domain/schemas/common";
import { SubjectSchema } from "../../domain/schemas/subject";
import { loadCatalog } from "../../profiles/catalog";
import { colorLabel, MAX_SUBJECT_NAME, saveErrorMessage, subjectChoices, subjectName, toSubjectDraft, visibleSubjects } from "./subjects";

const values = (name: string) => ({ name, color: "#22D3EE" as Color, icon: "📐" as Icon });

describe("subjectChoices", () => {
  it("couleurs et icônes des matières du catalogue : valides, sans doublon", () => {
    const { colors, icons } = subjectChoices(loadCatalog());
    expect(colors).toHaveLength(12);
    expect(icons).toHaveLength(22);
    expect(new Set(colors).size).toBe(colors.length);
    for (const c of colors) expect(ColorSchema.safeParse(c).success, c).toBe(true);
    for (const i of icons) expect(IconSchema.safeParse(i).success, i).toBe(true);
    expect(colors[0]).toBe("#F472B6");
  });
});

describe("colorLabel", () => {
  it("chaque couleur du catalogue a un nom ; une autre couleur : « Couleur n »", () => {
    const { colors } = subjectChoices(loadCatalog());
    const labels = colors.map(colorLabel);
    expect(labels).toEqual(["Rose", "Orange", "Violet", "Cyan", "Vert citron", "Turquoise", "Bleu", "Jaune", "Vert", "Magenta", "Rouge", "Gris"]);
    expect(colorLabel("#22d3ee" as Color, 0)).toBe("Cyan");
    expect(colorLabel("#123456" as Color, 2)).toBe("Couleur 3");
  });
});

describe("subjectName", () => {
  it("nom personnalisé, nom traduit du catalogue, ou la clé si elle est inconnue", () => {
    expect(subjectName({ customName: "Robotique" })).toBe("Robotique");
    expect(subjectName({ catalogKey: "maths" })).toBe("Mathématiques");
    expect(subjectName({ catalogKey: "sport" })).toBe("Éducation physique");
    expect(subjectName({ catalogKey: "astronomie" })).toBe("astronomie");
    expect(subjectName({ catalogKey: "maths", customName: "Maths renforcées" })).toBe("Maths renforcées");
  });
});

describe("visibleSubjects", () => {
  it("cache les matières archivées ou supprimées ; ordre alphabétique (accents compris), puis identifiant", () => {
    const eco = make.subject({ catalogKey: undefined, customName: "Économie" });
    const allemand = make.subject({ catalogKey: "allemand" });
    const b = make.subject({ id: uuid(0xb2), catalogKey: undefined, customName: "Zoologie" });
    const a = make.subject({ id: uuid(0xb1), catalogKey: undefined, customName: "zoologie" });
    const archived = make.subject({ catalogKey: "latin", archivedAt: "2026-09-01T08:00:00.000Z" });
    const gone = deleted(make.subject({ catalogKey: "grec" }));
    expect(visibleSubjects([b, eco, gone, archived, a, allemand]).map((s) => s.id)).toEqual([allemand.id, eco.id, a.id, b.id]);
    expect(visibleSubjects([])).toEqual([]);
  });
});

describe("toSubjectDraft", () => {
  it("nom vide ou seulement des espaces : refusé", () => {
    expect(toSubjectDraft(values(""))).toEqual({ ok: false, error: "Donne un nom à la matière." });
    expect(toSubjectDraft(values("   \t "))).toMatchObject({ ok: false });
  });
  it("nom trop long : compté en caractères réels (un émoji = 1)", () => {
    expect(toSubjectDraft(values("a".repeat(MAX_SUBJECT_NAME + 1)))).toEqual({ ok: false, error: "Le nom est trop long (40 caractères maximum)." });
    expect(toSubjectDraft(values("🧪".repeat(MAX_SUBJECT_NAME))).ok).toBe(true);
  });
  it("espaces au début, à la fin et répétés : nettoyés ; brouillon accepté par le schéma", () => {
    const result = toSubjectDraft(values("  Chimie   organique "));
    expect(result).toEqual({ ok: true, draft: { customName: "Chimie organique", color: "#22D3EE", icon: "📐", countsInGeneralAverage: true } });
    if (!result.ok) return;
    const record = { ...result.draft, id: uuid(), createdAt: "2026-09-01T08:00:00.000Z", updatedAt: "2026-09-01T08:00:00.000Z", rev: 1, updatedBy: uuid() };
    expect(SubjectSchema.safeParse(record).success).toBe(true);
  });
});

describe("saveErrorMessage", () => {
  it("un message clair par cas ; toujours « rien n'a été enregistré »", () => {
    expect(saveErrorMessage(new RepositoryError("storageFull", "x"))).toContain("stockage est plein");
    expect(saveErrorMessage(new RepositoryError("validation", "x"))).toContain("pas valides");
    expect(saveErrorMessage(new RepositoryError("integrity", "x"))).toContain("pas valides");
    expect(saveErrorMessage(new RepositoryError("storageError", "x"))).toContain("Erreur de la base locale");
    expect(saveErrorMessage(new Error("?"))).toContain("Erreur de la base locale");
    for (const code of ["storageFull", "validation", "storageError"] as const) expect(saveErrorMessage(new RepositoryError(code, "x"))).toContain("rien n'a été enregistré");
  });
});
