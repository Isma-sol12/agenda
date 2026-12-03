/* =========================================================
   Thème clair / sombre.
   Lot 1 : suit le réglage du téléphone. Le choix manuel
   (Clair / Sombre / Automatique) viendra avec les réglages.
   ========================================================= */
export type Theme = "light" | "dark";

/** Thème à appliquer selon la préférence du système */
export function systemTheme(prefersDark: boolean): Theme {
  return prefersDark ? "dark" : "light";
}

/** Applique le thème et le suit en direct ; renvoie une fonction d'arrêt */
export function followSystemTheme(root: HTMLElement, media: MediaQueryList): () => void {
  const apply = () => { root.dataset.theme = systemTheme(media.matches); };
  apply();
  media.addEventListener("change", apply);
  return () => media.removeEventListener("change", apply);
}
