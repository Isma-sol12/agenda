import { afterEach, describe, expect, it, vi } from "vitest";
import { compareNames } from "./collate";
import { setLanguage } from "./index";

const NAMES = ["Zoologie", "école", "Ecole", "Éducation physique", "Math 10", "Math 2", "mathématiques", "Anglais", "Histoire de l'art", "histoire"];
const reference = new Intl.Collator("fr", { sensitivity: "base", numeric: true });

describe("compareNames", () => {
  afterEach(() => {
    setLanguage("fr");
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("même ordre que l'ancien tri français (accents, casse, nombres)", () => {
    expect([...NAMES].sort(compareNames)).toEqual([...NAMES].sort((a, b) => reference.compare(a, b)));
  });
  it("« Math 2 » avant « Math 10 » ; « é » et « e » égaux au niveau de base", () => {
    expect(compareNames("Math 2", "Math 10")).toBeLessThan(0);
    expect(compareNames("école", "ecole")).toBe(0);
    expect(compareNames("Anglais", "Zoologie")).toBeLessThan(0);
  });
  it("un seul Intl.Collator par langue, réutilisé", async () => {
    vi.resetModules();
    const RealCollator = Intl.Collator;
    const spy = vi.fn(function (this: unknown, ...args: ConstructorParameters<typeof Intl.Collator>) {
      return new RealCollator(...args);
    });
    vi.stubGlobal("Intl", { ...Intl, Collator: spy });
    const fresh = await import("./collate");
    fresh.compareNames("a", "b");
    fresh.compareNames("b", "a");
    fresh.compareNames("c", "a");
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
