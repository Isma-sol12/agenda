/* Barre d'onglets flottante : positions, onglet actif, texte agrandi */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { TEST_WIDTH } from "../../../tests/setup";
import { barLayout, TabBar } from "./TabBar";

const items = ["Un", "Deux", "Trois", "Quatre", "Cinq"].map((label, i) => ({ to: i === 0 ? "/" : `/${String(i)}`, label, icon: null }));

function setup(path = "/1") {
  render(
    <MemoryRouter initialEntries={[path]}>
      <TabBar ariaLabel="Navigation" items={items} />
    </MemoryRouter>,
  );
  return { nav: screen.getByRole("navigation") };
}

afterEach(() => vi.restoreAllMocks());

describe("barLayout", () => {
  it("onglets répartis sur toute la largeur, place faite à l'onglet ouvert", () => {
    const { x, open } = barLayout(343, 5, 1, 60);
    expect(open).toBe(114);
    expect(x[0]).toBe(8);
    expect((x[4] as number) + 44).toBeCloseTo(343 - 8); // le dernier touche la marge droite
    const gaps = [(x[1] as number) - 8 - 44, (x[2] as number) - (x[1] as number) - open, (x[3] as number) - (x[2] as number) - 44];
    for (const gap of gaps) expect(gap).toBeCloseTo(gaps[0] as number);
  });
  it("aucun onglet ouvert : tous à la même largeur", () => {
    const { x, open } = barLayout(300, 3, -1, 0);
    expect([open, ...x]).toEqual([44, 8, 128, 248]);
  });
});

it("toucher un onglet l'ouvre du premier coup", () => {
  const { nav } = setup();
  fireEvent.click(screen.getByRole("link", { name: "Trois" }));
  expect(screen.getByRole("link", { name: "Trois" })).toHaveAttribute("aria-current", "page");
  expect(nav.querySelectorAll("[aria-current]")).toHaveLength(1);
});

it("page sans onglet (réglages) : pas de pastille", () => {
  expect(setup("/settings").nav.querySelector("[aria-hidden]:not(svg)")).toBeNull();
});

it("nom trop large (texte agrandi) : réduit pour laisser les autres onglets visibles", () => {
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(200);
  setup();
  // place = 300 − 2×8 − 4×44 − 54 = 54
  expect(TEST_WIDTH).toBe(300);
  expect(Number.parseFloat(screen.getByText("Deux").style.fontSize)).toBeCloseTo(((15 * 54) / 200) * 0.98, 2);
  expect(screen.getByText("Trois").style.fontSize).toBe("");
});
