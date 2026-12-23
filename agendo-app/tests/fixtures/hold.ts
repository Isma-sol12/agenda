/* Bouton à maintenir (HoldButton) : maintien complet, en temps réel, dans un test d'interface */
import { act, fireEvent } from "@testing-library/react";
import { HOLD_MS } from "../../src/ui/components/HoldButton";

export async function hold(button: HTMLElement): Promise<void> {
  fireEvent.pointerDown(button);
  await act(() => new Promise((resolve) => setTimeout(resolve, HOLD_MS + 50)));
  fireEvent.pointerUp(button);
}
