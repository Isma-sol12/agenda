/* Bouton à maintenir : rien par erreur, maintien complet, clavier */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { HOLD_MS, HoldButton } from "./HoldButton";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup() {
  const onConfirm = vi.fn();
  const view = render(<HoldButton label="Maintenir" holdingLabel="Continue" againLabel="Encore" onConfirm={onConfirm} />);
  return { ...view, onConfirm, button: screen.getByRole("button") };
}
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe("HoldButton", () => {
  it("maintenu jusqu'au bout : confirmé une seule fois", () => {
    const { button, onConfirm } = setup();
    fireEvent.pointerDown(button);
    expect(button).toHaveTextContent("Continue");
    wait(HOLD_MS - 1);
    expect(onConfirm).not.toHaveBeenCalled();
    wait(1);
    fireEvent.pointerUp(button);
    fireEvent.click(button, { detail: 1 });
    wait(HOLD_MS);
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(button).toHaveTextContent("Maintenir");
  });

  it.each(["pointerUp", "pointerLeave", "pointerCancel"] as const)("relâché trop tôt (%s) : rien", (end) => {
    const { button, onConfirm } = setup();
    fireEvent.pointerDown(button);
    wait(HOLD_MS - 100);
    fireEvent[end](button);
    fireEvent.click(button, { detail: 1 });
    wait(HOLD_MS);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(button).toHaveTextContent("Maintenir");
  });

  it("deux doigts, relâchés trop tôt : rien", () => {
    const { button, onConfirm } = setup();
    fireEvent.pointerDown(button);
    fireEvent.pointerDown(button);
    fireEvent.pointerUp(button);
    fireEvent.pointerUp(button);
    wait(HOLD_MS);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("bouton droit, menu du système, feuille fermée pendant le maintien : rien", () => {
    const { button, onConfirm, unmount } = setup();
    fireEvent(button, new MouseEvent("pointerdown", { bubbles: true, button: 2 })); // jsdom n'a pas PointerEvent.button
    expect(button).toHaveTextContent("Maintenir");
    expect(fireEvent.contextMenu(button)).toBe(false); // menu d'appui long empêché
    fireEvent.pointerDown(button);
    unmount();
    wait(HOLD_MS);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("clavier : le premier appui prévient, le second confirme ; quitter le bouton annule", () => {
    const { button, onConfirm } = setup();
    fireEvent.click(button);
    expect(button).toHaveTextContent("Encore");
    fireEvent.blur(button);
    expect(button).toHaveTextContent("Maintenir");
    fireEvent.click(button);
    fireEvent.pointerUp(button); // sans maintien en cours : l'avertissement reste
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.click(button);
    expect(onConfirm).toHaveBeenCalledOnce();
  });
});
