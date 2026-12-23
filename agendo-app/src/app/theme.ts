/* =========================================================
   Thème clair / sombre : le téléphone décide (« auto »), ou l'élève
   (Réglages, « Apparence »).

   Le choix est enregistré dans les réglages (base) ; une copie dans
   localStorage permet de l'appliquer dès le démarrage, avant que la
   base soit ouverte. Sans elle (stockage refusé), l'app démarre comme
   le téléphone puis prend le choix de la base.
   shortcut: un choix contraire au téléphone peut laisser voir le fond du
   téléphone un instant au démarrage ; un petit script chargé avant la page l'éviterait.
   ========================================================= */
import type { Theme as ThemeChoice } from "../domain/schemas/settings";

export type Theme = "light" | "dark";

const KEY = "agendo-theme";
const systemDark = () => window.matchMedia("(prefers-color-scheme: dark)");

function storedChoice(): ThemeChoice {
  try {
    const value = localStorage.getItem(KEY);
    return value === "light" || value === "dark" ? value : "auto";
  } catch {
    return "auto";
  }
}

function apply(choice: ThemeChoice): void {
  const theme: Theme = choice === "auto" ? (systemDark().matches ? "dark" : "light") : choice;
  document.documentElement.dataset.theme = theme;
  // Couleur de la barre du navigateur : index.html en donne une par thème, choisie selon le téléphone
  document.querySelectorAll<HTMLMetaElement>("meta[name='theme-color']").forEach((meta) => {
    const own = (meta.dataset.scheme ??= meta.getAttribute("media")?.includes("dark") ? "dark" : "light");
    meta.setAttribute("media", choice === "auto" ? `(prefers-color-scheme: ${own})` : own === choice ? "all" : "not all");
  });
}

/** Au démarrage : applique le choix connu, puis suit le téléphone tant que le choix est « auto ». Renvoie une fonction d'arrêt. */
export function startTheme(): () => void {
  const media = systemDark();
  const update = () => apply(storedChoice());
  update();
  media.addEventListener("change", update);
  return () => media.removeEventListener("change", update);
}

/** Applique le choix enregistré dans les réglages et le garde pour le prochain démarrage. */
export function setTheme(choice: ThemeChoice): void {
  try {
    localStorage.setItem(KEY, choice);
  } catch {
    // Stockage refusé : le thème est appliqué quand même, seul le démarrage suivant attendra la base
  }
  apply(choice);
}
