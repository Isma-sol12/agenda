/* Comparaison de textes (dates ISO, heures, identifiants) pour des tris stables. */
export function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
