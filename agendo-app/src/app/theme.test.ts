import { describe, expect, it, vi } from "vitest";
import { followSystemTheme, systemTheme } from "./theme";

describe("Thème", () => {
  it("choisit le thème selon la préférence du système", () => {
    expect(systemTheme(true)).toBe("dark");
    expect(systemTheme(false)).toBe("light");
  });

  it("suit les changements du système puis s'arrête", () => {
    let listener: (() => void) | undefined;
    const media = {
      matches: true,
      addEventListener: vi.fn((_: string, l: () => void) => { listener = l; }),
      removeEventListener: vi.fn(),
    } as unknown as MediaQueryList;
    const root = document.createElement("html");
    const stop = followSystemTheme(root, media);
    expect(root.dataset.theme).toBe("dark");
    (media as { matches: boolean }).matches = false;
    listener?.();
    expect(root.dataset.theme).toBe("light");
    stop();
    expect(media.removeEventListener).toHaveBeenCalled();
  });
});
