/* Barre d'onglets flottante : positions, réduction au défilement, réouverture */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { TEST_WIDTH } from "../../../tests/setup";
import { barLayout, TabBar } from "./TabBar";

const items = ["Un", "Deux", "Trois", "Quatre", "Cinq"].map((label, i) => ({ to: i === 0 ? "/" : `/${String(i)}`, label, icon: null }));

function setup(path = "/1") {
  render(
    <MemoryRouter initialEntries={[path]}>
      <div data-testid="zone" data-shrinks-bar="" />
      <div data-testid="autre" />
      <TabBar ariaLabel="Navigation" items={items} />
    </MemoryRouter>,
  );
  const nav = screen.getByRole("navigation");
  const scroll = (id: string, top: number, height = 1000) => {
    const el = screen.getByTestId(id);
    Object.defineProperties(el, { scrollHeight: { configurable: true, value: height }, clientHeight: { configurable: true, value: 400 } });
    fireEvent.scroll(el, { target: { scrollTop: top } });
  };
  return { nav, scroll, isSmall: () => nav.style.transform !== "" };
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

describe("réduction au défilement", () => {
  it("descendre réduit, remonter rouvre ; petits mouvements et autres zones ignorés", () => {
    const { scroll, isSmall } = setup();
    scroll("autre", 300);
    expect(isSmall()).toBe(false);
    scroll("zone", 100);
    expect(isSmall()).toBe(true);
    scroll("zone", 97); // moins de 6 px : tremblement du doigt
    expect(isSmall()).toBe(true);
    scroll("zone", 60);
    expect(isSmall()).toBe(false);
  });
  it("page à peine plus haute que l'écran, défilement de la fenêtre : jamais réduite", () => {
    const { scroll, isSmall } = setup();
    scroll("zone", 40, 440);
    fireEvent.scroll(document);
    expect(isSmall()).toBe(false);
  });
  it("réduite : le premier toucher rouvre sans changer d'onglet, le second navigue", () => {
    const { nav, scroll, isSmall } = setup();
    scroll("zone", 100);
    fireEvent.click(screen.getByRole("link", { name: "Trois" }));
    expect(isSmall()).toBe(false);
    expect(screen.getByRole("link", { name: "Deux" })).toHaveAttribute("aria-current", "page");
    fireEvent.click(screen.getByRole("link", { name: "Trois" }));
    expect(screen.getByRole("link", { name: "Trois" })).toHaveAttribute("aria-current", "page");
    expect(nav.querySelectorAll("[aria-current]")).toHaveLength(1);
  });
  it("rouverte pendant que la liste glisse encore : reste ouverte jusqu'au geste suivant", () => {
    const { nav, scroll, isSmall } = setup();
    scroll("zone", 100);
    fireEvent.pointerDown(nav);
    fireEvent.click(screen.getByRole("link", { name: "Deux" }));
    scroll("zone", 160); // élan
    expect(isSmall()).toBe(false);
    fireEvent.pointerDown(screen.getByTestId("zone"));
    scroll("zone", 220);
    expect(isSmall()).toBe(true);
  });
  it("réduite : y arriver au clavier la rouvre, un simple toucher ne compte pas comme clavier", () => {
    const { scroll, isSmall } = setup();
    scroll("zone", 100);
    const link = screen.getByRole("link", { name: "Trois" });
    const visible = vi.spyOn(link, "matches").mockReturnValue(false);
    act(() => link.focus());
    expect(isSmall()).toBe(true);
    act(() => link.blur());
    visible.mockReturnValue(true);
    act(() => link.focus());
    expect(isSmall()).toBe(false);
  });
  it("page sans onglet (réglages) : ni pastille ni réduction", () => {
    const { nav, scroll, isSmall } = setup("/settings");
    scroll("zone", 100);
    expect(isSmall()).toBe(false);
    expect(nav.querySelector("[aria-hidden]:not(svg)")).toBeNull();
  });
});

it("nom trop large (texte agrandi) : réduit pour laisser les autres onglets visibles", () => {
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(200);
  setup();
  // place = 300 − 2×8 − 4×44 − 54 = 54
  expect(TEST_WIDTH).toBe(300);
  expect(Number.parseFloat(screen.getByText("Deux").style.fontSize)).toBeCloseTo(((15 * 54) / 200) * 0.98, 2);
  expect(screen.getByText("Trois").style.fontSize).toBe("");
});
