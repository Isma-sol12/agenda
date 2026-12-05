/* Icônes au trait : dessin présent, décoratif (caché des lecteurs d'écran) */
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { Icon, type IconName } from "./Icon";

describe("Icon", () => {
  it.each<IconName>(["settings", "plus"])("%s : dessin au trait, décoratif", (name) => {
    const { container } = render(<Icon name={name} />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
    expect(svg?.getAttribute("viewBox")).toBe("0 0 24 24");
    expect(svg?.querySelectorAll("path, circle").length).toBeGreaterThan(0);
  });
  it("l'engrenage et le « plus » sont deux dessins différents", () => {
    const a = render(<Icon name="settings" />).container.innerHTML;
    const b = render(<Icon name="plus" />).container.innerHTML;
    expect(a).not.toBe(b);
  });
});
