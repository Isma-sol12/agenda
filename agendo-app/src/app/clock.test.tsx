/* Horloge de l'interface : minute suivante, minuit, retour dans l'app, date du jour */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ClockProvider, useNow, useToday } from "./clock";

function Show() {
  const now = useNow();
  const today = useToday();
  return <p data-testid="clock">{`${today} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`}</p>;
}

/** Horloge de test : l'heure avance avec les minuteurs simulés. */
function fakeNow() {
  return () => new Date(Date.now());
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 3, 23, 58, 30)); // 3 décembre, 23 h 58 min 30 s (heure de l'appareil)
});
afterEach(() => vi.useRealTimers());

const text = () => screen.getByTestId("clock").textContent;

describe("ClockProvider", () => {
  it("mise à jour au début de chaque minute ; passage de minuit : la date du jour change", () => {
    render(<ClockProvider now={fakeNow()}><Show /></ClockProvider>);
    expect(text()).toBe("2026-12-03 23:58");
    act(() => vi.advanceTimersByTime(29_000));
    expect(text()).toBe("2026-12-03 23:58");
    act(() => vi.advanceTimersByTime(1_100));
    expect(text()).toBe("2026-12-03 23:59");
    act(() => vi.advanceTimersByTime(60_000));
    expect(text()).toBe("2026-12-04 00:00");
  });
  it("retour dans l'app (onglet visible, focus) : heure relue tout de suite ; arrière-plan : rien", () => {
    render(<ClockProvider now={fakeNow()}><Show /></ClockProvider>);
    // L'iPhone a mis l'app en veille : les minuteurs n'ont pas tourné, l'heure a avancé
    vi.setSystemTime(new Date(2026, 11, 4, 7, 15, 10));
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(text()).toBe("2026-12-03 23:58");
    visibility.mockReturnValue("visible");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(text()).toBe("2026-12-04 07:15");
    vi.setSystemTime(new Date(2026, 11, 4, 8, 0, 0));
    act(() => {
      fireEvent.focus(window);
    });
    expect(text()).toBe("2026-12-04 08:00");
    visibility.mockRestore();
  });
  it("horloge de l'appareil par défaut ; écouteurs retirés à la fermeture", () => {
    const removed = vi.spyOn(document, "removeEventListener");
    const view = render(<ClockProvider><Show /></ClockProvider>);
    expect(text()).toBe("2026-12-03 23:58");
    view.unmount();
    expect(removed).toHaveBeenCalledWith("visibilitychange", expect.any(Function));
    expect(vi.getTimerCount()).toBe(0);
  });
  it("hors du fournisseur : erreur explicite", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => render(<Show />)).toThrow("useNow() doit être utilisé dans <ClockProvider>");
    spy.mockRestore();
  });
});
