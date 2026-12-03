/* Préparation commune des tests unitaires */
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(() => cleanup());

// jsdom ne fait pas défiler la page (window.scrollTo y signale « not implemented ») : sans effet ici
Object.defineProperty(window, "scrollTo", { value: () => undefined, writable: true });
