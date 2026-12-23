/* Préparation commune des tests unitaires */
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(() => cleanup());

// jsdom ne fait pas défiler la page (window.scrollTo y signale « not implemented ») : sans effet ici
Object.defineProperty(window, "scrollTo", { value: () => undefined, writable: true });

// jsdom ne calcule aucune mise en page : largeur fixe, défilement immédiat et annoncé, ResizeObserver muet
export const TEST_WIDTH = 300;
Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => TEST_WIDTH });
Element.prototype.scrollTo = function scrollTo(this: Element, options?: ScrollToOptions | number) {
  this.scrollLeft = (options as ScrollToOptions).left ?? 0;
  this.dispatchEvent(new Event("scroll"));
};
globalThis.ResizeObserver = class implements ResizeObserver {
  observe() { /* rien à mesurer */ }
  unobserve() { /* rien à mesurer */ }
  disconnect() { /* rien à mesurer */ }
};
// jsdom ne connaît pas les préférences du téléphone : mode clair
window.matchMedia = (media) => Object.assign(new EventTarget(), { matches: false, media, onchange: null, addListener: () => undefined, removeListener: () => undefined });
