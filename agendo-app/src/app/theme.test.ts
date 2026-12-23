import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setTheme, startTheme } from "./theme";

let dark: boolean;
let listeners: Set<() => void>;
const theme = () => document.documentElement.dataset.theme;
const phone = (isDark: boolean) => { dark = isDark; listeners.forEach((l) => l()); };

beforeEach(() => {
  dark = true;
  listeners = new Set();
  localStorage.clear();
  document.head.innerHTML = `<meta name="theme-color" content="#fff" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#000" media="(prefers-color-scheme: dark)">`;
  vi.stubGlobal("matchMedia", () => ({ get matches() { return dark; }, addEventListener: (_: string, l: () => void) => listeners.add(l), removeEventListener: (_: string, l: () => void) => listeners.delete(l) }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.head.innerHTML = "";
});

describe("thème", () => {
  it("automatique : suit le téléphone en direct, puis s'arrête", () => {
    const stop = startTheme();
    expect(theme()).toBe("dark");
    phone(false);
    expect(theme()).toBe("light");
    stop();
    phone(true);
    expect(theme()).toBe("light");
  });

  it("choix de l'élève : gardé quand le téléphone change et au démarrage suivant ; retour à automatique", () => {
    startTheme();
    setTheme("light");
    expect(theme()).toBe("light");
    phone(true);
    expect(theme()).toBe("light");
    delete document.documentElement.dataset.theme;
    startTheme(); // nouveau démarrage
    expect(theme()).toBe("light");
    setTheme("auto");
    expect(theme()).toBe("dark");
  });

  it("couleur de la barre du navigateur : celle du thème affiché", () => {
    const medias = () => [...document.querySelectorAll("meta")].map((m) => m.getAttribute("media"));
    setTheme("light");
    expect(medias()).toEqual(["all", "not all"]);
    setTheme("dark");
    expect(medias()).toEqual(["not all", "all"]);
    setTheme("auto");
    expect(medias()).toEqual(["(prefers-color-scheme: light)", "(prefers-color-scheme: dark)"]);
  });

  it("stockage du navigateur refusé ou valeur inconnue : l'app marche, comme le téléphone au démarrage", () => {
    localStorage.setItem("agendo-theme", "rose");
    startTheme();
    expect(theme()).toBe("dark");
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("refusé"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("refusé"); });
    setTheme("light");
    expect(theme()).toBe("light");
    startTheme();
    expect(theme()).toBe("dark");
  });
});
