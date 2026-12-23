/* =========================================================
   Couleur d'une matière dans l'Horaire : la teinte choisie par l'élève,
   adoucie (palette validée par Bao, décembre 2026). Rien ne change dans
   ses données ni dans l'onglet Matières. Le texte posé dessus est
   toujours presque noir.
   ========================================================= */
const SOFT: Record<string, string> = {
  "#F472B6": "#f5afc6", // rose
  "#FB923C": "#f7c59f", // orange
  "#A78BFA": "#c8bcf3", // violet
  "#22D3EE": "#a3dbe6", // cyan
  "#A3E635": "#cfdc7c", // vert citron
  "#2DD4BF": "#9ad9cc", // turquoise
  "#60A5FA": "#a9cdf8", // bleu
  "#FACC15": "#f6dc76", // jaune
  "#34D399": "#a8d59a", // vert
  "#E879F9": "#e8b4ea", // magenta
  "#F87171": "#f4a79d", // rouge
  "#94A3B8": "#c3cad4", // gris
};

/** Une couleur hors du catalogue est simplement éclaircie. */
export function softColor(color: string): string {
  return SOFT[color.toUpperCase()] ?? `color-mix(in srgb, ${color} 55%, #ffffff)`;
}
