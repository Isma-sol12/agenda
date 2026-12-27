/* Tests de la création d'identifiants */
import { describe, expect, it } from "vitest";
import { isId, newId } from "./ids";

describe("newId", () => {
  it("crée des UUID v4 valides et tous différents", () => {
    const ids = new Set(Array.from({ length: 1000 }, () => newId()));
    expect(ids.size).toBe(1000);
    for (const id of ids) expect(isId(id)).toBe(true);
  });
  it("utilise la source injectée", () => {
    expect(newId(() => "3f0c1f5e-8a4b-4c2d-9e7f-0a1b2c3d4e5f")).toBe("3f0c1f5e-8a4b-4c2d-9e7f-0a1b2c3d4e5f");
  });
  it("refuse une source défaillante au lieu de produire un identifiant invalide", () => {
    expect(() => newId(() => "pas-un-uuid")).toThrow();
  });
});

describe("isId", () => {
  it("reconnaît un identifiant et refuse le reste", () => {
    expect(isId(newId())).toBe(true);
    expect(isId("abc")).toBe(false);
    expect(isId(undefined)).toBe(false);
  });
});
