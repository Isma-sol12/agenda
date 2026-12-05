/* Extrait d'une description (messages, noms accessibles) */
import { describe, expect, it } from "vitest";
import { EXCERPT_MAX, excerpt } from "./homework-text";

describe("excerpt", () => {
  it("première ligne seulement", () => {
    expect(excerpt("Lire le chapitre 3\npuis résumer")).toBe("Lire le chapitre 3");
  });
  it(`coupée à ${String(EXCERPT_MAX)} caractères avec « … » (emoji compté comme un caractère)`, () => {
    expect(excerpt("a".repeat(EXCERPT_MAX))).toBe("a".repeat(EXCERPT_MAX));
    expect(excerpt(`${"a".repeat(30)} ${"b".repeat(20)}`)).toBe(`${"a".repeat(30)} ${"b".repeat(8)}…`);
    expect([...excerpt("📐".repeat(EXCERPT_MAX + 5))].length).toBe(EXCERPT_MAX);
    expect(excerpt(`${"a".repeat(38)} bc`)).toBe(`${"a".repeat(38)}…`);
  });
  it("texte vide", () => {
    expect(excerpt("")).toBe("");
  });
});
