/* Messages temporaires : annonce, durée, remplacement, « Annuler », fermeture */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { TOAST_ACTION_DURATION_MS, TOAST_DURATION_MS, ToastProvider, useToast, type ToastOptions } from "./Toast";

let api: ReturnType<typeof useToast>;
function Capture() {
  api = useToast();
  return null;
}

function setup() {
  render(
    <ToastProvider>
      <Capture />
    </ToastProvider>,
  );
  const show = (message: string, options?: ToastOptions) => act(() => api.show(message, options));
  return { show, region: screen.getByRole("status") };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("Toast", () => {
  it("zone d'annonce toujours présente, vide au départ ; message affiché puis retiré après 5 s", () => {
    const { show, region } = setup();
    expect(region).toBeEmptyDOMElement();
    show("« Chimie » ajoutée.");
    expect(region).toHaveTextContent("« Chimie » ajoutée.");
    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS - 1));
    expect(region).toHaveTextContent("« Chimie » ajoutée.");
    act(() => vi.advanceTimersByTime(1));
    expect(region).toBeEmptyDOMElement();
  });
  it("un nouveau message remplace le précédent et repart pour sa propre durée", () => {
    const { show, region } = setup();
    show("Premier");
    act(() => vi.advanceTimersByTime(4000));
    show("Second", { durationMs: 2000 });
    expect(region).toHaveTextContent("Second");
    expect(region).not.toHaveTextContent("Premier");
    act(() => vi.advanceTimersByTime(1999));
    expect(region).toHaveTextContent("Second");
    act(() => vi.advanceTimersByTime(1));
    expect(region).toBeEmptyDOMElement();
  });
  it("« Annuler » : action exécutée une seule fois, message retiré ; durée 8 s avec une action", () => {
    const { show, region } = setup();
    const onAction = vi.fn();
    show("Devoir supprimé.", { action: { label: "Annuler", onAction } });
    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS));
    expect(region).toHaveTextContent("Devoir supprimé.");
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(region).toBeEmptyDOMElement();
    show("Autre", { action: { label: "Annuler", onAction } });
    act(() => vi.advanceTimersByTime(TOAST_ACTION_DURATION_MS));
    expect(region).toBeEmptyDOMElement();
  });
  it("fermer le message (bouton accessible, ou dismiss())", () => {
    const { show, region } = setup();
    show("Bonjour");
    fireEvent.click(screen.getByRole("button", { name: "Fermer le message" }));
    expect(region).toBeEmptyDOMElement();
    show("Encore");
    act(() => api.dismiss());
    expect(region).toBeEmptyDOMElement();
  });
  it("hors du fournisseur : erreur explicite", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => render(<Capture />)).toThrow("useToast() doit être utilisé dans <ToastProvider>");
    spy.mockRestore();
  });
});
